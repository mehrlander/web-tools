// annotate.test.mjs — the annotation kit's pure core: quote anchors survive
// the round trip (range → {exact, prefix, suffix} → range), duplicates
// disambiguate on context, structural context (css path, heading trail)
// resolves back, and the serializations carry what a reader needs. The jot
// save is exercised against a stubbed GH to pin the fresh-read → mutate →
// save shape without a network. The pointer UI (selection bubble, element
// pick, region drag) is real-browser behavior and is not simulated here.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { makeWindow, repoRoot } from './bootstrap.mjs';
import { loadKit } from './bootstrap.mjs';

const { window } = makeWindow({
  html: `<!doctype html><html><head><title>Sample doc</title></head><body>
    <article id="art">
      <h1>Doc title</h1>
      <p id="p1">The quick brown fox jumps over the lazy dog.</p>
      <h2>Section two</h2>
      <p id="p2">A repeated phrase sits here. Some middle text. A repeated phrase sits here too.</p>
      <ul><li id="li1">First item with detail</li></ul>
    </article>
  </body></html>`,
});
const doc = window.document;

loadKit('lists.js', { window });
loadKit('annotate.js', { window });
const A = window.Annotate;

// The way into the keyboard, and the only one since the pencil was retired
// (2026-08-14): a double tap on the composer's read surface. jsdom has no
// layout, so hitsText answers false for every point and the pair lands on the
// CANVAS, which opens the keyboard with the caret at the end. A test that
// needs it opened somewhere else taps on the text with hitsText stubbed, the
// way the double-tap test does.
const openKeyboard = (S) => {
  for (let i = 0; i < 2; i++) {
    const e = new window.Event('pointerup', { bubbles: true });
    e.clientX = 20; e.clientY = 500;
    S.compView.dispatchEvent(e);
  }
};

test('quote anchor round-trips through the text index', () => {
  const p1 = doc.getElementById('p1').firstChild;
  const r = doc.createRange();
  r.setStart(p1, 4);            // "quick brown fox"
  r.setEnd(p1, 19);
  const q = A._quoteFor(doc.body, r);
  assert.equal(q.exact, 'quick brown fox');
  assert.ok(q.prefix.endsWith('The '));
  assert.ok(q.suffix.startsWith(' jumps'));

  const back = A._resolveQuote(doc.body, q);
  assert.ok(back, 'quote re-resolves');
  assert.equal(back.toString(), 'quick brown fox');
});

test('a duplicated exact disambiguates on prefix/suffix context', () => {
  const p2 = doc.getElementById('p2').firstChild;
  const text = p2.data;
  const second = text.indexOf('A repeated phrase', 10);
  const r = doc.createRange();
  r.setStart(p2, second);
  r.setEnd(p2, second + 'A repeated phrase'.length);
  const q = A._quoteFor(doc.body, r);
  assert.equal(q.exact, 'A repeated phrase');
  assert.ok(q.prefix.includes('middle text'), 'context captured the second occurrence');

  const back = A._resolveQuote(doc.body, q);
  const idx = A._textIndex(doc.body);
  const at = idx.text.indexOf(back.toString(), idx.text.indexOf('middle'));
  assert.ok(at > -1, 'resolved to the occurrence after the middle text');
  assert.equal(back.startContainer, p2, 'landed in the second paragraph text');
  assert.equal(back.startOffset, second, 'landed on the second occurrence, not the first');
});

test('a duplicated exact is decided by suffix alone or by prefix alone', () => {
  const host = doc.createElement('div');
  host.innerHTML = '<p>alpha dup end1. beta dup end2.</p>';
  doc.body.append(host);
  const body = host;
  const bySuffix = A._resolveQuote(body, { exact: 'dup', prefix: '', suffix: ' end2.' });
  assert.equal(bySuffix.startOffset, 21, 'the suffix alone picks the second dup');
  const byPrefix = A._resolveQuote(body, { exact: 'dup', prefix: 'beta ', suffix: '' });
  assert.equal(byPrefix.startOffset, 21, 'the prefix alone picks the second dup');
  host.remove();
});

test('css path resolves back to the element; heading trail reads like a citation', () => {
  const li = doc.getElementById('li1');
  const sel = A._cssPath(li, doc.body);
  assert.equal(doc.querySelector(sel), li, sel);
  assert.equal(A._headingTrail(li), 'Doc title › Section two');
  assert.equal(A._headingTrail(doc.getElementById('p1')), 'Doc title');
});

test('enable + add + serialize: markdown and JSON carry the set', () => {
  A.enable({ doc, subject: { title: 'docs/sample.md', url: 'https://example.test/sample' } });
  assert.ok(A.enabled);

  const p1 = doc.getElementById('p1').firstChild;
  const r = doc.createRange();
  r.setStart(p1, 4);
  r.setEnd(p1, 19);
  const q = A._quoteFor(doc.body, r);
  A.add({ type: 'text', quote: q, selector: 'p#p1', label: 'Doc title' }, 'tighten this');
  A.add({ type: 'element', selector: '#li1', label: 'Doc title › Section two', excerpt: 'First item with detail' }, 'promote to heading');

  const md = A.toMarkdown();
  assert.ok(md.startsWith('# Notes — docs/sample.md'));
  assert.ok(md.includes('https://example.test/sample'));
  assert.ok(md.includes('2 notes'));
  assert.ok(md.includes('> quick brown fox'));
  assert.ok(md.includes('**Note:** tighten this'), 'the reader’s own words are labeled as such');
  assert.ok(md.includes('Context: Doc title › Section two'));
  assert.ok(md.includes('promote to heading'));

  const j = A.toJSON();
  assert.equal(j.schema, 'annotate/1');
  assert.equal(j.notes.length, 2);
  assert.equal(j.notes[0].type, 'text');
  assert.equal(j.notes[0].quote.exact, 'quick brown fox');
  assert.equal(j.notes[1].selector, '#li1');
});

test('saveJot appends one jot through fresh-read → mutate → save', async () => {
  const calls = [];
  window.TOKEN = 't0ken';
  window.GH = class {
    constructor(opts) { this.opts = opts; }
    async get() { const e = new Error('missing'); e.status = 404; throw e; }
    async save(path, data, message) { calls.push({ path, data, message, repo: this.opts.repo }); }
  };
  const jot = await A.saveJot();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].repo, 'mehrlander/web-tools-private');
  assert.equal(calls[0].path, 'lists/jot.json');
  assert.equal(calls[0].data.items.length, 1);
  assert.ok(calls[0].data.items[0].text.startsWith('# Notes — docs/sample.md'));
  assert.ok(calls[0].message.includes('via annotate'));
  assert.ok(jot.id.startsWith('j'));
});

test('saveNotes writes each annotation with words as a note about the file, a quote as its anchor', async () => {
  loadKit('repo-address.js', { window });
  loadKit('notes.js', { window });
  let file = { text: '', sha: null };
  const puts = [];
  window.TOKEN = 't0ken';
  window.GH = class {
    static toBase64 = (s) => Buffer.from(s).toString('base64');
    constructor(opts) { this.repo = opts.repo; this.ref = opts.ref; }
    async get() { if (!file.sha) { const e = new Error('missing'); e.status = 404; throw e; } return { ...file }; }
    async req(p, opts) {
      if (p === '/user') return { login: 'me' };
      puts.push(this.repo + ' ' + p);
      file = { text: Buffer.from(JSON.parse(opts.body).content, 'base64').toString(), sha: 's' + puts.length };
      return { content: { sha: file.sha } };
    }
  };
  A.enable({ doc });
  const subject = A.subject;
  A.subject = { title: 'x', url: 'https://github.com/o/r/blob/main/docs/sample.md' };
  A.clear();
  A.add({ type: 'text', quote: { exact: 'the words', prefix: 'before ', suffix: ' after' }, display: 'the words', label: '' }, 'about these words');
  A.add({ type: 'page' }, '');
  A.add({ type: 'page' }, 'about the page');
  A.add({ type: 'page' }, 'already saved through About').noteId = 'npersisted';
  const saved = await A.saveNotes();
  assert.equal(saved.length, 2, 'blank annotations and notes already saved through About are omitted');
  const lines = file.text.trim().split('\n').map(l => JSON.parse(l));
  assert.equal(lines.length, 2);
  assert.ok(lines.every(n => n.about === 'o/r:docs/sample.md' && n.author === 'me'));
  assert.equal(lines[0].anchor.exact, 'the words');
  assert.equal(lines[1].anchor, undefined);
  assert.ok(puts.every(p => p === 'mehrlander/web-tools-private contents/notes/notes.jsonl'));
  A.subject = { title: 'x', url: 'https://example.com/elsewhere' };
  await assert.rejects(A.saveNotes(), /no repo address/);
  A.subject = subject;
});

test('a two-bullet selection serializes clean: edges trimmed, markers restored', () => {
  // Reproduces the first field test (2026-08-08): selecting across two <li>s
  // from the whitespace before the first one produced a quote opening with
  // blank "> " lines and no bullet markers.
  doc.body.insertAdjacentHTML('beforeend', `
    <ul id="pair">
      <li><b>First.md</b> — the first thing, described.</li>
      <li><b>Second.md</b> — the second thing, described.</li>
    </ul>`);
  const ul = doc.getElementById('pair');
  const r = doc.createRange();
  r.setStart(ul, 0);                                  // before the first li: pure whitespace
  r.setEnd(ul.lastElementChild.lastChild, ul.lastElementChild.lastChild.data.length);

  const q = A._quoteFor(doc.body, r);
  assert.ok(q.exact.startsWith('First.md'), 'leading inter-element whitespace trimmed from the anchor');
  assert.ok(q.exact.endsWith('described.'));

  const display = A._displayFor(r);
  A.enable({ doc, subject: { title: 'x', url: '' } });
  A.clear();
  A.add({ type: 'text', quote: q, display, label: '' }, 'double bullets');
  const md = A.toMarkdown();
  assert.ok(md.includes('> - First.md — the first thing, described.'), md);
  assert.ok(md.includes('> - Second.md — the second thing, described.'));
  assert.ok(!/^>\s*$/m.test(md.split('## 1.')[1].split('double bullets')[0].trim().split('\n')[0]),
    'the quote does not open with a blank quoted line');
  A.clear();
});

test('a text target addresses a DOM path plus a character span inside it', () => {
  const p2 = doc.getElementById('p2').firstChild;
  const second = p2.data.indexOf('A repeated phrase', 10);
  const r = doc.createRange();
  r.setStart(p2, second);
  r.setEnd(p2, second + 'A repeated phrase'.length);

  const addr = A._addressFor(doc.getElementById('p2'), r);
  assert.equal(addr.selector, '#p2', 'the block, addressed by css path');
  assert.deepEqual(addr.span, { start: second, end: second + 'A repeated phrase'.length },
    'offsets into the block, not the document');
  assert.equal(A._addressText({ selector: addr.selector, span: addr.span }),
    `#p2 [${second}-${second + 17}]`);

  // The span is what the quote alone cannot supply: both occurrences of this
  // phrase produce the same `exact`, and only the address separates them.
  const first = doc.createRange();
  first.setStart(p2, 0);
  first.setEnd(p2, 'A repeated phrase'.length);
  const a1 = A._addressFor(doc.getElementById('p2'), first);
  assert.equal(a1.span.start, 0);
  assert.notEqual(a1.span.start, addr.span.start, 'two identical phrases, two addresses');

  // A selection leaving the block gets the path and no span: an offset
  // measured against a block the selection exits would be a wrong number.
  const across = doc.createRange();
  across.setStart(p2, 0);
  across.setEnd(doc.getElementById('li1').firstChild, 3);
  assert.equal(A._addressFor(doc.getElementById('p2'), across).span, null);
});

test('the address rides the markdown so a model can act on the path', () => {
  A.enable({ doc, subject: { title: 'x', url: '' } });
  A.clear();
  const p1 = doc.getElementById('p1').firstChild;
  const r = doc.createRange();
  r.setStart(p1, 4);
  r.setEnd(p1, 19);
  const q = A._quoteFor(doc.body, r);
  const addr = A._addressFor(doc.getElementById('p1'), r);
  A.add({ type: 'text', quote: q, selector: addr.selector, span: addr.span }, 'tighten');
  assert.ok(A.toMarkdown().includes('Path: `#p1 [4-19]`'), A.toMarkdown());
  assert.deepEqual(A.toJSON().notes[0].span, { start: 4, end: 19 }, 'and the JSON carries it structurally');
  A.clear();
});

test('selection is state: one note is current, and update edits it in place', () => {
  A.enable({ doc, subject: { title: 'x', url: '' } });
  A.clear();
  const a = A.add({ type: 'text', quote: { exact: 'one', prefix: '', suffix: '' } }, 'first');
  const b = A.add({ type: 'text', quote: { exact: 'two', prefix: '', suffix: '' } }, 'second');
  assert.equal(A.selected, null, 'nothing is selected until something is');

  A.select(b.id);
  assert.equal(A.selected.id, b.id);
  A.select(b.id);                       // re-selecting is not a toggle at the API level
  assert.equal(A.selected.id, b.id, 'select(id) is idempotent; the row handler owns the toggle');
  A.select(null);
  assert.equal(A.selected, null);

  // An unknown id selects nothing rather than pointing at a ghost.
  A.select('nope');
  assert.equal(A.selected, null);

  // Editing changes the note and leaves the anchor alone: a note is edited,
  // a passage is re-selected, and conflating them moves a pinned anchor.
  const before = a.target;
  A.update(a.id, 'first, revised');
  assert.equal(A.items[0].note, 'first, revised');
  assert.equal(A.items[0].target, before, 'the target is untouched');
  assert.ok(A.items[0].editedAt, 'an edit is dated');
  assert.equal(A.update('nope', 'x'), null, 'updating a missing id is a no-op, not a throw');

  // Removing the selected note clears the selection rather than leaving it
  // pointed at something that is gone.
  A.select(b.id);
  A.remove(b.id);
  assert.equal(A.selected, null);
  A.clear();
});

test('the set announces its changes, for anyone outside the card who wants to know', () => {
  A.enable({ doc, subject: { title: 'sample', url: 'https://example.test/s' } });
  A.clear();

  // The kit owns the data and announces that it moved. The card is the reading
  // surface now; the announcement survives it as a public signal, and is what
  // the drawer's Notes tab used to live on before that tab was retired.
  const seen = [];
  const onChange = () => seen.push(A.items.length);
  window.addEventListener('annotate:change', onChange);

  const it = A.add({ type: 'text', quote: { exact: 'one', prefix: '', suffix: '' }, selector: '#p1' }, 'first');
  A.update(it.id, 'first, revised');
  A.select(it.id, { scroll: false });
  A.remove(it.id);
  assert.deepEqual(seen, [1, 1, 1, 0], 'add, update, select and remove each announce');
  window.removeEventListener('annotate:change', onChange);
  assert.equal(typeof A.review, 'undefined', 'and Review is gone with the tab it asked for');
  A.clear();
});

test('announcements climb to the top window, since a listener is usually up there', () => {
  // A toss runs the annotated page in an iframe, so a listener is in the TOP
  // window while the kit is in the frame. An announcement that only reached its
  // own window was shouted into the frame nobody watches: measured 2026-08-09,
  // when Review reported "no drawer" with the launcher visible in the same
  // screenshot. Review is retired; the climb is what outlived it.
  //
  // jsdom's window.top is non-configurable, so the framed kit gets its own
  // stub window. That is honest to the case anyway: a second kit instance in a
  // second window is exactly what a toss produces.
  const seen = { self: [], top: [] };
  const topWin = { claim: false,
    dispatchEvent(e) { seen.top.push(e.type); return !topWin.claim; } };
  const frameWin = { dispatchEvent(e) { seen.self.push(e.type); return true; } };
  frameWin.top = topWin;
  loadKit('annotate.js', { window: frameWin });
  const F = frameWin.Annotate;

  assert.equal(F._announce('annotate:change'), false, 'nobody claimed it');
  assert.deepEqual(seen.self, ['annotate:change']);
  assert.deepEqual(seen.top, ['annotate:change'], 'and it reached the shell one frame up');

  topWin.claim = true;
  assert.equal(F._announce('annotate:change', true), true,
    'and a listener one frame up can claim it');

  // Unframed, top IS the window, and one dispatch must not become two: a
  // doubled change event is a doubled re-read of the whole set.
  seen.self.length = seen.top.length = 0;
  const plain = { dispatchEvent(e) { seen.self.push(e.type); return true; } };
  plain.top = plain;
  loadKit('annotate.js', { window: plain });
  plain.Annotate._announce('annotate:change');
  assert.deepEqual(seen.self, ['annotate:change'], 'announced once, not twice');

  // A cross-origin top throws on access; the local dispatch still stands.
  seen.self.length = 0;
  const walled = { dispatchEvent(e) { seen.self.push(e.type); return true; },
                   get top() { throw new Error('cross-origin'); } };
  loadKit('annotate.js', { window: walled });
  assert.doesNotThrow(() => walled.Annotate._announce('annotate:change'));
  assert.deepEqual(seen.self, ['annotate:change']);
});

test('a capture mode leaves its own way out, and dismissing keeps the notes', () => {
  A.enable({ doc, subject: { title: 'x', url: '' } });
  A.clear();
  A.add({ type: 'text', quote: { exact: 'one', prefix: '', suffix: '' } }, 'kept');

  // The card stays up through a capture mode. Hiding it also hid the chip that
  // exits, which left Region with a single exit: finish a note. There is no Esc
  // key on a phone, so a reader who opened it by mistake was stuck.
  A.startRegion();
  assert.equal(A._state.mode, 'region');
  assert.equal(A._state.panel.style.display, 'flex', 'the card is still on screen');
  const cover = [...doc.querySelectorAll('div')].find(d => d.style.cursor === 'crosshair');
  assert.ok(cover, 'the drag cover exists');
  assert.ok(+cover.style.zIndex < +A._state.ui.style.zIndex,
    'and sits UNDER the card, so the chip stays tappable');

  // Tapping the active chip is the way out, and it is reachable now.
  A._state.modeChips.region.dispatchEvent(new window.Event('click'));
  assert.equal(A._state.mode, null, 'the chip toggles the mode off');

  A.startPick();
  assert.equal(A._state.panel.style.display, 'flex', 'element mode keeps it too');
  A._state.modeChips.pick.dispatchEvent(new window.Event('click'));
  assert.equal(A._state.mode, null);

  // Dismissing is "put it away", not "throw it out": there is no launcher pill
  // to bring it back, so the notes have to survive for the drawer to show them.
  A.disable();
  assert.equal(A.enabled, false);
  assert.equal(A.items.length, 1, 'the set outlives the card');
  A.enable({ doc, subject: { title: 'x', url: '' } });
  assert.equal(A.items.length, 1, 'and comes back with it');
  A.clear();
});

test('remove and clear keep the list and paint state consistent', () => {
  A.add({ type: 'text', quote: { exact: 'one', prefix: '', suffix: '' } }, 'n1');
  A.add({ type: 'text', quote: { exact: 'two', prefix: '', suffix: '' } }, 'n2');
  assert.equal(A.items.length, 2);
  A.remove(A.items[0].id);
  assert.equal(A.items.length, 1);
  A.clear();
  assert.equal(A.items.length, 0);
  A.disable();
  assert.ok(!A.enabled);
});

// ── Dictation: the seam, not the engine ───────────────────────────────────
// The composition rules moved to node/test/dictate.test.mjs with the engine
// on 2026-08-09. What stays here is what the annotator owes the pair: it
// builds an engine from the kit when one is loaded, and it degrades to a
// composer with no microphone when one is not, rather than throwing on a
// window that never chained kits/dictate.js.
class FakeSR {
  constructor() { FakeSR.last = this; this.started = 0; }
  start() { this.started++; }
  stop() { this.onend && this.onend(); }
  say(parts) {
    const results = parts.map(p => Object.assign([{ transcript: p.t }], { isFinal: !!p.final }));
    results.resultIndex = 0;
    this.onresult({ resultIndex: 0, results });
  }
}

test('the annotator builds its engine from kits/dictate.js and paints what it hears', () => {
  window.SpeechRecognition = FakeSR;
  loadKit('dictate.js', { window });
  A.enable({ doc, subject: { title: 'x', url: '' } });
  const d = A._state.dict;
  assert.ok(d, 'the annotator built a dictation engine');

  // The wiring is the claim: text spoken into the engine reaches the buffer
  // the composer reads, through the callbacks enable() passed in.
  d.text = '';
  d.start();
  FakeSR.last.say([{ t: 'a note by voice', final: true }]);
  assert.equal(d.text, 'a note by voice.',
    'including the period the pause earned, which is the kit\'s rule and not the annotator\'s');
  d.stop();
  A.disable();
});

test('without the dictate kit the annotator still works, minus the microphone', () => {
  // A page may chain annotate.js alone. The composer must open, take a typed
  // note, and serialize; only the voice affordance is missing. Anything else
  // makes the kit pair a hard dependency, which it is deliberately not.
  // A SECOND WINDOW RE-POINTS THE REALM'S GLOBALS, and every later test in this
  // file pays for it unless they are put back. makeWindow assigns
  // global.document / global.window so a kit's BARE identifiers resolve
  // (bootstrap.mjs), and a kit that reaches for `document` rather than for the
  // one it was handed then builds into this throwaway window: caught when the
  // docked reader (kits/swipe-deck.js, which is document-bound by design)
  // mounted somewhere no assertion could see it.
  const { window: bare } = makeWindow({
    html: `<!doctype html><html><body><p id="t">Some text to annotate here.</p></body></html>`,
  });
  const restoreRealm = () => { global.window = window; global.document = doc; };
  bare.SpeechRecognition = FakeSR;      // a recognizer exists; the KIT does not
  loadKit('annotate.js', { window: bare });
  const B = bare.Annotate;
  B.enable({ doc: bare.document, subject: { title: 'bare', url: '' } });
  assert.equal(B.enabled, true, 'enable() survives a missing Dictate');
  assert.equal(bare.Annotate._state.dict, null, 'and leaves no engine behind');

  B.add({ type: 'text', quote: { exact: 'Some text', prefix: '', suffix: '' } }, 'typed');
  assert.equal(B.items.length, 1);
  assert.match(B.toMarkdown(), /typed/, 'the set still serializes');
  B.disable();
  restoreRealm();
});

test('the keyboard opens on the phrase that was on screen, not the one before it', () => {
  // stop() runs the engine's end handler, which clears the interim, so the
  // flush has to come first. The other order lost the sentence the reader was
  // looking at when they reached for the keyboard. Found in the stage's copy of
  // the same toggle (node/test/stage.test.mjs) and fixed in both.
  window.SpeechRecognition = FakeSR;
  loadKit('dictate.js', { window });
  A.enable({ doc, subject: { title: 'x', url: '' } });
  const d = A._state.dict;
  d.text = '';
  d.start();
  FakeSR.last.say([{ t: 'the settled part', final: true }]);
  FakeSR.last.say([{ t: 'and the part still being heard', final: false }]);

  openKeyboard(A._state);
  assert.equal(A._state.editing, true);
  assert.equal(A._state.compTa.value, 'the settled part. and the part still being heard.',
    'the interim rode into the textarea rather than being dropped by the stop');
  A.disable();
});

test('the composer paints through the kit and swaps its pad for a selection', () => {
  // The seam again: the offsets are the kit's, the pixels are this file's, and
  // the pad's face is a reading of the kit's state rather than a second copy
  // of it. The GESTURES are not here (a long press maps a point to a node,
  // which needs a layout engine); what is asserted is everything downstream.
  window.SpeechRecognition = FakeSR;
  loadKit('dictate.js', { window });
  A.enable({ doc, subject: { title: 'x', url: '' } });
  const S = A._state, d = S.dict;
  d.text = 'the quick brown fox';

  const body = S.compBody;
  // Text plus a caret at the end: the composer asks for `endCaret`, because a
  // caret at the very end is a null range and the surface would otherwise show
  // no cursor at exactly the place the cursor pad can always reach.
  assert.deepEqual([...body.childNodes].map(n => n.getAttribute('data-d')), ['text', 'caret'],
    'no selection, and the insertion point still says where it is');

  d.selectWordAt(6);                       // "quick"
  A._paintDraft();
  assert.deepEqual([...body.childNodes].map(n => n.getAttribute('data-d')),
    ['text', 'sel', 'text'], 'the text box holds only text');
  // The handles live in the LAYER, outside the scrolling box, so a ball above
  // the first line sits in the white space rather than being clipped by it.
  const layer = S.compStack;
  assert.deepEqual([...layer.querySelectorAll('[data-edge]')].map(n => n.getAttribute('data-edge')),
    ['start', 'end']);
  assert.ok(!body.querySelector('[data-edge]'), 'and none of them is inside the text');
  assert.equal(body.querySelector('[data-d="sel"]').textContent, 'quick');

  // The pad is now casing, and its fourth key is the way out of the mode.
  const keys = [...S.compPunct.children].map(b => b.textContent);
  assert.deepEqual(keys.slice(0, 3), ['AB', 'ab', 'Ab']);
  assert.equal(keys[3], '✕', 'and one key drops the selection, so the mode has an exit');

  S.compPunct.children[0].dispatchEvent(new window.Event('pointerdown', { bubbles: true }));
  assert.equal(d.text, 'the QUICK brown fox', 'the key cased the selection');

  S.compPunct.children[3].dispatchEvent(new window.Event('pointerdown', { bubbles: true }));
  assert.equal(d.hasSelection, false);
  assert.deepEqual([...S.compPunct.children].map(b => b.textContent).slice(0, 3), ['.', ',', '?'],
    'and the marks came back');
  A.disable();
});

test('the stitch is a key of its own, in two taps, and the full stop stays a full stop', () => {
  // Until 2026-09-08 the top mark cell became the stitch when the caret sat in
  // a sentence gap, and was a full stop everywhere else, including at the END,
  // where the caret rests during dictation and where the repair is wanted.
  // The stitch has its own key in the bottom row now, ported from
  // pages/dictate.html: the first tap ARMS it, walking the caret back to the
  // newest break and painting a marker in the seam; the second commits.
  window.SpeechRecognition = FakeSR;
  loadKit('dictate.js', { window });
  A.enable({ doc, subject: { title: 'x', url: '' } });
  A.clear();
  A.notePage({ listen: false });
  const S = A._state;
  const face = () => [...S.compPunct.children]
    .map(b => b._icon ? b._icon.className.replace('ph ph-', '') : b.textContent);
  const down = (b) => b.dispatchEvent(new window.Event('pointerdown', { bubbles: true }));
  const mendSpan = () => S.compBody.querySelector('[data-d="mend"]');

  S.dict.text = 'I went to the store. And then I came back';
  A._paintDraft();
  assert.deepEqual(face().slice(0, 3), ['.', ',', '?'], 'the marks column is the marks');
  assert.equal(S.compStitch.disabled, false, 'the stitch is live with the caret at the end');
  assert.equal(S.dict.stitchAim, 'back');

  S.dict.caretAt(20);                     // the gap
  assert.deepEqual(face().slice(0, 3), ['.', ',', '?'], 'and stays the marks with a caret in the gap');
  S.dict.caretAt(S.dict.text.length);

  // First tap: armed, nothing changed, the caret walked to the seam and the
  // seam is wrapped for the marker to measure.
  down(S.compStitch);
  assert.equal(S.compMend, true);
  assert.equal(S.dict.text, 'I went to the store. And then I came back', 'arming changes nothing');
  assert.ok(mendSpan(), 'the seam is marked in the paint');
  assert.equal(mendSpan().textContent, '. ');
  assert.match(S.compStitch.style.background, /254, 249, 195|#fef9c3/, 'and the key wears the armed tint');

  // Second tap: the mark goes and the capital comes down.
  down(S.compStitch);
  assert.equal(S.compMend, false);
  assert.equal(S.dict.text, 'I went to the store and then I came back');
  assert.ok(!mendSpan(), 'and the marker is swept');
  assert.equal(S.dict.range, null, 'the borrowed caret went back to the end');
  A.disable();
});

test('the armed stitch backs out on a touch of the words, and step back re-aims it', () => {
  window.SpeechRecognition = FakeSR;
  loadKit('dictate.js', { window });
  A.enable({ doc, subject: { title: 'x', url: '' } });
  A.clear();
  A.notePage({ listen: false });
  const S = A._state;
  const down = (b) => b.dispatchEvent(new window.Event('pointerdown', { bubbles: true }));
  const mendSpan = () => S.compBody.querySelector('[data-d="mend"]');

  S.dict.text = 'One thing. Two things. Three things';
  A._paintDraft();
  down(S.compStitch);
  assert.equal(mendSpan().textContent, '. ');
  assert.equal(S.dict.range.start, 'One thing. Two things. '.length, 'armed on the newest break');

  // Step back moves the caret to the break before, and the marker follows,
  // since it is read off the caret rather than stored. The arm stands.
  down(S.compJump);
  assert.equal(S.compMend, true, 'a caret move is not a disarm');
  assert.equal(S.dict.range.start, 'One thing. '.length);
  down(S.compStitch);
  assert.equal(S.dict.text, 'One thing two things. Three things', 'and the commit closed the older break');

  // Armed again, then a touch on the words: the arm goes and nothing changes.
  down(S.compStitch);
  assert.equal(S.compMend, true);
  const e = new window.Event('pointerdown', { bubbles: true });
  e.clientX = 20; e.clientY = 20; e.pointerType = 'touch';
  S.compView.dispatchEvent(e);
  assert.equal(S.compMend, false, 'a touch on the words ends a pending stitch');
  assert.equal(S.dict.text, 'One thing two things. Three things');
  assert.ok(!mendSpan());

  // And a change in the text puts it down too.
  down(S.compStitch);
  assert.equal(S.compMend, true);
  S.dict.punct(',');
  assert.equal(S.compMend, false, 'a change in the text ends it');
  A.disable();
});

test('noteSelection takes a range handed in when nothing is staged', () => {
  // The fab's selection offer turns the annotator on BECAUSE of a selection,
  // so the kit has no stage when the call arrives; the passage travels as the
  // Range the offer read, which is also what survives a platform that
  // collapses the selection on the tap.
  A.enable({ doc, subject: { title: 'x', url: '' } });
  A.clear();
  const S = A._state;
  assert.equal(S.sel, null);
  const p1 = doc.getElementById('p1').firstChild;
  const r = doc.createRange();
  r.setStart(p1, 4); r.setEnd(p1, 19);
  assert.equal(A.noteSelection({ range: r }), true);
  assert.ok(S.draft, 'a draft opened');
  assert.equal(S.draft.target.type, 'text');
  assert.equal(S.draft.target.quote.exact, 'quick brown fox');
  assert.equal(S.compose.style.display, 'flex');
  // A range inside the card's own UI is refused, as the live path refuses it.
  const r2 = doc.createRange();
  r2.selectNodeContents(S.compCap);
  S.draft = null; S.sel = null;
  assert.equal(A.noteSelection({ range: r2 }), false);
  A.disable();
});

// ── The expand's two rooms ──────────────────────────────────────────────────
// The expand used to do one thing, navigate, which on a wide screen threw away
// the page being annotated to show a draft that fits in a card. Past DOCK_MIN
// the far end opens in the house reader beside the page instead. The decision
// is a width, so these drive innerWidth directly: jsdom has no layout to read
// one from.
const widthAt = (px) => Object.defineProperty(window, 'innerWidth',
  { value: px, configurable: true, writable: true });
// A kit's bare identifiers resolve in the Node realm (bootstrap.mjs), and Node
// ships no localStorage, history or matchMedia there. The handoff would report
// that it did not fit on a store that is not present, and the deck would throw
// reaching for a history it does not have. jsdom has all three; point the realm
// at them, the way these tests already do for DOMParser.
globalThis.localStorage ??= window.localStorage;
globalThis.history ??= window.history;
globalThis.location ??= window.location;
globalThis.matchMedia ??= window.matchMedia;
globalThis.addEventListener ??= window.addEventListener.bind(window);
globalThis.removeEventListener ??= window.removeEventListener.bind(window);
const handoffKits = () => {
  window.SpeechRecognition = FakeSR;
  loadKit('dictate.js', { window });
  loadKit('dictate-handoff.js', { window });
  loadKit('swipe-deck.js', { window });
};
const reader = () => doc.querySelector('.sd-overlay');
// Two things here take a turn of the loop rather than happening on the call.
// The deck builds its slides in a requestAnimationFrame, so the frame is one
// tick behind open(); and dismissing is a history navigation, so the overlay
// leaves on the popstate rather than on close(). Both are the container's real
// behaviour, so the test waits rather than reaching past them.
const settle = () => new Promise(r => setTimeout(r, 40));
// AND ABSENCE IS POLLED, NOT SLEPT ON. A fixed wait passed alone and failed
// inside the full suite, where the loop is busier and the popstate lands
// later: the assertion was measuring the scheduler rather than the teardown.
// Bounded, so a reader that genuinely never goes still fails.
const gone = async (get, n = 100) => {
  for (let i = 0; i < n && get(); i++) await new Promise(r => setTimeout(r, 20));
  return get();
};

test('opening a draft warms the far end, once, so the tap lands on a warm cache', async () => {
  // The expand was fast on the second try and slow on the first, which is a
  // cold cache rather than anything being wrong. The seconds spent dictating
  // are free, so the document and its pre-build are fetched then.
  // A FRESH KIT, because "once per page load" means the flag is spent by the
  // first draft any earlier test opened. The isolated window is the same
  // pattern the no-dictate test uses, and it restores the realm after.
  const { window: fresh } = makeWindow({
    html: `<!doctype html><html><body><p>Warm me.</p></body></html>`,
  });
  loadKit('annotate.js', { window: fresh });
  const asked = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (u) => { asked.push(String(u)); return Promise.resolve({ ok: true }); };
  try {
    const W = fresh.Annotate;
    W.enable({ doc: fresh.document });
    W.notePage({ listen: false });
    assert.ok(asked.some(u => /pages\/dictate\.html/.test(u)), 'the page itself');
    assert.ok(asked.some(u => /dist\/dictate\.js/.test(u)),
      'and the build it imports, which is the rest of the cold cost');
    // Only those two: everything else the far end loads is already on this page.
    assert.equal(asked.length, 2);
    W.notePage({ listen: false });
    assert.equal(asked.length, 2, 'and once per page load, not once per draft');
    W.disable();
  } finally {
    globalThis.fetch = realFetch;
    global.window = window; global.document = doc;
  }
});

test('with room beside the page, the expand opens the house reader instead of leaving', async () => {
  handoffKits();
  widthAt(1280);
  A.enable({ doc, subject: { title: 'x', url: '' } });
  A.clear();
  A.notePage({ listen: false });
  const S = A._state;
  S.dict.text = 'a thought worth a bigger room';

  await A.goDictate(S.outBtn);
  await settle();
  // THE CONTAINER IS THE DECK, not a panel of the annotator's own: the same
  // reader the app's docs view opens, framing one thing.
  const ov = reader();
  assert.ok(ov, 'the house reader is up');
  const frame = ov.querySelector('iframe');
  assert.ok(frame, 'carrying the dictation page itself, not a second copy of it');
  assert.match(frame.src, /pages\/dictate\.html/);
  // A page whose job is hearing you fails silently in a frame without this.
  assert.match(frame.getAttribute('allow'), /microphone/);
  // A deck of one has nothing to page, so it says nothing about siblings.
  assert.ok(ov.querySelector('.row-start-4').classList.contains('hidden'),
    'and the pager is hidden, this being a deck of one');
  // And the words were handed over, which is the same carry the navigation makes.
  const raw = window.localStorage.getItem(window.dictateHandoff.KEY);
  assert.ok(raw && JSON.parse(raw).text.includes('a bigger room'));
  A.disable();
  assert.equal(await gone(reader), null, 'and turning the annotator off takes the reader with it');
});

test('with no host to dock it, the kit frames the reader and gives the width back', async () => {
  // A host that can dock installs __deckPane and owns the frame and the
  // reflow (the app does). With none, the kit stands in for one: the reader
  // takes a column, page scroll stays live, and the page reflows out from
  // under it rather than running beneath the text being annotated.
  handoffKits();
  widthAt(1280);
  const root = doc.documentElement;
  A.enable({ doc, subject: { title: 'x', url: '' } });
  A.clear();
  A.notePage({ listen: false });
  const S = A._state;
  S.dict.text = 'beside the page, not over it';
  await A.goDictate(S.outBtn);

  assert.equal(root.dataset.deckPane, 'dock', 'docked, so the deck leaves page scroll alone');
  assert.equal(root.style.getPropertyValue('--wt-dock-col'), 'clamp(20rem, 32vw, 27rem)');
  assert.equal(root.style.getPropertyValue('--deck-left'), 'calc(100vw - var(--wt-dock-col))',
    'the reader starts where the column does');
  assert.equal(doc.body.style.paddingRight, 'var(--wt-dock-col)',
    'and the page gives back exactly that column, one number for both');
  // The reader keeps no room at the bottom, launcher or not.
  assert.equal(root.style.getPropertyValue('--deck-bottom'), '');

  A._closeDock();
  assert.equal(await gone(reader), null);
  assert.equal(root.dataset.deckPane, undefined, 'every value is put back');
  assert.equal(root.style.getPropertyValue('--deck-left'), '');
  assert.equal(root.style.getPropertyValue('--deck-bottom'), '');
  assert.equal(doc.body.style.paddingRight, '');
  A.disable();
});

test('a reader that covers the page puts the card away, and gives it back', async () => {
  // Docked, the card keeps its corner: that is what docking is for. On a host
  // that answers 'inset' or 'full' the reader has the content area, and a card
  // floating above it sits on the far end's own words.
  handoffKits();
  widthAt(1280);
  window.__deckPane = () => {};                      // a host owns the pane
  doc.documentElement.dataset.deckPane = 'full';
  A.enable({ doc, subject: { title: 'x', url: '' } });
  A.clear();
  A.notePage({ listen: false });
  A._state.dict.text = 'covered, not lost';
  await A.goDictate(A._state.outBtn);
  await settle();
  assert.equal(A._state.panel.style.display, 'none', 'the card is out of the way');
  A._closeDock();
  await settle();
  assert.equal(A._state.panel.style.display, 'flex', 'and back when the reader goes');
  assert.equal(A.enabled, true, 'with the annotator still on, notes and all');

  // Docked, it stays: the page, the card and the notes are all still there.
  doc.documentElement.dataset.deckPane = 'dock';
  await A._dockDictate();
  await settle();
  assert.equal(A._state.panel.style.display, 'flex');
  A._closeDock();
  await settle();
  delete doc.documentElement.dataset.deckPane;
  delete window.__deckPane;
  A.disable();
});

test('where a launcher floats at the bottom, the reader still reaches the foot', async () => {
  // The launcher may cover the reader's controls; the reader drags it away
  // (the owner's rule, 2026-12-07: the launcher may cover a page, which keeps no room for it).
  handoffKits();
  widthAt(1280);
  const mount = doc.createElement('div');
  mount.setAttribute('x-data', 'fab()');
  doc.body.appendChild(mount);
  A.enable({ doc, subject: { title: 'x', url: '' } });
  A.clear();
  A.notePage({ listen: false });
  A._state.dict.text = 'under a launcher';
  await A.goDictate(A._state.outBtn);
  await settle();
  assert.equal(doc.documentElement.style.getPropertyValue('--deck-bottom'), '',
    'the reader keeps no room for the launcher');
  A.disable();
  await settle();
  mount.remove();
});

test('a host that docks for itself is left alone', async () => {
  handoffKits();
  widthAt(1280);
  window.__deckPane = () => {};
  A.enable({ doc, subject: { title: 'x', url: '' } });
  A.clear();
  A.notePage({ listen: false });
  const S = A._state;
  S.dict.text = 'the host owns its own pane';
  await A.goDictate(S.outBtn);
  await settle();
  assert.ok(reader(), 'the reader still opens');
  assert.equal(doc.body.style.paddingRight, '', 'but the frame and the reflow are the host\'s');
  assert.equal(doc.documentElement.style.getPropertyValue('--deck-left'), '');
  A.disable();
  await settle();
  delete window.__deckPane;
});

test('the card lets go of the draft once the far end has taken it, and not before', async () => {
  handoffKits();
  widthAt(1280);
  A.enable({ doc, subject: { title: 'x', url: '' } });
  A.clear();
  A.notePage({ listen: false });
  const S = A._state;
  S.dict.text = 'the words that are moving';
  await A.goDictate(S.outBtn);
  await settle();

  // Still here while the handoff is still sitting unread: a carry that never
  // lands must not empty the room it left.
  await new Promise(r => setTimeout(r, 400));
  assert.ok(S.draft, 'the draft stands while the key is unread');
  assert.equal(S.dict.text, 'the words that are moving');

  // The far end boots and takes it, which is the only signal that means the
  // words are safe to drop here.
  window.dictateHandoff.take();
  for (let i = 0; i < 30 && S.draft; i++) await new Promise(r => setTimeout(r, 60));
  assert.equal(S.draft, null, 'and then this composer closes');
  assert.equal(S.dict.text, '', 'so one room holds the words, not two');
  A.disable();
});

test('a phone still leaves for the page, since a strip beside a reader is not a page', async () => {
  handoffKits();
  widthAt(390);
  A.enable({ doc, subject: { title: 'x', url: '' } });
  A.clear();
  A.notePage({ listen: false });
  const S = A._state;
  S.dict.text = 'spoken on a phone';
  assert.equal(await gone(reader), null, 'nothing left standing from the test before');
  assert.equal(await A._dockDictate(), false, 'no room, so no dock');
  assert.equal(reader(), null);
  A.disable();
  widthAt(1024);
});

test('a second expand rebuilds the reader rather than standing a second one beside it', async () => {
  handoffKits();
  widthAt(1280);
  A.enable({ doc, subject: { title: 'x', url: '' } });
  const S = A._state;
  assert.equal(await A._dockDictate(), true);
  await settle();
  const first = S.dockFrame;
  // The far end takes its handoff at boot and only at boot, so a reader
  // already standing would never see a second draft. A fresh frame does.
  assert.equal(await A._dockDictate(), true);
  await settle();
  assert.equal(doc.querySelectorAll('.sd-overlay').length, 1, 'one reader, always');
  assert.notEqual(S.dockFrame, first, 'and it is a new load, not the old one re-pointed');
  A._closeDock();
  assert.equal(await gone(reader), null);
  A.disable();
});

// ── Naming a target ─────────────────────────────────────────────────────────
// The label was five branches written twice, once for the note list at 70
// characters and once for the composer's caption at 60, and the two had already
// drifted: only one guarded a note with no quote, and only one marked a page
// note with its glyph. One function serves both surfaces now. These are the
// gate on that: a later reader adding a sixth kind of target has one place to
// add it, and this fails if the two surfaces are ever forked again.
test('one function names a target, and both surfaces say the same words', () => {
  A.enable({ doc, subject: { title: 'x', url: '' } });
  A.clear();
  const S = A._state;
  const long = 'A passage long enough that the two lengths cut it in different places, which is the only way they differ.';
  const t = { type: 'text', quote: { exact: long } };
  assert.equal(A._describe(t, 70).length, 72, 'the quotes are outside the trim');
  assert.equal(A._describe(t, 60).length, 62);
  assert.ok(A._describe(t, 70).startsWith('“') && A._describe(t, 70).endsWith('”'));

  // Every kind is named, and a page note is marked the same way wherever it is
  // named: it was ▤ in the list and bare in the caption, one target reading two
  // ways depending on which surface was speaking.
  assert.equal(A._describe({ type: 'page' }), '▤ this page');
  assert.equal(A._describe({ type: 'section', title: 'Mechanism' }), '§ Mechanism');
  assert.equal(A._describe({ type: 'element', selector: 'main > p:nth-child(2)' }),
    '⌖ main > p:nth-child(2)');
  assert.equal(A._describe({ type: 'region', excerpt: 'the header row' }), '▭ the header row');
  // A note with no quote is named rather than throwing, which only one of the
  // two implementations used to manage.
  assert.equal(A._describe({ type: 'text' }), '“”');
  assert.equal(A._describe(null), '');

  // The two surfaces, on one note: the list row and the composer's caption.
  const it = A.add({ type: 'page' }, 'the words');
  assert.match(S.listEl.firstChild.textContent, /▤ this page/);
  A.editNote(it.id);
  assert.equal(S.compCap.textContent, 'Editing: ▤ this page');
  A.disable();
});

test('the markdown head is a different register, not a third length', () => {
  // It is a heading in a document a model will read: straight quotes, no
  // glyphs, the selector spelled out. Pinned so nobody folds it into describe
  // on the reasonable-looking theory that it is the same string.
  A.enable({ doc, subject: { title: 'x', url: '' } });
  A.clear();
  A.add({ type: 'page' }, 'about the page');
  A.add({ type: 'element', selector: 'main > p', excerpt: 'some words' }, 'about an element');
  const md = A.toMarkdown();
  assert.match(md, /## 1\. the page/, 'the page, not this page, and no glyph');
  assert.match(md, /## 2\. element main > p/, 'the selector, where the UI shows an excerpt');
  assert.ok(!/▤|⌖/.test(md), 'and no glyphs anywhere in it');
  A.disable();
});

// ── Re-aiming ───────────────────────────────────────────────────────────────
// A note's aim was fixed at the moment it was created: every way of aiming
// cancelled the draft first, so tapping an aim while editing discarded the edit
// and began a new note, and a note pointed at the wrong thing had to be deleted
// and retaken. The aim is a property of the note, so it is editable like the
// words are.
test('an aim taken while editing re-aims that note rather than starting another', () => {
  A.enable({ doc, subject: { title: 'x', url: '' } });
  A.clear();
  const S = A._state;
  const p1 = doc.getElementById('p1').firstChild;
  const r = doc.createRange();
  r.setStart(p1, 4); r.setEnd(p1, 19);            // "quick brown fox"
  A.noteSelection({ range: r });
  S.dict.text = 'this phrase is the one';
  A._state.compSave.dispatchEvent(new window.Event('click', { bubbles: true }));
  const it = A.items[0];
  assert.equal(it.target.type, 'text');
  assert.equal(it.target.quote.exact, 'quick brown fox');

  // Reopen it, then aim at the page instead.
  A.editNote(it.id);
  assert.equal(S.draft.editId, it.id);
  A.notePage({ listen: false });
  assert.equal(S.draft.editId, it.id, 'still the same note, not a new one');
  assert.equal(S.draft.target.type, 'page', 'aimed somewhere else');
  assert.equal(S.dict.text, 'this phrase is the one', 'and the words came with it');
  assert.match(S.compCap.textContent, /^Editing: /, 'the caption still says which state this is');

  S.compSave.dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.equal(A.items.length, 1, 'one note, re-aimed rather than duplicated');
  assert.equal(A.items[0].id, it.id);
  assert.equal(A.items[0].target.type, 'page', 'and the new aim survived the save');
  assert.equal(A.items[0].note, 'this phrase is the one');
  A.disable();
});

test('opening a different note while editing one is not a re-aim', () => {
  // editNote is the single caller that opts out: it opens ANOTHER note, so
  // carrying the edit in progress into it would put one note's words on
  // another's.
  A.enable({ doc, subject: { title: 'x', url: '' } });
  A.clear();
  const S = A._state;
  const a = A.add({ type: 'page' }, 'the first note');
  const b = A.add({ type: 'page' }, 'the second note');
  A.editNote(a.id);
  S.dict.text = 'the first note, revised';
  A.editNote(b.id);
  assert.equal(S.draft.editId, b.id, 'the second note is what is open');
  assert.equal(S.dict.text, 'the second note', 'with its own words, not the first note\'s');
  S.compSave.dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.equal(A.items.find(i => i.id === a.id).note, 'the first note',
    'and the abandoned edit changed nothing');
  A.disable();
});

test('a draft that was never a note still opens fresh, with no aim to carry', () => {
  A.enable({ doc, subject: { title: 'x', url: '' } });
  A.clear();
  const S = A._state;
  A.notePage({ listen: false });
  assert.equal(S.draft.editId, undefined, 'a new note has nothing to carry');
  S.dict.text = 'a fresh one';
  const p1 = doc.getElementById('p1').firstChild;
  const r = doc.createRange();
  r.setStart(p1, 4); r.setEnd(p1, 19);
  A.noteSelection({ range: r });
  assert.equal(S.draft.editId, undefined);
  assert.equal(S.dict.text, '', 'and re-aiming a draft that is not a note starts it over');
  A.disable();
});

// ── The expand, on the note it expands ──────────────────────────────────────
test('the expand sits on each note and on the draft, not on the panel header', () => {
  // It sat on the header row, where a control means "the panel", and it never
  // carried the panel: goDictate assembles ONE note and refuses when there is
  // none. Its behaviour was per-note and its position said per-card.
  window.SpeechRecognition = FakeSR;
  loadKit('dictate.js', { window });
  A.enable({ doc, subject: { title: 'x', url: '' } });
  A.clear();
  const S = A._state;
  const head = S.panel.firstChild;
  assert.ok(![...head.querySelectorAll('button')].some(b => b._icon
    && b._icon.className.includes('arrows-out')), 'the header carries no expand');

  const a = A.add({ type: 'page' }, 'the first note');
  A.add({ type: 'page' }, 'the second note');
  const rowKeys = (i) => [...S.listEl.children[i].querySelectorAll('button')];
  assert.equal(rowKeys(0)[1]._icon.className, 'ph ph-arrows-out', 'every row has its own');

  // And it carries THAT note, not the draft and not the newest.
  assert.equal(A.handoffText(a).split('\n').pop(), 'the first note');
  assert.equal(A.handoffText(A.items[1]).split('\n').pop(), 'the second note');

  // The draft keeps one too, on the caption, which is where the composer names
  // what the words are about.
  A.notePage({ listen: false });
  S.dict.text = 'words being written now';
  assert.ok(S.outBtn, 'the draft has an expand');
  assert.equal(S.compCap.parentNode, S.outBtn.parentNode, 'on the caption row, beside what it is about');
  assert.equal(A.handoffText().split('\n').pop(), 'words being written now',
    'and with no note named it carries the draft, as it always did');
  A.disable();
});

test('an icon key paints its glyph, which the swap alone could not', () => {
  // The pad's keys are plain buttons, so setIcon had no `_icon` to reach and
  // the one glyph face in the set, `¶`, rendered EMPTY. Found 2026-08-15 while
  // adding a second glyph key beside it.
  A.enable({ doc, subject: { title: 'x', url: '' } });
  A.clear();
  A.notePage({ listen: false });
  const S = A._state;
  S.compShiftBtn.dispatchEvent(new window.Event('pointerdown', { bubbles: true }));
  const para = S.compPunct.children[2];
  assert.ok(para._icon, 'the paragraph key has a face');
  assert.equal(para._icon.className, 'ph ph-paragraph');
  S.compShiftBtn.dispatchEvent(new window.Event('pointerdown', { bubbles: true }));
  assert.equal(S.compPunct.children[2].textContent, '?', 'and swapping back leaves no glyph behind');
  A.disable();
});

test('the card refuses the browser its own selection, from a stylesheet', () => {
  // The lock is a RULE, not an inline style, and the reason is a trap worth
  // keeping named. `-webkit-touch-callout` is absent from the CSSOM's property
  // list, so it survives only as authored attribute text, and any later
  // `.style.foo =` on that element re-serializes the attribute from its parsed
  // declarations and drops it. The frame writes `gridColumn` on the text cell
  // as it lays out, which took the lock off silently until this test caught it.
  window.SpeechRecognition = FakeSR;
  loadKit('dictate.js', { window });
  A.enable({ doc, subject: { title: 'x', url: '' } });
  const sheet = doc.getElementById('annotate-style');
  assert.ok(sheet, 'the kit injects one stylesheet, and the lock rides it');
  assert.match(sheet.textContent, /-webkit-touch-callout:\s*none/,
    'the iOS callout landing over the text is what this is for');
  assert.match(sheet.textContent, /user-select:\s*none/);
  assert.match(sheet.textContent, /textarea[^{]*\{[^}]*user-select:\s*text/,
    'and the one child that needs a real caret opts back out');

  // The inline write that used to hold it happens anyway, and must not matter.
  A._state.compView.style.gridColumn = '1 / 6';
  assert.match(doc.getElementById('annotate-style').textContent, /-webkit-touch-callout:\s*none/,
    'an inline write on the locked element cannot clobber a rule');
  A.disable();
});

test('a tap on the blank canvas sends the caret to the end', () => {
  // The listeners are on the SCROLL BOX, not on the painted span. A span
  // shrink-wraps to its text, so the canvas below the last line belongs to the
  // box and a tap there used to reach no handler at all: every tap that landed
  // on words worked, which is what hid it. jsdom has no layout, so
  // getClientRects is empty and hitsText answers false for every point, which
  // is exactly the case under test.
  window.SpeechRecognition = FakeSR;
  loadKit('dictate.js', { window });
  A.enable({ doc, subject: { title: 'x', url: '' } });
  const S = A._state, d = S.dict;
  d.text = 'the quick brown fox';
  d.selectWordAt(6);
  A._paintDraft();
  assert.equal(d.hasSelection, true);

  const tap = new window.Event('pointerup', { bubbles: true });
  tap.clientX = 50; tap.clientY = 500;
  S.compView.dispatchEvent(tap);

  assert.equal(d.range, null, 'the caret is past the last character, so the next words append');
  assert.equal(d.hasSelection, false);
  assert.equal(d.text, 'the quick brown fox', 'and getting there wrote nothing');
  assert.ok(!S.compStack.querySelector('[data-edge]'), 'the pins went with it');
  A.disable();
});

test('a keyboard writes into the draft, without asking for a textarea first', () => {
  // The read surface is a DISPLAY, so it takes no keystrokes of its own, and a
  // desktop reader had to ask for a textarea before a keyboard did anything.
  // Nothing about a physical keyboard needs asking: a printable key arriving
  // IS the device saying it has one, which beats any media query and covers a
  // keyboard paired to a phone for free.
  window.SpeechRecognition = FakeSR;
  loadKit('dictate.js', { window });
  A.enable({ doc, subject: { title: 'x', url: '' } });
  const S = A._state;
  const key = (init) => {
    const e = new window.Event('keydown', { bubbles: true, cancelable: true });
    Object.assign(e, { key: 'a', ctrlKey: false, metaKey: false, altKey: false }, init);
    doc.dispatchEvent(e);
    return e;
  };

  // No draft staged: the annotator is not a text editor at rest.
  key({ key: 'x' });
  assert.equal(S.dict.text, '');

  A.notePage({ listen: false });
  assert.ok(S.draft, 'a draft is open');
  for (const c of 'hi') key({ key: c });
  assert.equal(S.dict.text, 'hi', 'a key is not a phrase: no joining space between letters');

  key({ key: ' ' });
  key({ key: 't' });
  assert.equal(S.dict.text, 'hi t');
  key({ key: 'Backspace' });
  assert.equal(S.dict.text, 'hi ', 'backspace takes a character where the row key takes a word');
  key({ key: 'Enter' });
  assert.equal(S.dict.text, 'hi \n');

  // A shortcut this card does not claim is not a letter either, and stays the
  // platform's. (The three it does claim are the test below.)
  const before = S.dict.text;
  key({ key: 's', metaKey: true });
  assert.equal(S.dict.text, before, 'cmd-S belongs to the platform, not to us');
  const field = doc.createElement('input');
  doc.body.appendChild(field);
  const e = new window.Event('keydown', { bubbles: true, cancelable: true });
  Object.assign(e, { key: 'q' });
  field.dispatchEvent(e);
  assert.equal(S.dict.text, before, 'a key typed into a page input stays there');
  field.remove();

  // A RUN IS ONE STEP, and a change of kind ends the run: the letters, then
  // the backspace, then the newline are three steps rather than seven.
  S.dict.undo();
  assert.equal(S.dict.text, 'hi ', 'the newline');
  S.dict.undo();
  assert.equal(S.dict.text, 'hi t', 'the backspace');
  S.dict.undo();
  assert.equal(S.dict.text, '', 'and the whole typing run at once');
  A.disable();
});

test('the card claims three shortcuts, and only three', () => {
  // Undo, redo and word-delete were reachable by a key on the row and by no
  // keystroke at all, which left a keyboard reader tapping a button for the
  // one operation every editor binds. Claiming them costs the platform nothing
  // here: with a draft staged there is no native editable focused, so the
  // browser's own undo has nothing to undo.
  window.SpeechRecognition = FakeSR;
  loadKit('dictate.js', { window });
  A.enable({ doc, subject: { title: 'x', url: '' } });
  const S = A._state, d = S.dict;
  A.notePage({ listen: false });
  const key = (init) => {
    const e = new window.Event('keydown', { bubbles: true, cancelable: true });
    Object.assign(e, { key: 'a', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false }, init);
    doc.dispatchEvent(e);
    return e;
  };

  d.insert('one two three');
  assert.equal(d.canUndo, true);
  key({ key: 'z', metaKey: true });
  assert.equal(d.text, '', 'cmd-Z undoes');
  key({ key: 'z', metaKey: true, shiftKey: true });
  assert.equal(d.text, 'one two three', 'cmd-shift-Z redoes');
  key({ key: 'z', ctrlKey: true });
  assert.equal(d.text, '', 'and ctrl-Z is the same key on another platform');
  key({ key: 'y', ctrlKey: true });
  assert.equal(d.text, 'one two three', 'as ctrl-Y is for redo');

  // The word delete, in both spellings.
  key({ key: 'Backspace', altKey: true });
  assert.equal(d.text, 'one two', 'alt-Backspace takes a word');
  key({ key: 'Backspace', ctrlKey: true });
  assert.equal(d.text, 'one', 'and so does ctrl-Backspace');

  // Everything else with a modifier stays the platform's, and is not
  // preventDefault'd on the way past.
  const before = d.text;
  const e = key({ key: 'p', metaKey: true });
  assert.equal(d.text, before);
  assert.equal(e.defaultPrevented, false, 'cmd-P is the browser\'s, untouched');
  A.disable();
});

test('the card follows the input in use, not the device it thinks it is on', () => {
  // A media query is the wrong instrument here: `(pointer: fine)` is true of an
  // iPad with a keyboard case while the reader is still touching the screen,
  // and that reader would lose the affordances they are actively using. The
  // event is the evidence, which is the rule that let typing work with no
  // detection at all, and it follows a reader who switches hands mid-note.
  window.SpeechRecognition = FakeSR;
  loadKit('dictate.js', { window });
  const realPaint = window.Dictate.paint;
  const seen = [];
  window.Dictate.paint = (host, o) => { seen.push(o); return realPaint(host, o); };
  try {
    A.enable({ doc, subject: { title: 'x', url: '' } });
    const S = A._state;
    A.notePage({ listen: false });
    S.dict.text = 'the quick brown fox';
    S.precise = false;
    A._paintDraft();
    assert.notEqual(S.compPad.style.display, 'none', 'a thumb keeps the pad');
    assert.equal(S.compPunct.style.display, 'grid', 'and the marks');
    assert.equal(seen[seen.length - 1].handles, true, 'and the pins it taps to arm');

    // A physical keyboard: the soft one lives inside the textarea, which this
    // handler returns on, so a key reaching it is a real one.
    const e = new window.Event('keydown', { bubbles: true, cancelable: true });
    Object.assign(e, { key: 'x' });
    doc.dispatchEvent(e);
    assert.equal(S.precise, true);
    assert.equal(S.compPad.style.display, 'none', 'a click places a caret, so the pad goes');
    assert.equal(S.compPunct.style.display, 'none', 'and every mark is a keystroke away');
    assert.equal(seen[seen.length - 1].handles, false, 'and the pins go with them');
    assert.equal(S.compSave.style.gridColumn, '7 / 9',
      'save takes the corner, or the empty cell shows as a grey stripe');

    // THE CASING KEYS ARE THE EXCEPTION, and the column already swaps to them
    // when a selection is live: there is no key for "capitalise this".
    S.dict.select(4, 9);
    A._paintDraft();
    assert.equal(S.compPunct.style.display, 'grid',
      'the column comes back as the casing pad, which a keyboard cannot replace');
    assert.equal(seen[seen.length - 1].handles, false, 'the pins do not come back with it');

    // A finger takes it all back.
    const t = new window.MouseEvent('pointerdown', { clientX: 20, clientY: 20, bubbles: true });
    t.pointerType = 'touch';
    S.compView.dispatchEvent(t);
    A._paintDraft();
    assert.equal(S.precise, false);
    assert.notEqual(S.compPad.style.display, 'none');
    assert.equal(S.compSave.style.gridColumn, '7');
    A.disable();
  } finally { window.Dictate.paint = realPaint; }
});

test('shift extends from a fixed anchor, and anything else drops it', () => {
  // Which END of a selection is moving is a fact about the gesture, not about
  // the text, so the buffer holds {start, end} and the anchor lives in the
  // card. Defaults read the buffer, so a selection made by drag or long press
  // extends from its far end the first time shift is used on it.
  window.SpeechRecognition = FakeSR;
  loadKit('dictate.js', { window });
  A.enable({ doc, subject: { title: 'x', url: '' } });
  const S = A._state, d = S.dict;
  A.notePage({ listen: false });
  d.text = 'the quick brown fox';
  d.caretAt(9);
  const key = (k, shift) => {
    const e = new window.Event('keydown', { bubbles: true, cancelable: true });
    Object.assign(e, { key: k, shiftKey: !!shift });
    doc.dispatchEvent(e);
  };

  key('ArrowRight', true);
  key('ArrowRight', true);
  assert.deepEqual(d.range, { start: 9, end: 11 }, 'the anchor holds while the focus moves');
  key('ArrowLeft', true);
  assert.deepEqual(d.range, { start: 9, end: 10 }, 'and comes back without swapping ends');
  key('End', true);
  assert.deepEqual(d.range, { start: 9, end: 19 });
  key('Home', true);
  assert.deepEqual(d.range, { start: 0, end: 9 },
    'crossing the anchor is a selection on the other side of it, not an empty one');

  // A plain movement ends the extension: the next shift starts a new anchor.
  key('ArrowLeft');
  assert.equal(d.hasSelection, false);
  assert.equal(S.selAnchor, null, 'the anchor is dropped, not carried');
  key('ArrowRight', true);
  assert.deepEqual(d.range, { start: 0, end: 1 }, 'a fresh anchor where the caret was');

  // So does typing. A browser sends the capital itself, so shift plus a letter
  // arrives here as an ordinary character and must not read as a gesture.
  key('Z', true);
  assert.equal(d.text.includes('Z'), true, 'the capital was typed, not swallowed');
  assert.equal(S.selAnchor, null, 'and it ended the extension');
  A.disable();
});

test('the editor grows to the same ceiling the read surface has', () => {
  // The floor is the card as it stands, so the switch moves nothing; the
  // ceiling is the card the SAME text would make in dictation. Without it a
  // typed note scrolled at whatever height the card happened to be when the
  // keyboard opened while a dictated one ran on to the read surface's cap:
  // one buffer, two behaviours. jsdom has no layout, so the two measurements
  // are stubbed and what is asserted is the arithmetic over them.
  window.SpeechRecognition = FakeSR;
  loadKit('dictate.js', { window });
  A.enable({ doc, subject: { title: 'x', url: '' } });
  const S = A._state;
  S.compFrame.getBoundingClientRect = () => ({ height: 188 });
  S.compView.getBoundingClientRect = () => ({ height: 155 });

  A._openEditor();
  assert.equal(S.compTaBase, 186, 'the frame it found, less its own border');
  assert.equal(S.compTaMax, 203, 'plus what the read surface had left before its cap');
  assert.equal(S.compTa.style.height, '186px', 'and it opens at the floor');

  // Content taller than the floor grows the box, to the ceiling and no further.
  Object.defineProperty(S.compTa, 'scrollHeight', { value: 195, configurable: true });
  S.compTa.dispatchEvent(new window.Event('input', { bubbles: true }));
  assert.equal(S.compTa.style.height, '195px');
  Object.defineProperty(S.compTa, 'scrollHeight', { value: 400, configurable: true });
  S.compTa.dispatchEvent(new window.Event('input', { bubbles: true }));
  assert.equal(S.compTa.style.height, '203px', 'capped where dictation would be');

  // And back down: the box is measured from the floor each time rather than
  // from its current height, or deleting text would leave it stretched.
  Object.defineProperty(S.compTa, 'scrollHeight', { value: 80, configurable: true });
  S.compTa.dispatchEvent(new window.Event('input', { bubbles: true }));
  assert.equal(S.compTa.style.height, '186px', 'no ratchet');
  A.disable();
});

test('a mouse drag selects, and a touch drag still scrolls', () => {
  // The tap-to-arm pins exist because a FINGER dragging a handle covers the
  // words it is aiming at. A pointer does not, so asking a desktop reader to
  // tap twice for what one drag has always done is the gesture model leaking
  // out of the case it was designed for.
  window.SpeechRecognition = FakeSR;
  loadKit('dictate.js', { window });
  A.enable({ doc, subject: { title: 'x', url: '' } });
  const S = A._state;
  S.dict.text = 'the quick brown fox';
  A._paintDraft();

  let at = 0;
  doc.caretRangeFromPoint = () => ({ startContainer: S.compBody.firstChild, startOffset: at });
  const send = (type, x, init) => {
    const e = new window.MouseEvent(type, { clientX: x, clientY: 20, bubbles: true, ...init });
    e.pointerType = init && init.pointerType || 'mouse';
    S.compView.dispatchEvent(e);
    return e;
  };
  try {
    at = 4;
    send('pointerdown', 20);
    at = 15;
    send('pointermove', 90, { buttons: 1 });
    assert.deepEqual(S.dict.range, { start: 4, end: 15 }, 'the drag selected between the two points');
    send('pointerup', 90);
    assert.deepEqual(S.dict.range, { start: 4, end: 15 },
      'and the release does not read as a click that places a caret');

    // A touch drag is a SCROLL, and must stay one.
    S.dict.clearRange();
    at = 4;
    send('pointerdown', 20, { pointerType: 'touch' });
    at = 15;
    send('pointermove', 90, { buttons: 1, pointerType: 'touch' });
    assert.equal(S.dict.range, null, 'nothing selected: the box scrolled instead');
    A.disable();
  } finally { delete doc.caretRangeFromPoint; }
});

test('a long press off the words opens the keyboard, and on them still takes a word', async () => {
  // The press had two regions and one reading, so over the canvas it did
  // nothing: a dead gesture on the largest target on the card, at the moment
  // the double tap had just become the keyboard's only door. jsdom has no
  // layout, so hitsText answers false for every point, which IS the off-text
  // case; the on-text half stubs it true, the way the double-tap test does.
  window.SpeechRecognition = FakeSR;
  loadKit('dictate.js', { window });
  const realHits = window.Dictate.hitsText;
  try {
    A.enable({ doc, subject: { title: 'x', url: '' } });
    const S = A._state, d = S.dict;
    d.text = 'the quick brown fox';
    d.caretAt(4);
    A._paintDraft();

    const press = () => {
      const e = new window.Event('pointerdown', { bubbles: true });
      e.clientX = 20; e.clientY = 500;
      S.compView.dispatchEvent(e);
      return new Promise((done) => setTimeout(done, 520));   // past LONG_MS
    };

    await press();
    assert.equal(S.editing, true, 'a press on the canvas asks for the keyboard');
    assert.equal(S.compTa.selectionStart, 4,
      'and it opens on the caret the buffer was holding, collapsing nothing');
    S.compTa.dispatchEvent(new window.Event('blur', { bubbles: true }));
    assert.equal(S.editing, false);

    // On a word it is still a word selection: that reading is what a press
    // means everywhere, and it is the only one that region can support.
    window.Dictate.hitsText = () => true;
    doc.caretRangeFromPoint = () => ({ startContainer: S.compBody.firstChild, startOffset: 6 });
    await press();
    assert.equal(S.editing, false, 'no keyboard where there is a word to take');
    assert.deepEqual(d.range, { start: 4, end: 9 }, 'the word under the finger');
    A.disable();
  } finally { window.Dictate.hitsText = realHits; delete doc.caretRangeFromPoint; }
});

test('two taps in a run open the keyboard, with the caret where they landed', () => {
  // The double took the WORD until 2026-08-13, which the long press already
  // does and does better. The quick gesture is better spent on the mode
  // switch, since reaching the pencil to fix one letter is the trip this
  // surface asks for most, and the caret has to arrive where the reader
  // pointed or they point again through a textarea their thumb half covers.
  //
  // Two stubs, both for things jsdom does not have and both measured for real
  // elsewhere: hitsText needs client rects (its own geometry is in
  // dictate.test.mjs) and caret-from-point does not exist at all (the offset
  // arithmetic it feeds is Dictate.offsetAt, which is pure and tested).
  window.SpeechRecognition = FakeSR;
  loadKit('dictate.js', { window });
  const realHits = window.Dictate.hitsText;
  window.Dictate.hitsText = () => true;
  try {
    A.enable({ doc, subject: { title: 'x', url: '' } });
    const S = A._state, d = S.dict;
    d.text = 'the quick brown fox';
    A._paintDraft();
    doc.caretRangeFromPoint = () => ({ startContainer: S.compBody.firstChild, startOffset: 6 });

    const tap = () => {
      const e = new window.Event('pointerup', { bubbles: true });
      e.clientX = 20; e.clientY = 20;
      S.compView.dispatchEvent(e);
    };
    tap();
    assert.equal(S.editing, false, 'one tap is a placement, not a mode switch');
    assert.deepEqual(d.range, { start: 6, end: 6 }, 'and it puts the caret where it landed');
    tap();
    assert.equal(S.editing, true, 'the second opens the keyboard');
    assert.equal(S.compTa.value, 'the quick brown fox');
    assert.equal(S.compTa.selectionStart, 6, 'at the offset that was tapped, not at the end');

    // The run is reset by the open, so a third tap is a fresh first tap rather
    // than a select-all that no longer exists: once the read surface is gone
    // the platform's own gesture is where a reader looks for it.
    A.disable();

    // AND FROM THE CANVAS. Tapping the empty space under the words is the
    // gesture that most obviously means "let me type here", and it was the one
    // place the double did nothing: the canvas used to win before the count,
    // so a tap past the text could never be part of a run. The caret lands at
    // the end, which is what a tap there has always meant.
    window.Dictate.hitsText = () => false;
    A.enable({ doc, subject: { title: 'x', url: '' } });
    const S2 = A._state;
    S2.dict.text = 'the quick brown fox';
    A._paintDraft();
    tap2(S2); tap2(S2);
    assert.equal(S2.editing, true, 'a double on the canvas opens it too');
    assert.equal(S2.compTa.selectionStart, 19, 'at the end');
    A.disable();
  } finally { window.Dictate.hitsText = realHits; delete doc.caretRangeFromPoint; }
});

function tap2(S) {
  const e = new S.compView.ownerDocument.defaultView.Event('pointerup', { bubbles: true });
  e.clientX = 20; e.clientY = 20;
  S.compView.dispatchEvent(e);
}

test('a single tap places the caret, on a draft with nothing live yet', () => {
  // It used to place one only if something was already live: a selection, or a
  // caret placed earlier. A fresh draft has neither, so the first tap on the
  // words was dead, which is how it was reported (2026-08-14). There was never
  // a competing reading to protect, and the caret is not decoration: it is
  // where the next spoken words land.
  window.SpeechRecognition = FakeSR;
  loadKit('dictate.js', { window });
  const realHits = window.Dictate.hitsText;
  window.Dictate.hitsText = () => true;
  try {
    A.enable({ doc, subject: { title: 'x', url: '' } });
    const S = A._state, d = S.dict;
    d.text = 'the quick brown fox';
    A._paintDraft();
    assert.equal(d.range, null, 'nothing live: the caret reads as the end');
    doc.caretRangeFromPoint = () => ({ startContainer: S.compBody.firstChild, startOffset: 4 });

    const e = new window.Event('pointerup', { bubbles: true });
    e.clientX = 20; e.clientY = 20;
    S.compView.dispatchEvent(e);
    assert.deepEqual(d.range, { start: 4, end: 4 }, 'the tap placed it');

    // And what that buys, which is the point of placing one at all.
    d.punct('.');
    assert.equal(d.text.slice(0, 5), 'the .', 'so the next thing written lands there');
    A.disable();
  } finally { window.Dictate.hitsText = realHits; delete doc.caretRangeFromPoint; }
});

test('the caret is one caret: it survives the switch into the keyboard and back', () => {
  // Two surfaces, one insertion point. The textarea used to open at the end
  // however carefully the red caret had been placed, and leaving it sent the
  // caret back to the end however carefully it had been moved with the
  // keyboard, so a reader crossing the boundary placed it twice.
  window.SpeechRecognition = FakeSR;
  loadKit('dictate.js', { window });
  const realHits = window.Dictate.hitsText;
  A.enable({ doc, subject: { title: 'x', url: '' } });
  const S = A._state, d = S.dict;
  d.text = 'the quick brown fox';
  A._paintDraft();

  // In: the double tap that opens the keyboard lands the caret under itself,
  // and the keyboard opens there rather than at the end.
  window.Dictate.hitsText = () => true;
  doc.caretRangeFromPoint = () => ({ startContainer: S.compBody.firstChild, startOffset: 4 });
  openKeyboard(S);
  assert.equal(S.compTa.selectionStart, 4, 'the keyboard opens where the taps landed');
  assert.equal(S.compTa.selectionEnd, 4);

  // Out: where the keyboard left it is where the red one is.
  S.compTa.setSelectionRange(10, 15);
  S.compTa.dispatchEvent(new window.Event('blur', { bubbles: true }));
  assert.deepEqual(d.range, { start: 10, end: 15 },
    'and a selection comes back whole rather than collapsing to the end');

  // In again with no offset supplied, which is the canvas path: the caret the
  // buffer is holding is what the keyboard opens on, selection and all, so the
  // first character typed replaces exactly what the red one covered.
  window.Dictate.hitsText = realHits;
  delete doc.caretRangeFromPoint;
  A._openEditor();
  assert.equal(S.compTa.selectionStart, 10);
  assert.equal(S.compTa.selectionEnd, 15);

  // An edit that shortens the text cannot leave the caret past its end.
  S.compTa.value = 'short';
  S.compTa.setSelectionRange(5, 5);
  S.compTa.dispatchEvent(new window.Event('blur', { bubbles: true }));
  assert.equal(d.text, 'short');
  assert.equal(d.range, null, 'a caret at the very end is the buffer\'s null range');
  A.disable();
});

test('arming a pin ends a tap run', () => {
  // pointerdown already armed or disarmed the pin, and counting the pointerup
  // as well made "tap a pin, then tap the text" a double, which now opens the
  // keyboard on the gesture that is meant to move the edge. Measured in a real
  // browser first, where a scenario's pin tap and the canvas tap 120ms later
  // came back as one double.
  window.SpeechRecognition = FakeSR;
  loadKit('dictate.js', { window });
  const realHits = window.Dictate.hitsText;
  window.Dictate.hitsText = () => true;
  try {
    A.enable({ doc, subject: { title: 'x', url: '' } });
    const S = A._state;
    S.dict.text = 'the quick brown fox';
    S.dict.select(4, 9);
    S.compArmed = 'end';
    A._paintDraft();
    doc.caretRangeFromPoint = () => ({ startContainer: S.compBody.firstChild, startOffset: 2 });

    const p = S.compStack.querySelector('[data-edge="end"]');
    assert.ok(p, 'the pin is painted');
    const up = new window.Event('pointerup', { bubbles: true });
    up.clientX = 20; up.clientY = 20;
    p.dispatchEvent(up);
    tap2(S);
    assert.equal(S.editing, false, 'the tap after a pin is a first tap, not a second');
    A.disable();
  } finally { window.Dictate.hitsText = realHits; delete doc.caretRangeFromPoint; }
});

test('undo and redo stand where the pencil stood, and say whether they can', () => {
  // The pencil was a button for a gesture that is both shorter and better
  // aimed: the double tap opens the keyboard AND places the caret, where the
  // button could only guess at one. Retiring it paid for the pair, and the
  // pair is the one thing a voice buffer could not do, since the delete key
  // takes words where a recognizer mishears phrases.
  window.SpeechRecognition = FakeSR;
  loadKit('dictate.js', { window });
  A.enable({ doc, subject: { title: 'x', url: '' } });
  const S = A._state;
  assert.ok(!S.compEdit, 'no pencil left on the row');
  assert.match(S.compUndo._icon.className, /ph-arrow-counter-clockwise/);
  assert.match(S.compRedo._icon.className, /ph-arrow-clockwise/);

  A._paintDraft();
  assert.equal(S.compUndo.disabled, true, 'a fresh buffer has nothing to take back');
  assert.equal(S.compRedo.disabled, true);

  S.dict.insert('a phrase');
  A._paintDraft();
  assert.equal(S.compUndo.disabled, false, 'and a written one does');

  S.compUndo.dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.equal(S.dict.text, '', 'the key undoes the mutation');
  assert.equal(S.compRedo.disabled, false, 'and redo lights up behind it');
  S.compRedo.dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.equal(S.dict.text, 'a phrase');

  // The row grew columns (five when undo and redo arrived, seven when the
  // stitch and its step-back joined them on 2026-09-08), and the read surface
  // has to span every flexible one or the marks fall into a flexible cell and
  // the fixed one shows as a grey stripe.
  assert.match(S.compFrame.getAttribute('style'), /repeat\(7,minmax\(0,1fr\)\)\s*46px/);
  assert.equal(S.compView.style.gridColumn, '1 / 8');
  assert.equal(S.compJump.style.gridColumn, '4');
  assert.equal(S.compStitch.style.gridColumn, '5');
  assert.equal(S.compPad.style.gridColumn, '8');
  A.disable();
});

test('the keyboard mode has no controls of its own, and the keyboard is the way out', () => {
  // Three attempts went into making ONE of these buttons legible in edit mode:
  // the exit wore a microphone (read as recording), then an amber fill (read as
  // live), then a green check. The question was always which controls to keep,
  // and the answer is none. The keyboard brings its own delete, caret and
  // punctuation, so every cell here is a duplicate or a control for the mode
  // you are not in, and the way out is the keyboard's own dismiss, which is a
  // blur and nothing else.
  window.SpeechRecognition = FakeSR;
  loadKit('dictate.js', { window });
  A.enable({ doc, subject: { title: 'x', url: '' } });
  const S = A._state;
  const row = () => [S.compMic, S.compUndo, S.compRedo, S.compBack, S.compSave, S.compPad];

  A._paintDraft();
  assert.ok(row().every(b => b.style.display !== 'none'), 'dictation mode: a full control row');

  openKeyboard(S);
  assert.equal(S.editing, true, 'the keyboard is open');
  assert.ok(row().every(b => b.style.display === 'none'),
    'and every control is gone, including anything that could have been the exit');
  assert.equal(S.compPunct.style.display, 'none', 'marks included');

  // The keyboard's own dismiss. It leaves the typed text behind, which is what
  // makes taking the blur safe: a slip costs the keyboard, never the words.
  S.compTa.value = 'typed, then dismissed';
  S.compTa.dispatchEvent(new window.Event('blur', { bubbles: true }));
  assert.equal(S.editing, false, 'putting the keyboard away leaves edit mode');
  assert.equal(S.dict.text, 'typed, then dismissed', 'with the words kept');
  assert.ok(row().every(b => b.style.display !== 'none'), 'and the row back');
  A.disable();
});

test('the keyboard does not grow the card: the editor takes the frame it found', () => {
  // The editor opened at 30vh, so switching from speaking to typing grew the
  // whole card. Nothing about typing asks for more of the page than dictating
  // does; what it earns is the control row's height, inside the height the
  // frame already had. jsdom has no layout, so the frame's measurement is
  // stubbed and what is asserted is the arithmetic over it.
  window.SpeechRecognition = FakeSR;
  loadKit('dictate.js', { window });
  A.enable({ doc, subject: { title: 'x', url: '' } });
  const S = A._state;
  assert.ok(!/30vh/.test(S.compTa.getAttribute('style') || ''),
    'no viewport-sized editor left in the static style');

  S.compFrame.getBoundingClientRect = () => ({ height: 188 });
  openKeyboard(S);
  assert.equal(S.compTa.style.height, '186px', 'the frame it found, less its own border');
  assert.match(S.compTa.getAttribute('style'), /box-sizing:\s*border-box/,
    'or a content-box host would add the padding on top of it');

  S.compTa.dispatchEvent(new window.Event('blur', { bubbles: true }));
  assert.equal(S.compTa.style.height, '', 'and the pin is let go on the way out');

  // A frame with no layout to report leaves the static floor standing rather
  // than pinning the box to nothing.
  S.compFrame.getBoundingClientRect = () => ({ height: 0 });
  openKeyboard(S);
  assert.equal(S.compTa.style.height, '');
  A.disable();
});

test('leaving the keyboard resumes dictation only if it interrupted it', () => {
  // Closing used to call start() unconditionally, on the reading that
  // dictation is the default mode. A reader who had already stopped listening,
  // opened the keyboard and put it away came back to a live microphone they
  // never asked for. Both directions are pinned, since the resume itself is
  // wanted: it is the switching ON that was not.
  window.SpeechRecognition = FakeSR;
  loadKit('dictate.js', { window });
  A.enable({ doc, subject: { title: 'x', url: '' } });
  const S = A._state;
  const dismiss = () => S.compTa.dispatchEvent(new window.Event('blur', { bubbles: true }));

  // Live when the keyboard opens: resumed on the way out.
  S.dict.start();
  assert.equal(S.dict.listening, true);
  openKeyboard(S);
  assert.equal(S.dict.listening, false, 'the keyboard stops the engine');
  dismiss();
  assert.equal(S.dict.listening, true, 'and putting it away puts the engine back');

  // Stopped when the keyboard opens: still stopped on the way out.
  S.dict.stop();
  assert.equal(S.dict.listening, false);
  openKeyboard(S);
  dismiss();
  assert.equal(S.dict.listening, false,
    'and it does not switch the microphone on for a reader who had it off');
  A.disable();
});

test('a page note pins to nothing, and the set says which page it means', () => {
  // The case the other three targets leave out: the complaint is about the
  // page, not about a passage in it. Nothing is selected, so nothing anchors,
  // and the address in the serialization is what makes the note self-sufficient
  // (the workflow it replaces was opening another window and typing the page
  // out by hand).
  A.enable({ doc, subject: { title: 'pages/thing.html', url: 'https://example.test/blob/thing' } });
  A.clear();
  A.add({ type: 'page' }, 'the sidebar overlaps the footer under 400px');

  const md = A.toMarkdown();
  assert.ok(md.includes('# Notes — pages/thing.html'), md);
  assert.ok(md.includes('https://example.test/blob/thing'), 'the source address');
  assert.match(md, /Viewed at: http/, 'and the address it was read at, which the source URL does not give');
  assert.ok(md.includes('## 1. the page'), md);
  assert.ok(!md.includes('Path: `'), 'a page note claims no DOM path');
  assert.ok(md.includes('**Note:** the sidebar overlaps the footer under 400px'));

  const j = A.toJSON();
  assert.equal(j.notes[0].type, 'page');
  assert.equal(j.notes[0].quote, undefined, 'and carries no anchor it cannot honor');
  A.clear();
});

test('the Page chip opens a draft outright: no gesture to make first', () => {
  A.enable({ doc, subject: { title: 'pages/thing.html', url: 'https://example.test/blob/thing' } });
  A.clear();
  const S = A._state;

  S.pageChip.dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.equal(S.draft.target.type, 'page');
  assert.equal(S.compose.style.display, 'flex', 'the composer is open and listening');
  assert.match(S.compCap.textContent, /This page: pages\/thing\.html/,
    'and names what the note will be about');
  assert.ok(!S.draftBox, 'nothing is outlined, since nothing was aimed at');

  // A page note is not a MODE: there is nothing to exit, so it leaves the two
  // that are unlit.
  assert.equal(S.mode, null);
  A.disable();
});

// ── A quote resolves into the block it starts, not the whitespace before it ──
//
// offsetPoint maps a text offset back to a (node, offset) pair, and an offset
// that ends one text node also begins the next, so at a block boundary two
// rows match. Taking the first for both ends of a range put every START on the
// trailing edge of what came before, which between two blocks is the
// inter-element whitespace, whose parent is the container. The quote, the
// anchor and the highlight were all correct; what got the wrong answer was
// "which element is this range in", which elementOf asks (blockOf on the
// range's start) for scrollToTarget and for anything else that needs the node.
//
// The gate has to select from a block's FIRST character, which is what
// selecting a whole sentence does. Every other quote in this suite starts
// mid-block, which is why the defect lived here unseen until 2026-09-07.
test('a quote that starts a block resolves into that block', () => {
  A.enable({ doc, subject: { title: 'x', url: '' } });
  const p1 = doc.getElementById('p1').firstChild;
  const r = doc.createRange();
  r.setStart(p1, 0); r.setEnd(p1, 19);
  const q = A._quoteFor(doc.body, r);
  assert.match(q.exact, /^The quick brown fox/, 'the quote itself was never the problem');

  const rr = A._resolveQuote(doc.body, q);
  assert.equal(rr.startContainer, p1,
    'the start lands in the paragraph, not the whitespace text node before it');
  assert.equal(rr.startOffset, 0);
  A.disable();
});

test('the count rides the list reading, and is empty until there is one', () => {
  // It was the expander's, `Notes 3 ⌄`, and the expander went with the
  // collapsed state (2026-09-06): a number saying how many notes there are
  // belongs on the control that shows them, not on one that used to open them.
  A.enable({ doc, subject: { title: 'x', url: '' } });
  A.clear();
  const S = A._state;

  assert.equal(S.countEl.textContent, '', 'no number until there is one');
  assert.equal(S.readChips.notes.contains(S.countEl), true, 'and it rides the list key');
  A.add({ type: 'page' }, 'one');
  A.add({ type: 'page' }, 'two');
  assert.equal(S.countEl.textContent, '2');
  A.remove(A.items[0].id);
  assert.equal(S.countEl.textContent, '1', 'and follows the set down');
  A.clear();
  assert.equal(S.countEl.textContent, '', 'back to a bare glyph on an empty set');
  A.disable();
});

// ── One card state, and the launcher owns the other one ────────────────────
//
// Collapsed was the writing surface and expanded the reading surface, and the
// reader carried a toggle between them on a header with no room for it. The
// real question was whether the card is THERE, and nothing anywhere answered
// it: a card raised by a long press could not be put down by one.

test('there is no collapsed state left to reach', () => {
  A.enable({ doc, subject: { title: 'x', url: '' } });
  A.clear();
  const S = A._state;
  assert.equal(A.expand, undefined, 'the API no longer offers to open what is always open');
  assert.equal(A.expanded, undefined, 'nor a flag saying which of two states it is in');
  assert.equal(S.expandBtn, undefined, 'and the header carries no key for it');

  // The window applies on arrival rather than on a first tap, so the readings
  // strip, the list and the set actions are all there to be reached.
  assert.equal(S.readBar.style.display, 'flex');
  A.add({ type: 'page' }, 'one');
  assert.equal(S.listEl.style.display, 'flex');
  assert.equal(S.setActs.style.display, 'flex');
  assert.match(S.panel.style.height, /^\d+px$/, 'and the card is windowed from the start');
  A.clear();
  A.disable();
});

test('the height came down 15% to pay for the card always being windowed', () => {
  // Writing a note used to happen over a content-sized card. Every figure took
  // the same cut so the shape holds at every viewport rather than the cap
  // moving relative to the fraction.
  const src = readFileSync(path.join(repoRoot, 'lib/kits/annotate.js'), 'utf8');
  assert.match(src, /Math\.max\(204, Math\.min\(374, Math\.round\(vh \* 0\.47\)/,
    'the windowed height is 204/374/0.47, which is 240/440/0.55 less 15%');
  assert.match(src, /PANEL_MAX = 'min\(408px,60vh\)'/,
    'and the declared fallback is 480/70vh less 15%');
});

test('the launcher-staged page draft opens idle: an offer, not a recorder', () => {
  // Every other draft is opened by aiming at something, so starting the engine
  // is what the reader just asked for. The launcher's menu stages a page draft
  // nobody aimed, and a microphone that switches itself on there is a recorder
  // the reader never started. The hint has to agree, which is why it reports
  // the engine rather than the mode.
  A.enable({ doc, subject: { title: 'x', url: '' } });
  A.clear();
  const S = A._state;

  A.notePage();
  assert.equal(S.draft.target.type, 'page');
  assert.equal(S.dict.listening, true, 'the chip path still starts listening');
  assert.match(S.compHint.textContent, /^Listening/);

  A.notePage({ listen: false });
  assert.equal(S.draft.target.type, 'page');
  assert.equal(S.dict.listening, false, 'the launcher path does not');
  assert.match(S.compHint.textContent, /Tap the microphone/,
    'and the hint says what to do rather than claiming it is listening');

  // Still a draft in every other respect: the mic is one tap away, and the
  // save key is live for a note that was typed.
  assert.equal(S.compose.style.display, 'flex');
  S.dict.start();
  assert.match(S.compHint.textContent, /^Listening/, 'starting it repaints the hint');
  A.disable();
});

test('the aim menu is placed inside the card, not against the viewport', () => {
  // It hung off the body at fixed coordinates read from the button, which a
  // pinch-zoomed phone put most of a screen away from it: the card's position
  // is declarative and the browser keeps it consistent as the visual viewport
  // moves, while the menu's was a number computed once and frozen. Reported
  // from a device 2026-08-27.
  //
  // What this holds is the SHAPE of the fix, which is all jsdom can see: the
  // menu is a child of the card and positioned absolutely, so the browser does
  // the arithmetic and zoom moves both together. The pixel result needs a real
  // viewport and is not gated anywhere.
  A.enable({ doc, subject: { title: 'x', url: '' } });
  A.clear();
  const S = A._state;

  assert.equal(S.aimMenu.style.position, 'absolute',
    'absolute, so it resolves against the card rather than the viewport');
  assert.ok(S.ui.contains(S.aimMenu),
    'and it hangs off the card, so a dragged or zoomed card carries it');
  assert.ok(!S.panel.contains(S.aimMenu),
    'but outside the panel, which clips for its corners');
  assert.notEqual(S.aimMenu.parentElement, doc.body,
    'never the body: that is what made its coordinates independent of the card');
  A.disable();
});

test('an unaimed note is a page note, and the menu names the aim in force', async () => {
  // The page was a chip on the header, which read as though page association
  // were something a control supplied. It never was: mdHead and jsonFor put the
  // title and address at the head of every serialization, whatever the target.
  // What the page target carries is the ABSENCE of an anchor, so it is what an
  // unaimed note resolves to, and the card offers only the aims that are not
  // the default.
  A.enable({ doc, subject: { title: 'x', url: 'https://e.test/p' } });
  A.clear();
  const S = A._state;

  const bare = A.add(null, 'no aim at all');
  assert.deepEqual(bare.target, { type: 'page' }, 'an omitted target is the page');
  assert.match(A.toMarkdown(), /## 1\. the page/, 'and it serializes as one');

  // The button carries the aim in force, which at rest is the default. It
  // carries it as a GLYPH, so the header holds one line on a phone once the
  // card is expanded; the word is in the title and the aria-label.
  assert.match(S.aimGlyph.className, /\bph-file\b/);
  assert.equal(S.aimBtn.dataset.titleTip, 'What the next note is about: Page');
  assert.equal(S.aimMenu.style.display, 'none', 'and the alternatives cost nothing until asked for');

  S.aimBtn.dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.equal(S.aimMenu.style.display, 'block');

  // Arming an aim renames the button and lights it, so a mode is never a state
  // you have to remember being in.
  S.modeChips.region.dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.match(S.aimGlyph.className, /\bph-frame-corners\b/);
  assert.equal(S.aimBtn.dataset.titleTip, 'What the next note is about: Region');
  assert.equal(S.aimBtn.style.backgroundColor, 'rgb(250, 204, 21)');
  assert.equal(S.aimMenu.style.display, 'none', 'and picking closes the menu');

  // AND PAGE IS THE WAY OUT. Backing out of a mode used to mean knowing to tap
  // the lit chip again, an exit with nothing on screen naming it.
  S.pageChip.dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.equal(S.mode, null, 'the mode is off');
  assert.match(S.aimGlyph.className, /\bph-file\b/);
  A.clear();
  A.disable();
});

test('the card spends its whitespace evenly: an empty list is not a band', () => {
  // The list's bottom padding separates the last note from the card's edge.
  // With no notes there is nothing to separate, and the 8px stacked under the
  // composer's own 8px: measured with a draft open and nothing filed, 17px
  // below the frame against 9 down either side. The header controls carry the
  // action row's height for the same reason, a control half the height of the
  // ones under it reading as a label that happens to be tappable.
  A.enable({ doc, subject: { title: 'x', url: 'https://e.test/p' } });
  A.clear();
  const S = A._state;
  A.notePage({ listen: false });
  assert.equal(S.listEl.style.paddingBottom, '0px', 'nothing filed, so no band');

  A.add({ target: { type: 'page' }, note: 'one' });
  assert.equal(S.listEl.style.paddingBottom, '8px', 'and it returns with the first note');

  // The aim button is the header's third control and matches the two beside
  // it: a control half the height of its neighbours reads as a label that
  // happens to be tappable.
  assert.match(S.aimBtn.getAttribute('style'), /min-height:\s*30px/, 'and the aim button matches the title and the eye');
  A.disable();
});

test('the cursor pad moves the caret and not the text', () => {
  // Placing a caret by touching the text puts a thumb over the two words
  // either side of the target, and a second tap there takes the word instead:
  // the one gesture for "put it between these two" hid its target and had a
  // homonym. The pad is a relative pointer, so the finger is elsewhere.
  //
  // The DRAG is a real-browser fact (it maps a virtual point to an offset
  // through caret-from-point, which jsdom does not implement), and is measured
  // in node/render/scenarios/annotate-cursor-pad.mjs. What is asserted here
  // is the wiring around it, including that a drag with no layout to read
  // leaves the buffer exactly as it was rather than guessing.
  window.SpeechRecognition = FakeSR;
  loadKit('dictate.js', { window });
  A.enable({ doc, subject: { title: 'x', url: '' } });
  const S = A._state;
  S.dict.text = 'the quick brown fox';
  S.dict.caretAt(4);
  A._paintDraft();

  assert.ok(S.compPad, 'the pad sits in the control row');
  assert.match(S.compPad.dataset.titleTip, /drag to move the cursor/i);
  assert.match(S.compPad.getAttribute('style'), /touch-action:\s*none/,
    'or a phone scrolls the page instead of dragging');

  const at = (type, x, y) => S.compPad.dispatchEvent(
    new window.MouseEvent(type, { clientX: x, clientY: y, bubbles: true }));
  assert.doesNotThrow(() => { at('pointerdown', 50, 50); at('pointermove', 20, 50); at('pointerup', 20, 50); });
  assert.deepEqual(S.dict.range, { start: 4, end: 4 }, 'no layout to read, so nothing moved');
  assert.equal(S.dict.text, 'the quick brown fox', 'and the buffer is never what the pad touches');

  // The keyboard brings its own caret, so the pad goes in edit mode, with the
  // rest of the row. Dimming it in place was the earlier answer, on the rule
  // that a grid cell which disappears takes its column with it; hiding the
  // whole row leaves nothing beside it for a border to jog against.
  openKeyboard(S);
  assert.equal(S.compPad.style.display, 'none');
  S.compTa.dispatchEvent(new window.Event('blur', { bubbles: true }));
  assert.equal(S.compPad.style.display, 'flex', 'and comes back with the read surface');
  A.disable();
});

test('a pad drag makes the selection pins transparent to the caret lookup', () => {
  // The pad aims AT the armed pin, and a pin's hit box is 32px wide, so
  // caret-from-point answered with the pin rather than with the word under it
  // and the edge did not move until the aim point had cleared the pin's own
  // box. Measured in a real browser on 2026-08-13: a sweep across the text
  // reported a 32px dead band at each pin, and a slow drag stepped the edge
  // 13, 15, 17. The rule is CSS keyed on an attribute, because the painter
  // rebuilds every pin on every repaint and a repaint happens on every move.
  window.SpeechRecognition = FakeSR;
  loadKit('dictate.js', { window });
  A.enable({ doc, subject: { title: 'x', url: '' } });
  const S = A._state;
  S.dict.text = 'the quick brown fox';
  S.dict.select(4, 9);
  S.compArmed = 'end';
  A._paintDraft();

  const css = doc.getElementById('annotate-style').textContent;
  assert.match(css, /\[data-annotate-pad\]\s*\[data-edge\]\s*\{\s*pointer-events:\s*none/,
    'the rule that stands the pins down');

  const at = (type, x, y) => S.compPad.dispatchEvent(
    new window.MouseEvent(type, { clientX: x, clientY: y, bubbles: true }));
  at('pointerdown', 50, 50);
  assert.equal(S.compStack.hasAttribute('data-annotate-pad'), true, 'set for the length of the drag');
  at('pointerup', 50, 50);
  assert.equal(S.compStack.hasAttribute('data-annotate-pad'), false, 'and a tap arms a pin again');
  A.disable();
});

test('the card refuses the platform’s selection, and the textarea takes it back', () => {
  // The card runs a selection mechanism of its own, so the platform's is not a
  // fallback but a competitor: a long press over any of this furniture (the
  // caption, a note row, the painted buffer) means "select this word" to the
  // browser, and that is what came back from the field on 2026-08-12. The lock
  // sits on the card rather than on the read surface, because the card is what
  // a thumb lands on. It is also no longer conditional on the dictation kit
  // having loaded first, which made it a lock that was off exactly when
  // nothing was watching.
  A.enable({ doc, subject: { title: 'x', url: '' } });
  const S = A._state;
  const style = (el) => el.getAttribute('style') || '';

  // The selection half is a stylesheet rule (see the test above); what stays
  // inline is TOUCH, which is a real CSSOM property and survives.
  assert.match(style(S.ui), /touch-action:\s*none/);
  for (const [name, node] of [['the read surface', S.compView], ['the note list', S.listEl],
                              ['the editor', S.compTa]]) {
    assert.match(style(node), /touch-action:\s*pan-y/, name + ' scrolls');
    assert.match(style(node), /overscroll-behavior:\s*contain/, name + ' keeps its overscroll');
  }
  A.disable();
});

test('a note row carries four keys over it, and Edit reopens it in the composer', async () => {
  // The row carried a bare ×, then a ⋮ menu, and now the verbs themselves: one
  // tap each rather than one to open and one to choose. They float over the
  // row, so the note keeps its full width and only the caption's first line
  // gives ground. Expand joined them when it left the header, where its
  // position said "the panel" and its behaviour had always been one note.
  window.SpeechRecognition = FakeSR;
  loadKit('dictate.js', { window });
  A.enable({ doc, subject: { title: 'x', url: '' } });
  A.clear();
  const S = A._state;
  const it = A.add({ type: 'page' }, 'the ref bar wraps');

  const row = S.listEl.firstChild;
  const css = (el) => el.getAttribute('style') || '';
  const keys = [...row.querySelectorAll('button')];
  assert.equal(keys.length, 4, 'edit, expand, copy, remove');
  assert.deepEqual(keys.map(b => b._icon.className),
    ['ph ph-pencil-simple', 'ph ph-arrows-out', 'ph ph-copy', 'ph ph-trash']);
  assert.match(keys[3].style.color, /#dc2626|rgb\(220, 38, 38\)/,
    'remove is a single tap now, so it is tinted for what it does');
  assert.equal(row.textContent.includes('×'), false, 'and no bare × beside it');
  const cluster = keys[0].parentNode;
  assert.match(css(cluster), /position:\s*absolute/,
    'the keys float rather than taking a column off every row');
  assert.match(css(row), /position:\s*relative/, 'and float against the row, not the list');
  assert.match(css(row.firstChild.firstChild), /padding-right:\s*112px/,
    'the caption alone reserves room, so the note and the address run full width');

  // Edit stages the SAME note: same target, its text loaded, nothing recording,
  // and saving updates rather than adding a second one.
  keys[0].dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.equal(S.draft.editId, it.id);
  assert.equal(S.draft.target, it.target, 'an edit never re-aims the anchor');
  assert.equal(S.dict.text, 'the ref bar wraps', 'the note is loaded to be revised, not retyped');
  assert.equal(S.dict.listening, false, 'and the microphone stays off over words already written');
  assert.match(S.compCap.textContent, /^Editing: /);

  S.dict.text = 'the ref bar wraps under 380px';
  S.compSave.dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.equal(A.items.length, 1, 'one note, revised');
  assert.equal(A.items[0].id, it.id);
  assert.equal(A.items[0].note, 'the ref bar wraps under 380px');
  assert.ok(A.items[0].editedAt, 'and the edit is dated');

  // Copy takes the WORDS and nothing else: no heading, no quote, no address.
  // The markdown serialization is the other errand and has its own button.
  // The kit runs in the NODE realm (bootstrap's loadKit hands it `window` as a
  // parameter, not as the global), so a bare `navigator` in the source resolves
  // here rather than on the jsdom window. Stub the one it actually reads.
  let copied = null;
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true, value: { clipboard: { writeText: async (t) => { copied = t; } } },
  });
  const rowNow = S.listEl.firstChild;
  [...rowNow.querySelectorAll('button')][2].dispatchEvent(new window.Event('click', { bubbles: true }));
  await new Promise(r => setTimeout(r, 0));
  assert.equal(copied, 'the ref bar wraps under 380px');

  // And remove is one tap, on the row rather than through a menu.
  [...S.listEl.firstChild.querySelectorAll('button')][3]
    .dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.equal(A.items.length, 0);
  A.disable();
});

test('a drag surface cancels the touch itself, not just its touch-action', () => {
  // `touch-action: none` is the fix everyone reaches for, and inside a
  // sheet-presented in-app browser it is not sufficient: the host dismisses on
  // the web view's SCROLL, and only a cancelled touch event stops one reaching
  // it. Measured on device across five variants (docs/ios-sheet-drags.md); the
  // negative result for touch-action alone is the reason this test exists,
  // since nothing headless can reproduce the dismissal itself.
  A.enable({ doc, subject: { title: 'x', url: '' } });
  A.clear();
  A.add({ type: 'page' }, 'a note, so the card has a row');
  const S = A._state;
  const touch = (node, type = 'touchstart') => {
    const e = new window.Event(type, { bubbles: true, cancelable: true });
    node.dispatchEvent(e);
    return e.defaultPrevented;
  };

  // The pad is the drag this was worked out for. Both events, since cancelling
  // touchstart is what also takes the selection and the callout.
  assert.equal(touch(S.compPad, 'touchstart'), true);
  assert.equal(touch(S.compPad, 'touchmove'), true);

  // The card's header is a drag handle too, and it now holds the capture chips.
  // Cancelling touchstart suppresses the compatibility CLICK, so a chip inside
  // it must be skipped or it stops working on a phone entirely.
  // The header is the panel's first child, and the drag handle that moves the
  // card. (Selected by position rather than by style: the CSSOM re-serializes
  // `cursor:move` with a space, so a style-substring match is a false negative
  // waiting to happen.)
  const header = S.panel.firstChild;
  assert.equal(header.firstChild, S.placeBtn, 'the header, by position');
  assert.equal(touch(header, 'touchstart'), true, 'the bare header cancels');
  assert.equal(touch(S.pageChip, 'touchstart'), false,
    'and a chip inside it does not, or a tap on it would never become a click');
  A.disable();
});

test('element mode stages from a tap, with no mouse having moved first', () => {
  // The mode ran on `mousemove` for the hover and a captured document `click`
  // for the stage, and a phone sends neither reliably: there is no mousemove
  // before a tap, so the staged element was still null when the click arrived,
  // and iOS withholds click from a document-level listener when the tapped
  // element is not itself clickable. Both are invisible from the code, since
  // every mouse path works. Field report, 2026-08-14: tapping produced nothing.
  A.enable({ doc, subject: { title: 'x', url: '' } });
  A.clear();
  const p1 = doc.getElementById('p1');
  // jsdom has no layout, so what is under a point is the one thing stubbed.
  // Everything downstream of the hit is the kit's own.
  doc.elementsFromPoint = () => [p1];

  A.startPick();
  const cover = [...doc.querySelectorAll('div')]
    .filter(d => d.style.cursor === 'crosshair').pop();
  assert.ok(cover, 'the mode lays a cover, so a tap has something to land on');
  assert.ok(!/touch-action:\s*none/.test(cover.getAttribute('style') || ''),
    'and it keeps the page scrollable: finding the element is half the mode');
  assert.ok(+cover.style.zIndex < +A._state.ui.style.zIndex,
    'under the card, so the chip that exits stays tappable');

  const at = (type, x, y) => cover.dispatchEvent(
    new window.MouseEvent(type, { clientX: x, clientY: y, bubbles: true }));
  // Diffed against what is already on the page: an earlier test's floating
  // selection chip carries the same words.
  const chips = () => new Set([...doc.querySelectorAll('button')].filter(b => b.textContent === '+ note'));
  const before = chips();
  const offer = () => [...chips()].find(b => !before.has(b));

  // A press that travels is a scroll, not a tap: the reader is looking for the
  // element rather than choosing one.
  at('pointerdown', 40, 40);
  at('pointermove', 40, 240);
  at('pointerup', 40, 240);
  assert.ok(!offer(), 'a drag scrolls and stages nothing');

  at('pointerdown', 40, 40);
  at('pointerup', 40, 40);
  const btn = offer();
  assert.ok(btn, 'a tap stages the element under it and offers the note');

  btn.dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.equal(A._state.mode, null, 'taking the offer ends the mode');
  assert.equal(A._state.draft.target.type, 'element');
  assert.equal(A._state.draft.target.selector, '#p1');
  A.disable();
});

test('the card recognizes a selection and offers it, and the offer outlives the tap', async () => {
  // The only way to note selected text was a chip floating beside it, which on
  // a phone is where the platform puts its own callout: covered, or gone with
  // the selection the next tap collapsed. The card says what it has instead.
  const rect = { width: 40, height: 12, left: 10, right: 50, top: 20, bottom: 32 };
  const prev = window.Range.prototype.getBoundingClientRect;
  window.Range.prototype.getBoundingClientRect = () => rect;   // jsdom has no layout
  try {
    A.enable({ doc, subject: { title: 'x', url: '' } });
    A.clear();
    const S = A._state;
    assert.equal(S.selBar.style.display, 'none', 'nothing selected, nothing offered');

    const p1 = doc.getElementById('p1').firstChild;
    const r = doc.createRange();
    r.setStart(p1, 4);
    r.setEnd(p1, 19);                       // "quick brown fox"
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(r);
    doc.dispatchEvent(new window.Event('pointerup', { bubbles: true }));
    await new Promise((done) => setTimeout(done, 40));   // the handler settles on a timer

    assert.equal(S.selBar.style.display, 'flex', 'the card shows what it recognized');
    assert.match(S.selQuote.textContent, /quick brown fox/, 'and quotes it back');
    assert.equal(A.staged.type, 'text');

    // AND THE OTHER HALF OF THE STAGE CARRIES THE SAME WAY OUT. The floating
    // chip beside the text is built from the same offer pair the two aims use,
    // so its ✕ drops the passage, the bar and the chip together. Before
    // 2026-08-31 the chip had no ✕ at all: it vanished on its own when the
    // browser dropped the highlight while the bar kept the stage, which is one
    // stage answering a tap two ways.
    const chip = doc.querySelector('[data-annotate-offer]');
    assert.ok(chip, 'the floating chip is an offer pair');
    assert.deepEqual([...chip.querySelectorAll('button')].map(b => b.textContent),
      ['+ note', '✕'], 'take it, or let it go');

    // A SECOND POINTERUP OVER THE SAME LIVE SELECTION LEAVES THE CHIP ALONE.
    // It used to tear it down and build an identical one, which is what made
    // the tap meant to dismiss the chip rebuild it instead: iOS collapses a
    // selection as the tap's default action, after this handler has already
    // run, so the handler sees the passage still selected and re-offers it.
    doc.dispatchEvent(new window.Event('pointerup', { bubbles: true }));
    await new Promise((done) => setTimeout(done, 40));
    assert.equal(doc.querySelector('[data-annotate-offer]'), chip,
      'the same passage must keep the same chip, not get a twin');

    // The tap that reaches the card is the tap most likely to have collapsed
    // the selection, so the stage has to survive it.
    sel.removeAllRanges();
    doc.dispatchEvent(new window.Event('pointerup', { bubbles: true }));
    await new Promise((done) => setTimeout(done, 40));
    assert.equal(S.selBar.style.display, 'flex', 'a collapsed selection leaves the offer standing');

    // BUT THE CHIP GOES WITH THE SELECTION, and it does not need a pointerup to
    // notice. A chip pointing at text that is no longer selected still refuses
    // pointerdown, which is how it came to swallow the next tap.
    assert.equal(doc.querySelector('[data-annotate-offer]'), null,
      'the chip belongs to the selection, not to the stage');

    const again = doc.getElementById('p1').firstChild;
    const r2 = doc.createRange();
    r2.setStart(again, 4); r2.setEnd(again, 19);
    sel.removeAllRanges(); sel.addRange(r2);
    doc.dispatchEvent(new window.Event('pointerup', { bubbles: true }));
    await new Promise((done) => setTimeout(done, 40));
    const fresh = doc.querySelector('[data-annotate-offer]');
    assert.ok(fresh, 'a fresh selection offers again');

    // ACROSS A BLOCK BOUNDARY, which is where the first version of this guard
    // failed: it compared the staged quote against `String(sel)`, and in a
    // BROWSER those are not the same string, since a selection's text carries
    // block breaks and `exact` is cut from the annotator's text index, which
    // does not. So the guard agreed inside one paragraph and disagreed the
    // moment a selection crossed one.
    //
    // AND THIS ASSERTION CANNOT SEE THAT. jsdom's Selection.toString
    // concatenates text nodes with no block breaks at all ("First para
    // here.HeadSecond"), so both strings agree here and the broken guard passes
    // this test: checked by running it against the old comparison, which failed
    // nothing. The behavioral gate is the browser scenario
    // (node/render/scenarios/annotate-drop-stage.mjs); what holds it HERE is
    // the structural check below, that the comparison never goes through
    // `String(sel)` again. Kept anyway, since it holds the same-passage rule
    // for the single-block case that jsdom can answer for.
    const wide = doc.createRange();
    wide.setStart(doc.getElementById('p1').firstChild, 4);
    wide.setEnd(doc.getElementById('p2').firstChild, 20);
    sel.removeAllRanges(); sel.addRange(wide);
    doc.dispatchEvent(new window.Event('pointerup', { bubbles: true }));
    await new Promise((done) => setTimeout(done, 40));
    const spanning = doc.querySelector('[data-annotate-offer]');
    assert.ok(spanning, 'a selection across blocks is offered');
    assert.notEqual(spanning, fresh, 'and it is a different passage, so a new chip');
    doc.dispatchEvent(new window.Event('pointerup', { bubbles: true }));
    await new Promise((done) => setTimeout(done, 40));
    assert.equal(doc.querySelector('[data-annotate-offer]'), spanning,
      'a repeat pointerup over the same multi-block selection keeps its chip');

    sel.removeAllRanges(); sel.addRange(r2);
    doc.dispatchEvent(new window.Event('pointerup', { bubbles: true }));
    await new Promise((done) => setTimeout(done, 40));
    sel.removeAllRanges();
    doc.dispatchEvent(new window.Event('selectionchange', { bubbles: true }));
    assert.equal(doc.querySelector('[data-annotate-offer]'), null,
      'selectionchange alone clears it, with no pointer event behind it');

    const go = [...S.selBar.querySelectorAll('button')].find(b => b.textContent === '+ note');
    go.dispatchEvent(new window.Event('click', { bubbles: true }));
    assert.equal(S.draft.target.type, 'text');
    assert.equal(S.draft.target.quote.exact, 'quick brown fox');
    assert.equal(S.selBar.style.display, 'none', 'and the offer is spent, not repeated');
    assert.equal(A.staged, null);
    A.disable();
  } finally {
    window.Range.prototype.getBoundingClientRect = prev;
  }
});

test('selecting the whole document is not offered, and takes the last chip away', async () => {
  const prev = window.Range.prototype.getBoundingClientRect;
  window.Range.prototype.getBoundingClientRect = () => ({ width: 40, height: 12, left: 10, right: 50, top: 20, bottom: 32 });
  const chip = async (range) => {
    const sel = window.getSelection();
    sel.removeAllRanges(); sel.addRange(range);
    doc.dispatchEvent(new window.Event('pointerup', { bubbles: true }));
    await new Promise((done) => setTimeout(done, 40));
    return doc.querySelector('[data-annotate-offer]');
  };
  try {
    A.enable({ doc, subject: { title: 'x', url: '' } });
    A.clear();
    const words = doc.createRange(), all = doc.createRange();
    words.selectNodeContents(doc.getElementById('p1'));
    all.selectNode(doc.documentElement);
    assert.ok(await chip(words), 'a passage is offered');
    assert.equal(await chip(all), null, 'the chip for the earlier passage is gone');
  } finally {
    window.getSelection().removeAllRanges();
    A.disable();
    window.Range.prototype.getBoundingClientRect = prev;
  }
});

test('the set has a second reading: on the page, where a screenshot can hold it', () => {
  // A list in a 360px card and the passages it describes cannot both be in one
  // frame, which is the whole reason for the second reading.
  A.enable({ doc, subject: { title: 'x', url: '' } });
  A.clear();
  A.add({ type: 'element', selector: '#p1', excerpt: 'the quick brown fox' }, 'about the paragraph');
  A.add({ type: 'page' }, 'about the page');
  const S = A._state;
  const painted = () => S.boxes.map(b => b.textContent).join('|');

  assert.equal(A.inPlace, false);
  assert.equal(S.boxes.length, 1, 'the element outline, and nothing that carries words');
  assert.equal(painted(), '');

  A.showInPlace(true);
  assert.equal(A.inPlace, true);
  assert.equal(S.listEl.style.display, 'none', 'the list folds away for the picture');
  assert.match(painted(), /about the paragraph/, 'each note is drawn where it is pinned');
  assert.match(painted(), /about the page/, 'and one pinned to nothing gets the corner');

  // The header is the way back, which is why the card is not what folds away.
  S.placeBtn.dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.equal(A.inPlace, false);
  assert.equal(S.listEl.style.display, 'flex');
  assert.equal(painted(), '', 'and the page is clean again');
  A.clear();
  A.disable();
});

test('the card grows upward whatever it is anchored by', () => {
  // The card is anchored bottom-left, so a taller panel grows up and the header
  // stays under the thumb. A header drag re-anchors it to the TOP, though, and
  // a taller panel then grows down and off the screen: the sizer re-pins the
  // bottom edge so the direction is the same either way. That used to be the
  // expander's job; with one card state it belongs to whatever resizes the
  // window, which is a rotation or a keyboard rather than a tap.
  A.enable({ doc, subject: { title: 'x', url: '' } });
  A.clear();
  const S = A._state;

  // What a drag leaves behind: bottom released, top pinned.
  S.ui.style.bottom = 'auto';
  S.ui.style.top = '40px';

  A.add({ type: 'page' }, 'about the page');
  assert.equal(S.ui.style.top, 'auto', 'the top anchor is released');
  assert.match(S.ui.style.bottom, /px$/, 'and the bottom edge is pinned, so the growth goes up');
  assert.match(S.panel.style.maxHeight, /px$/, 'the ceiling is computed from the room above that edge');
  assert.equal(S.readBar.style.display, 'flex', 'the readings are there from the start');
  assert.equal(S.setActs.style.display, 'flex', 'and the actions on the set');
  assert.equal(S.listEl.style.display, 'flex', 'opening on the list');

  // In place is the one reading that is not windowed, and the only thing left
  // that falls back to the declared cap.
  A.showInPlace(true);
  assert.equal(S.panel.style.maxHeight, 'min(408px,60vh)');
  assert.equal(S.readBar.style.display, 'none');
  A.showInPlace(false);
  A.clear();
  A.disable();
});

test('three readings of one set, and a serialization is shown rather than described', () => {
  // A button labelled by its format that copies without saying so is the thing
  // this replaced: what will land on the clipboard is on screen first.
  A.enable({ doc, subject: { title: 'Sample doc', url: 'https://e.test/p' } });
  A.clear();
  A.add({ type: 'element', selector: '#p1', excerpt: 'the quick brown fox' }, 'about the paragraph');
  A.add({ type: 'page' }, 'about the page');
  const S = A._state;

  S.readChips.md.dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.equal(A.reading, 'md');
  assert.equal(S.listEl.style.display, 'none', 'the list gives up the strip of card it shares');
  assert.equal(S.serial.style.display, 'flex');
  assert.equal(S.serialPre.textContent, A.toMarkdown(), 'exactly what Copy hands over, not a paraphrase');
  assert.equal(S.readChips.md.style.backgroundColor, 'rgb(250, 204, 21)', 'lit, the way a live mode chip is');
  assert.equal(S.readChips.md._icon.className, 'ph ph-markdown-logo', 'and the cell is a glyph, not the word');

  S.readChips.json.dispatchEvent(new window.Event('click', { bubbles: true }));
  // Everything but `at`, which is stamped at the moment of serializing and so
  // differs by a millisecond between the pane's copy and this one.
  const shape = (o) => { const { at, ...rest } = o; return rest; };
  assert.deepEqual(shape(JSON.parse(S.serialPre.textContent)), shape(A.toJSON()));

  // The set stays live under the reading: a note filed while the JSON is up
  // repaints the JSON rather than leaving a stale copy on screen.
  A.add({ type: 'page' }, 'a third');
  assert.match(S.serialPre.textContent, /a third/);

  S.readChips.notes.dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.equal(S.listEl.style.display, 'flex');
  assert.equal(S.serial.style.display, 'none');
  A.clear();
  A.disable();
});

test('a serialization is of the whole set, whatever row is selected', () => {
  // The pane used to narrow to one selected note behind a scope chip, and the
  // markdown, the JSON and Copy all followed it. Selecting a row is how a
  // reader scrolls to a note or edits it, so the narrowing arrived unasked for,
  // and a set is what the two serializations are for. Copying ONE note's words
  // is still offered, from that note's own row.
  A.enable({ doc, subject: { title: 'Sample doc', url: 'https://e.test/p' } });
  A.clear();
  A.add({ type: 'page' }, 'first');
  const two = A.add({ type: 'element', selector: '#p1', excerpt: 'the quick brown fox' }, 'second');
  A.add({ type: 'page' }, 'third');
  const S = A._state;
  A.setReading('md');

  assert.equal(S.serialPre.textContent, A.toMarkdown());
  A.select(two.id, { scroll: false });
  assert.equal(S.serialPre.textContent, A.toMarkdown(), 'a selected row does not narrow the pane');
  assert.match(S.serialPre.textContent, /3 notes/, 'and it still says how many it is of');
  for (const word of ['first', 'second', 'third']) assert.match(S.serialPre.textContent, new RegExp(word));

  A.setReading('json');
  const all = JSON.parse(S.serialPre.textContent);
  assert.equal(all.schema, 'annotate/1');
  assert.equal(all.notes.length, 3, 'the JSON is the set too, selection or none');

  // Nothing on the row offers to narrow it, and nothing in the API does.
  assert.equal(S.scopeBtn, undefined, 'the scope chip is gone, not merely hidden');
  for (const gone of ['setScope', 'noteMarkdown', 'noteJSON']) {
    assert.equal(A[gone], undefined, gone + ' went with it');
  }
  A.clear();
  A.disable();
});

test('a note row\'s copy key reports too, and on itself', async () => {
  // The report was written for the header's key and hardwired to it, which left
  // the key on each row silent: the row calls copyNote, copyNote reported
  // through setStatus, and setStatus became a no-op when the status line went.
  // A copy is the one action here whose success is invisible until the paste.
  A.enable({ doc, subject: { title: 'x', url: '' } });
  A.clear();
  A.add({ type: 'page' }, 'the words on this note');
  A.add({ type: 'page' }, '');
  const S = A._state;

  let copied = null;
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true, value: { clipboard: { writeText: async (t) => { copied = t; } } },
  });

  // Index 2: edit, expand, copy, remove.
  const keyOf = (row) => [...row.querySelectorAll('button')][2];
  const first = keyOf(S.listEl.children[0]);
  assert.equal(first._icon.className, 'ph ph-copy');
  first.dispatchEvent(new window.Event('click', { bubbles: true }));
  await new Promise(r => setTimeout(r, 0));
  assert.equal(copied, 'the words on this note', 'the row copies its own words');
  assert.equal(first._icon.className, 'ph ph-check', 'and says so on the key that was tapped');

  // Its own grey, not the header key's: the idle colour is captured per button.
  assert.equal(first._idleColor, 'rgb(161, 161, 170)');

  // An empty note is a failure to report, not a silence: nothing reaches the
  // clipboard, and unmarked the reader pastes whatever they copied last.
  const second = keyOf(S.listEl.children[1]);
  second.dispatchEvent(new window.Event('click', { bubbles: true }));
  await new Promise(r => setTimeout(r, 0));
  assert.equal(second._icon.className, 'ph ph-warning');
  assert.equal(copied, 'the words on this note', 'and nothing was written');

  // Two keys mid-flash at once, which one shared timer could not have done.
  assert.equal(first._icon.className, 'ph ph-check', 'the first is still reporting');
  A.clear();
  A.disable();
});

test('the copy key reports on itself, since the card has no status line', async () => {
  // The card's status line was removed deliberately (a confirmation with no
  // expiry, still claiming a note was added ten notes later), which left the
  // one action whose success a reader cannot otherwise see saying nothing at
  // all: a copy that failed and a copy that took looked identical until the
  // paste. So the key wears the answer and puts it back, the same swap
  // kits/chat-render.js and kits/session-export.js make.
  A.enable({ doc, subject: { title: 'x', url: '' } });
  A.clear();
  A.add({ type: 'page' }, 'one');
  const S = A._state;
  A.setReading('md');

  let copied = null;
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true, value: { clipboard: { writeText: async (t) => { copied = t; } } },
  });

  assert.equal(S.serialCopy._icon.className, 'ph ph-copy', 'at rest it offers the errand');
  S.serialCopy.dispatchEvent(new window.Event('click', { bubbles: true }));
  await new Promise(r => setTimeout(r, 0));
  assert.equal(copied, A.toMarkdown(), 'and it hands over the whole set');
  assert.equal(S.serialCopy._icon.className, 'ph ph-check', 'then says so');
  assert.equal(S.serialCopy.style.color, 'rgb(21, 128, 61)');

  // A failure is not a confirmation, and must not read as one.
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { clipboard: { writeText: async () => { throw new Error('denied'); } } },
  });
  S.serialCopy.dispatchEvent(new window.Event('click', { bubbles: true }));
  await new Promise(r => setTimeout(r, 0));
  assert.equal(S.serialCopy._icon.className, 'ph ph-warning', 'the other answer, not silence');

  // And no border to carry, which is now true of the whole row rather than of
  // this key alone. See the header-uniformity test below.
  assert.equal(S.serialCopy.style.border, '0px');
  assert.equal(S.serialCopy.style.backgroundColor, 'transparent');
  A.clear();
  A.disable();
});

// ── One key shape for the whole header row ──────────────────────────────────
//
// The row carried two vocabularies until 2026-09-06: the readings strip and the
// copy key were bare glyphs on transparent ground, while the title, the eye and
// the aim button were outlined pills with a white fill. Nothing distinguished
// the groups except when each was built, and an outline at rest was drawing a
// box to say what the spacing already said. Reported as the outlines not being
// typical of what this estate does.
//
// The gate is on the SHAPE, not on a count, so a sixth key added later has to
// join the shape rather than bring a sixth reading of it.
test('every key in the header row wears one shape, and states on with a fill', () => {
  A.enable({ doc, subject: { title: 'x', url: '' } });
  A.clear();
  A.add({ type: 'page' }, 'one');
  const S = A._state;
  A.setReading('md');

  const keys = [S.placeBtn, ...Object.values(S.readChips), S.serialCopy, S.aimBtn];
  for (const b of keys) {
    const css = b.getAttribute('style');
    assert.match(css, /min-height:\s*30px/, 'one height: ' + (b.dataset.titleTip || b.textContent));
    assert.equal(b.style.border, '0px', 'no outline at rest: ' + (b.dataset.titleTip || b.textContent));
    assert.equal(b.style.borderRadius, '7px', 'one corner: ' + (b.dataset.titleTip || b.textContent));
  }

  // ON IS A FILL AND AN INK, and nothing else, wherever it appears.
  const lit = (b) => b.style.backgroundColor === 'rgb(250, 204, 21)'
                  && b.style.color === 'rgb(24, 24, 27)';
  const dark = (b) => b.style.backgroundColor === 'transparent';
  assert.ok(lit(S.readChips.md), 'the reading that is showing is lit');
  assert.ok(dark(S.readChips.json), 'not the ones that are not');
  assert.ok(dark(S.placeBtn), 'nor the eye, which is at rest');
  assert.ok(dark(S.aimBtn), 'nor the aim button on the default aim');

  A.startRegion();
  assert.ok(lit(S.aimBtn), 'and it lights on an armed aim, by the same pair');
  A.clear();
  A.disable();
});

test('the set band goes when the notes go, and when the page takes them', () => {
  // Copy, Save and Clear over an empty set are three offers that cannot be
  // taken up. And the in-place reading exists to leave one 30px strip for a
  // screenshot, which the windowed card would be the loudest thing to break.
  A.enable({ doc, subject: { title: 'x', url: '' } });
  A.clear();
  A.add({ type: 'page' }, 'one');
  const S = A._state;
  assert.equal(S.setActs.style.display, 'flex');

  A.showInPlace(true);
  assert.equal(S.readBar.style.display, 'none', 'the readings fold away with the list');
  assert.equal(S.setActs.style.display, 'none');

  A.showInPlace(false);
  assert.equal(S.readBar.style.display, 'flex', 'the card comes back the way it was left');
  assert.equal(S.setActs.style.display, 'flex');

  A.clear();
  assert.equal(S.setActs.style.display, 'none', 'an empty set has no actions to offer');
  assert.equal(S.readBar.style.display, 'flex', 'but the readings stay, which is how they are ever found');
  A.disable();
});

test('an empty set says where notes come from, rather than showing an empty one', () => {
  // Arriving with nothing filed is the state that has to teach the gesture, so
  // it cannot be a blank pane: an empty markdown document under a lit Markdown
  // chip reads as something broken. The readings strip stays, since seeing what
  // is on offer is most of what an empty card is for; the list, the
  // serialization and the actions all wait for a note.
  A.enable({ doc, subject: { title: 'x', url: '' } });
  A.clear();
  const S = A._state;

  assert.equal(S.empty.style.display, 'flex');
  assert.match(S.empty.textContent, /Select text on the page/, 'and it names the gesture with no chip of its own');
  assert.equal(S.readBar.style.display, 'flex', 'the three readings are still on offer');
  assert.equal(S.listEl.style.display, 'none');
  assert.equal(S.serial.style.display, 'none');
  assert.equal(S.setActs.style.display, 'none');

  // Picking a reading over nothing does not conjure an empty document.
  A.setReading('md');
  assert.equal(S.empty.style.display, 'flex');
  assert.equal(S.serial.style.display, 'none');

  // The first note spends the line and the pane takes over, still on Markdown.
  A.add({ type: 'page' }, 'the first one');
  assert.equal(S.empty.style.display, 'none');
  assert.equal(S.serial.style.display, 'flex');
  assert.match(S.serialPre.textContent, /the first one/);
  A.clear();
  assert.equal(S.empty.style.display, 'flex', 'and removing the last note brings it back');
  A.disable();
});

test('the three readings are one window, and what does not fit scrolls inside it', () => {
  // Sized to content, the card jumped on every tap of the strip: three short
  // notes made a short card and their markdown a tall one, so the reader's own
  // tap moved the thing they were reading. One height, and the body takes the
  // leftover rather than the card taking the content.
  A.enable({ doc, subject: { title: 'x', url: '' } });
  A.clear();
  A.add({ type: 'page' }, 'one');
  A.add({ type: 'page' }, 'two');
  const S = A._state;

  const h = S.panel.style.height;
  assert.match(h, /px$/, 'an open set is a window of a fixed size');
  assert.equal(S.panel.style.maxHeight, h, 'and the composer opens inside it rather than growing it');
  assert.equal(S.listEl.style.flexGrow, '1', 'the list takes the leftover height');
  assert.equal(S.listEl.style.flexBasis, '0px', 'from zero, so a short list does not set the window');
  assert.equal(S.listEl.style.minHeight, '0px', 'and may shrink below its content, which is what lets it scroll');
  assert.match(S.listEl.getAttribute('style'), /overflow-y:\s*auto/);

  A.setReading('md');
  assert.equal(S.panel.style.height, h, 'markdown is the same window');
  A.setReading('json');
  assert.equal(S.panel.style.height, h, 'so is the JSON');
  assert.match(S.serialPre.getAttribute('style'), /overflow:\s*auto/, 'the pane scrolls rather than the card growing');

  // In place is the one reading left that is not windowed: it exists to leave a
  // single strip of card behind, so it falls back to the declared cap.
  A.showInPlace(true);
  assert.equal(S.panel.style.height, '');
  assert.equal(S.panel.style.maxHeight, 'min(408px,60vh)');
  assert.equal(S.listEl.style.flexGrow, '');
  A.showInPlace(false);

  // AN EMPTY SET TAKES THE WINDOW TOO, which is a reversal. It used to stay
  // small, on the reading that one italic line does not need a window: true of
  // the line, false of the reader, who then watched the card jump to a new size
  // the moment they filed anything. One gesture, one size.
  const full = S.panel.style.height;
  A.clear();
  assert.equal(S.panel.style.height, full, 'nothing filed, and the card is the same window');
  assert.equal(S.empty.style.display, 'flex');
  A.disable();
});

test('copy rides the header beside the readings, so it needs no word at all', () => {
  // "Copy markdown" and "Copy JSON" sat in the footer naming a format the strip
  // a row above had already named, and the reader had to check which of the two
  // they were about to press. Beside the chips, the chips are the qualifier,
  // which left the word doing nothing the glyph was not already doing.
  A.enable({ doc, subject: { title: 'x', url: '' } });
  A.clear();
  A.add({ type: 'page' }, 'one');
  const S = A._state;
  A.setReading('md');

  assert.equal(S.serialCopy.textContent.trim(), '', 'the glyph alone: the chips beside it are the qualifier');
  assert.match(S.serialCopy.dataset.titleTip, /markdown/, 'the title still says which, for a pointer that hovers');
  assert.equal(S.serialCopy.parentElement, S.aimBtn.parentElement,
    'the header holds it: one row of controls, none under the composer');
  assert.ok(!S.readBar.contains(S.serialCopy),
    'and NOT inside the centred group, whose three keys would slide as this came and went');
  assert.equal(S.serialCopy.style.display, 'flex');

  A.setReading('json');
  assert.match(S.serialCopy.dataset.titleTip, /JSON/, 'and it follows the chip it sits beside');

  // Both leave the row where they mean nothing. A Copy beside the Notes chip
  // has no bytes on screen to take.
  A.setReading('notes');
  assert.equal(S.serialCopy.style.display, 'none',
    'it leaves the row rather than holding a place, so the keys stay centred on what a reader sees');

  // The footer keeps only what is neither a reading nor a format.
  const acts = [...S.setActs.querySelectorAll('button')].map(b => b.textContent);
  assert.deepEqual(acts, ['Save jot', 'Save notes', 'Clear']);
  assert.ok(!acts.some(t => /markdown|JSON/i.test(t)), 'no format is named twice over');
  A.clear();
  A.disable();
});

test('a note being edited is not also a row underneath it', () => {
  // The pencil put one note on screen twice: in the composer with a caret in
  // it, and as a static row below still showing the text being replaced.
  // Which of the two WAS the note was left to the reader, and the row was the
  // one that looked settled.
  A.enable({ doc, subject: { title: 'x', url: '' } });
  A.clear();
  const one = A.add({ type: 'page' }, 'first');
  const two = A.add({ type: 'page' }, 'second');
  const S = A._state;
  const rows = () => [...S.listEl.children].length;

  assert.equal(rows(), 2);
  A.editNote(two.id);
  assert.equal(S.draft.editId, two.id);
  assert.equal(rows(), 1, 'the edited note leaves the list while it is in the composer');
  assert.equal(S.countEl.textContent, '2', 'but the count does not move: nothing was deleted');

  // Saving brings it back, carrying the new words.
  S.compSave.dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.equal(rows(), 2);
  assert.equal(A.items.find(i => i.id === two.id).note, 'second', 'unchanged text survives the round trip');

  // And so does leaving the edit any other way: every exit runs through
  // cancelDraft, which is why the row is put back there rather than at each
  // call site.
  A.editNote(one.id);
  assert.equal(rows(), 1);
  A.notePage({ listen: false });
  assert.equal(rows(), 2, 'aiming a fresh draft ends the edit, and the row returns with it');

  A.clear();
  A.disable();
});

// The comparison the case above cannot reach. Both sides have to come from
// targetForRange, so the strings are cut the same way; comparing a staged quote
// against the live selection's own text is the bug, not a style choice.
test('the staged-passage guard never compares against the raw selection string', () => {
  const src = readFileSync(path.join(repoRoot, 'lib/kits/annotate.js'), 'utf8');
  // The CODE, not the paragraph above it: that paragraph names the wrong
  // comparison in order to warn about it, and matching prose would fail on the
  // warning rather than on the bug.
  const guard = src.match(/\n {6}const was = S\.sel[\s\S]*?hideSelBtn\(\);/);
  assert.ok(guard, 'the idempotence guard is gone from onSelectionEnd');
  assert.doesNotMatch(guard[0], /String\(sel\)|sel\.toString\(\)/,
    'a selection\'s own text carries block breaks that quote.exact does not');
  assert.match(guard[0], /target\.quote\.exact/,
    'compare through targetForRange on both sides');
});

// ── Out of the card: the handoff to pages/dictate.html ─────────────────────
// The card is where a note is spoken and the dictation page is where it is
// read back and aimed. What crosses is assembled TEXT, not a note, because the
// far end is a text buffer and teaching it this kit's target model would be a
// second implementation of something owned here. So the assembly is what is
// worth pinning: the address has to LEAD, since a prompt aimed at a coding
// session is read from the top and where-to-look is the half nobody would type.

test('the handoff leads with where, then the words', () => {
  A.enable({ doc, subject: { title: 'x', url: '' } });
  const S = A._state;
  S.dict = { text: 'this heading is doing two jobs', stop() {} };
  S.editing = false;
  // A FILED NOTE, not a live aim. The transient aim state this used to set
  // belonged to the DOM reading, which is gone; what the card is about is now
  // read off the notes it holds.
  A.add({ type: 'element', selector: '#li1', label: 'Doc title \u203a Section two' }, 'promote to heading');

  const out = A.handoffText();
  const lines = out.split('\n');
  assert.match(lines[0], /^On https?:\/\//, 'the page comes first');
  assert.match(out, /#li1|li:nth|li\b/, 'the aim resolves to something addressable');
  assert.ok(out.trimEnd().endsWith('this heading is doing two jobs'),
    'the words are last, so a reader edits the top and speaks at the bottom');
  A.disable();
});

test('with nothing aimed the handoff is still the words plus the page', () => {
  A.enable({ doc, subject: { title: 'x', url: '' } });
  const S = A._state;
  S.dict = { text: 'just a thought', stop() {} };
  S.editing = false;
  // NOTHING FILED, which is what "nothing aimed" means now: the aim is read off
  // the note set, so emptying it is how a card with no subject is built.
  S.items = []; S.selId = null; S.draft = null;

  const out = A.handoffText();
  assert.match(out, /just a thought/);
  assert.equal(out.includes('undefined'), false, 'an unresolved aim costs the line, not the handoff');
  A.disable();
});

test('an empty draft assembles to nothing worth carrying, and the button refuses it', async () => {
  A.enable({ doc, subject: { title: 'x', url: '' } });
  const S = A._state;
  S.dict = { text: '   ', stop() {} };
  S.editing = false;
  S.items = []; S.selId = null; S.draft = null;
  // The header still renders, so goDictate checks the words themselves and
  // refuses on the button rather than carrying an address alone.
  assert.equal(A.handoffText().replace(/^On .*$/m, '').trim(), '');
  const kept = window.dictateHandoff, puts = [];
  window.dictateHandoff = { put: (text) => { puts.push(text); return false; } };
  try {
    const btn = doc.createElement('button');
    await A.goDictate(btn);
    await A.goDictate(btn, { note: '  ' });
    assert.deepEqual(puts, [], 'no words, nothing handed over');
    S.dict = { text: 'a thought', stop() {} };
    await A.goDictate(btn);
    assert.equal(puts.length, 1, 'words are');
  } finally { window.dictateHandoff = kept; }
  A.disable();
});

// ── Docked in a host ────────────────────────────────────────────────────────
// The launcher (alpineComponents/fab.js) hosts the card at the foot of its
// drawer, which lives in the top document while the page being annotated may
// be a framed one in a toss. So the kit keeps two documents apart: the one it
// annotates (anchors, highlights, selection) and the one its card is built in.
// A frame here stands in for the page, and an element in the top document for
// the drawer's dock.
const docked = () => {
  const frame = doc.createElement('iframe');
  doc.body.appendChild(frame);
  const fd = frame.contentDocument;
  fd.body.innerHTML = '<article><p id="fp">Words in the framed page to note.</p></article>';
  const dock = doc.createElement('div');
  dock.setAttribute('data-test-dock', '');
  doc.body.appendChild(dock);
  const done = () => { A.disable(); frame.remove(); dock.remove(); };
  return { fd, dock, done };
};
const rangeIn = (fd, a, b) => {
  const t = fd.getElementById('fp').firstChild;
  const r = fd.createRange();
  r.setStart(t, a); r.setEnd(t, b);
  return r;
};

test('docked in a host, the card is built in the host\'s document and flows in it', () => {
  const { fd, dock, done } = docked();
  try {
    A.enable({ doc: fd, host: dock, subject: { title: 'x', url: '' } });
    const S = A._state;
    assert.equal(S.doc, fd, 'the framed page is what is annotated');
    assert.ok(dock.contains(S.ui), 'the card is in the dock');
    assert.equal(S.ui.ownerDocument, doc, 'built by the host\'s document, not the page\'s');
    assert.equal(S.ui.style.position, 'relative', 'in flow, not fixed over the page');
    // The page keeps the kit's stylesheet and icons, which its highlights and
    // capture covers draw with; nothing else of the card lands there.
    assert.deepEqual([...fd.querySelectorAll('[data-annotate-ui]')].filter(e => !/^(LINK|STYLE)$/.test(e.tagName)), [],
      'nothing of the card lands in the page');
    // A docked card is not dragged: the drawer places it.
    assert.notEqual(S.panel.querySelector('div').style.cursor, 'move');
    A.disable();
    assert.equal(dock.children.length, 0, 'and it leaves the dock when the annotator goes off');
  } finally { done(); }
});

test('docked, a selection stages on the card and draws no chip at the words', async () => {
  const { fd, dock, done } = docked();
  const fw = fd.defaultView;
  const rect = { width: 40, height: 12, left: 10, right: 50, top: 20, bottom: 32 };
  fw.Range.prototype.getBoundingClientRect = () => rect;     // jsdom has no layout
  try {
    A.enable({ doc: fd, host: dock, subject: { title: 'x', url: '' } });
    A.clear();
    const S = A._state;
    const sel = fw.getSelection();
    sel.removeAllRanges(); sel.addRange(rangeIn(fd, 0, 5));
    fd.dispatchEvent(new fw.Event('pointerup', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 40));            // the handler settles on a timer
    assert.equal(S.selBar.style.display, 'flex', 'the card\'s bar offers the passage');
    assert.match(S.selQuote.textContent, /Words/);
    // The launcher already lit for this selection, and the drawer it opens
    // holds the bar, so a chip at the words is the retired control again.
    assert.equal(fd.querySelector('[data-annotate-offer]'), null, 'no chip in the page');
    assert.equal(doc.querySelector('[data-annotate-offer]'), null, 'nor in the host');
  } finally { done(); }
});

test('the launcher\'s draft on a docked card is idle, and says so to the launcher', () => {
  const { fd, dock, done } = docked();
  let heard = 0;
  const hear = () => { heard++; };
  window.addEventListener('annotate:draft', hear);
  try {
    A.enable({ doc: fd, host: dock, subject: { title: 'x', url: '' } });
    A.clear();
    const S = A._state;
    assert.equal(A.noteSelection({ range: rangeIn(fd, 0, 5), listen: false }), true);
    assert.equal(S.draft.target.type, 'text');
    assert.equal(S.draft.target.quote.exact, 'Words');
    assert.equal(S.dict.listening, false, 'no microphone the reader did not start');
    assert.equal(S.editing, false, 'and no keyboard either: a phone keeps the passage in view');
    // A draft that opens while the drawer is shut (a pick, a region) has to
    // bring the drawer back, so a docked card announces it.
    assert.ok(heard >= 1, 'annotate:draft announced');

    A.clear();
    assert.equal(A.noteSelection({ range: rangeIn(fd, 9, 12), listen: false, type: true }), true);
    assert.equal(S.editing, true, 'type: true opens the keyboard editor, the desktop\'s way in');
  } finally { window.removeEventListener('annotate:draft', hear); done(); }
});

test('enabling with a different host re-mounts the card there; the same host keeps it', () => {
  const { fd, dock, done } = docked();
  const other = doc.createElement('div');
  doc.body.appendChild(other);
  try {
    A.enable({ doc: fd, host: dock, subject: { title: 'x', url: '' } });
    const first = A._state.ui;
    A.enable({ doc: fd, host: dock, subject: { title: 'x', url: '' } });
    assert.equal(A._state.ui, first, 'the same host is a no-op');
    A.enable({ doc: fd, host: other, subject: { title: 'x', url: '' } });
    assert.ok(other.contains(A._state.ui), 'a new host gets the card');
    assert.equal(dock.children.length, 0, 'and the old one gives it up');
    A.enable({ doc: fd, subject: { title: 'x', url: '' } });
    assert.equal(A._state.ui.parentNode, fd.body, 'unhosted, the card floats in the page as before');
    assert.equal(A._state.ui.style.position, 'fixed');
  } finally { other.remove(); done(); }
});

test('a text draft keeps its passage painted, since opening it clears the selection', () => {
  // Reported from a phone, 2026-10-20: the tap on the lit launcher made the
  // selection vanish. Opening a draft clears the page's selection on purpose
  // (it takes the platform's callout with it), so the draft paints the passage
  // itself, until it is saved or dropped. jsdom has no Highlight API; a stub
  // records what the kit hands it.
  const had = { Highlight: window.Highlight, CSS: window.CSS };
  const sets = new Map();
  window.Highlight = class { constructor(...r) { this.ranges = r; } };
  window.CSS = { highlights: { set: (k, v) => sets.set(k, v), delete: (k) => sets.delete(k) } };
  const painted = (k) => (sets.get(k) ? sets.get(k).ranges.map(String) : []);
  try {
    A.enable({ doc, subject: { title: 'x', url: '' } });
    A.clear();
    const S = A._state;
    const p1 = doc.getElementById('p1').firstChild;
    const r = doc.createRange();
    r.setStart(p1, 4); r.setEnd(p1, 19);                  // "quick brown fox"
    const sel = window.getSelection();
    sel.removeAllRanges(); sel.addRange(r);
    assert.equal(A.noteSelection({ range: r, listen: false }), true);
    assert.equal(sel.rangeCount, 0, 'the selection is cleared, callout and all');
    assert.deepEqual(painted('annotate-notes-draft'), ['quick brown fox'], 'and the draft paints the passage in its place');

    S.dict.text = 'a note on the fox';
    S.compSave.dispatchEvent(new window.Event('click', { bubbles: true }));
    assert.equal(sets.has('annotate-notes-draft'), false, 'saved, the draft mark goes: removed, not emptied');
    assert.deepEqual([...painted('annotate-notes'), ...painted('annotate-notes-active')], ['quick brown fox'],
      'and the note\'s own highlight takes over');

    A.disable();
    assert.equal(sets.has('annotate-notes-draft'), false, 'off, nothing is left painted');
  } finally {
    window.Highlight = had.Highlight; window.CSS = had.CSS;
  }
});
