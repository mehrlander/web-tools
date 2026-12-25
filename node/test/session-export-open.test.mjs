// kits/session-export.js — the outline, and what a row does not do.
//
// This list ran a selection MODE until 2026-09-06: a pick control on every row,
// a "Pick all / Clear" bar above them, and an export bar below carrying seven
// render toggles, a Preview pane, a live size readout, Download and Copy. The
// invariant those tests guarded was that three doors into one boolean (a tap, a
// bulk chip, and `startCard`) reach the same state, which is where a DOM-held
// flag drifts from the set that decides the output.
//
// A per-row copy button replaced all of it and lasted one commit, on the report
// that a control per item for a thing a reader would not do here is the same
// objection one size smaller. There is no copy control now, so the tests that
// were about picking and copying are the two absence gates below: nothing
// operates the list, and nothing on a row writes to a clipboard.
//
// What is left is a reading surface, and the rest of this file is about the row
// and the panel.
//
// jsdom with no Alpine: this is a DOM-rendering kit and its element is the
// whole product, so the assertions read the element rather than an internal.

import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import createDOMPurify from 'dompurify';
import { fakeClock, fakeLayout, makeWindow, runLib, tick, until } from './bootstrap.mjs';

process.env.TZ = 'UTC';   // the panel and the rail say clocks and days

// read-aloud is in the list because the row's reply preview reduces its
// markdown through it, and because session-brief's `ready()` now loads it
// before this view is built. A file that left it out would test the fallback
// and call it the behaviour.
const KITS = ['lib/kits/proof.js', 'lib/kits/swipe-deck.js', 'lib/kits/chat-render.js',
              'lib/kits/closing-state.js',
              'lib/kits/session-render.js', 'lib/kits/session-export.js',
              'lib/kits/read-aloud.js'];

// Two exchanges and a long one, so there is something to preview and something
// to leave out.
const LONG = 'The reply runs on. '.repeat(40);       // ~800 chars
const RECORD = {
  schema: 7, short: 'test1234', day: '2026-09-01',
  started: '2026-09-01T10:00:00Z', ended: '2026-09-01T11:00:00Z',
  repos: [{ name: 'web-tools', branch: 'claude/x' }],
  opening_ask: 'First ask',
  exchanges: 2, prompts_stored: 2,
  prompts: [{ at: '2026-09-01T10:00:00Z',
              text: 'First ask, and a good deal more of it so the line has something '
                  + 'to clamp and the chip has something to report on.' },
            { at: '2026-09-01T10:30:00Z',
              text: 'Second ask, likewise long enough that its own line overflows.' }],
  replies_total: 2, replies_stored: 2,
  replies: [{ at: '2026-09-01T10:05:00Z', text: LONG },
            { at: '2026-09-01T10:35:00Z', text: 'Short reply.' }],
  calls_total: 2,
  calls: [{ at: '2026-09-01T10:02:00Z', name: 'Bash', ok: true, arg: 'ls -la', body: 'a\nb' },
          { at: '2026-09-01T10:32:00Z', name: 'Bash', ok: true, arg: 'pwd', body: '/tmp' }],
};

const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
// A coarse pointer unless a case says otherwise.
const hoverable = (on) => {
  window.matchMedia = (q) => ({ matches: on && /hover:\s*hover/.test(q), media: q,
                                addEventListener() {}, removeEventListener() {} });
};
hoverable(false);
afterEach(() => hoverable(false));
// The clock under the test's hand, once the list's own frames have run, one of
// which asks for another: under a faked clock jsdom could not stop their timer,
// and the file would never end.
const clock = async (t) => {
  for (let i = 0; i < 3; i++) await new Promise(r => window.requestAnimationFrame(r));
  return fakeClock(t, window);
};

// chat-render's ready() loads `marked` from a CDN, which never resolves here, so
// an open card would sit empty forever and the last three tests would be
// asserting a race rather than a rendering. Same stand-in the chat-render tests
// use, and it is enough: what is asserted below is that the markup came from
// that kit at all, not what its markdown parser makes of a paragraph.
const mdHtml = (md) => String(md).split(/\n{2,}/).map(x => `<p>${x}</p>`).join('');
// chat-render runs every marked result through DOMPurify, as the page does.
window.DOMPurify = createDOMPurify(window);
window.marked = globalThis.marked = {
  lexer: (md) => String(md).split(/\n{2,}/).map(raw => ({ type: 'paragraph', raw })),
  parser: (toks) => mdHtml(toks.map(t => t.raw).join('\n\n')),
  parse: mdHtml,
};
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
window.esc = window.esc || (s => String(s ?? '').replace(/[&<>"']/g, c => ESC[c]));

runLib(window, ...KITS);
const SE = window.sessionExport;

// The estate's Claude colour, in the form jsdom normalizes the hex to.
const CLAY = 'rgb(217, 119, 87)';   // #d97757

let lastView = null;
const build = (opts = {}) => {
  const view = SE.index(RECORD, opts);
  window.document.body.replaceChildren(view.el);
  lastView = view;
  return view;
};

// One exchange, two assistant turns, markdown in both: the fixture for the
// row's reply preview. Separate from RECORD so the card and turn counts every
// other test reads stay exactly where they are.
const MD_RECORD = {
  ...RECORD,
  exchanges: 1, prompts_stored: 1,
  prompts: [{ at: '2026-09-01T10:00:00Z', text: 'Only ask' }],
  replies_total: 2, replies_stored: 2,
  replies: [
    { at: '2026-09-01T10:01:00Z', text: 'Let me check where it stands rather than guess.' },
    { at: '2026-09-01T10:20:00Z',
      text: '**Short answer: no.** See [the registry](https://example.com/x) '
          + 'and `docs/registries.csv`.\n\n```bash\nls -la\n```' },
  ],
  calls_total: 0, calls: [],
};

const buildWith = (rec, opts = {}) => {
  const view = SE.index(rec, opts);
  window.document.body.replaceChildren(view.el);
  lastView = view;
  return view;
};

// The row is a two-column grid and every part of it is a DIRECT child, which
// is what puts the two glyphs in one gutter and the two texts on one edge.
const rowOf = (n = 1) => window.document.querySelector(`[data-card="${n}"]`);
const preview = (n = 1) => rowOf(n)?.querySelector('.line-clamp-1');
const mark = (n = 1) => rowOf(n)?.querySelector('.ph-sparkle');
const lead = (n = 1) => rowOf(n)?.querySelector('i.ph');
const askOf = (n = 1) => rowOf(n)?.querySelector(':scope > div');

// ── Making the chips real in jsdom ─────────────────────────────────────────
// The chip is the panel's trigger since 2026-09-08, and it appears only where
// the CSS clamp actually hid something. jsdom lays nothing out, so scrollHeight
// and clientHeight are both 0 and no line ever overflows: left alone, every row
// here would have no trigger at all and every panel test would be asserting an
// absence. So the geometry is stubbed to the shape a real overflow has, the
// pass is driven by hand through the view's own `measure`, and what is under
// test stays the wiring rather than the arithmetic.
//
// `hidden` is what gates the chip, so a stub that only reported overflow would
// still leave the count at zero and the chip hidden. getClientRects answers the
// binary search: a rect whose bottom sits ABOVE the line's own puts every
// offset "still visible", which lands the search at the end and reports the
// characters past it. Two nodes' worth is enough to make the number non-zero.
const OVER = 40;                       // "hidden" line height, in fake pixels
const layOut = (hide = 20, view = lastView) => {
  for (const line of window.document.querySelectorAll('.line-clamp-1,.line-clamp-2')) {
    Object.defineProperty(line, 'scrollHeight', { value: OVER, configurable: true });
    Object.defineProperty(line, 'clientHeight', { value: 10, configurable: true });
    line.getBoundingClientRect = () => ({ bottom: 10, top: 0, left: 0, right: 0, width: 0, height: 10 });
    line.getClientRects = () => [{ bottom: 10 }];
  }
  // Every Range probe lands "visible" until `hide` characters from the end of
  // THE LINE, so the binary search stops there and that is the cut the pass
  // makes. Counted across the line's text nodes rather than within the one the
  // offset landed in: a reply line carries bold runs from richLine, so a
  // per-node reading answered a different question on every probe and the
  // search converged somewhere arbitrary.
  window.Range.prototype.getClientRects = function () {
    const line = this.endContainer.parentElement?.closest('.line-clamp-1,.line-clamp-2');
    if (!line) return [{ bottom: 5 }];
    let before = 0, seen = false;
    const walk = window.document.createTreeWalker(line, 4 /* SHOW_TEXT */);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (n === this.endContainer) { seen = true; break; }
      before += n.length;
    }
    const at = before + this.endOffset;
    const full = line.textContent.length;
    return [{ bottom: seen && at > Math.max(0, full - hide) ? 99 : 5 }];
  };
  view.measure();
};

// The row's controls, read off the element the way a finger would find them.
// Two destinations: a chip opens the panel on its line, and the glyph goes to
// the deck. There is no third.
const decks = () => [...window.document.querySelectorAll('button[aria-label*="in the deck"]')];
// The panel, and the triggers that open it: since 2026-09-08 the panel carries
// ONE comment, so each of the row's two lines is its own trigger, in order.
const peekOf = (n = 1) => boxOf(n)?.querySelector('.shadow-xl');
// Non-hidden only, which is what a finger can find: a chip is wired as a
// trigger when the row is built and revealed only where the clamp hid
// something, so the DOM holds one per line either way.
const trigs = (n = 1) =>
  [...(rowOf(n)?.querySelectorAll('[role="button"]') || [])].filter(t => !t.hidden);
const trig = (n = 1) => trigs(n)[0];          // the ask line's chip
const trigReply = (n = 1) => trigs(n)[1];     // the reply line's chip
const chipsOf = (n = 1) => [...(rowOf(n)?.querySelectorAll('.not-prose') || [])];

test('a row offers the panel and the deck, and nothing else', () => {
  // With a host that takes onOpen, the deck glyph is the row's ONLY button. The
  // panel needs none: the row itself is the trigger, a role="button" div,
  // because Safari sizes a real button from its unclipped content and the row
  // is a two-line clamp.
  build({ onOpen: () => {} });
  const buttons = [...window.document.querySelectorAll('button')];
  assert.equal(decks().length, 2, 'one deck glyph per card');
  assert.equal(buttons.length, decks().length, 'and every button on the list is one');

  // NOTHING PINNED ABOVE OR BELOW THE LIST either. A "Pick all / Clear" bar sat
  // over the rows and an export bar under them, and between them they were the
  // top and bottom of the phone's screen. The list is the whole element.
  const labels = buttons.map(b => b.textContent.trim());
  for (const gone of ['Pick all', 'Clear', 'Options', 'Preview', 'Outline', 'Copy'])
    assert.ok(!labels.includes(gone), gone + ' is not a control here');
});

test('a host that names no destination gets a list with no buttons at all', () => {
  // `onOpen` is the deck's door and the kit draws no glyph without one, which
  // is the documented contract and now the whole of it: with the copy button
  // gone there is no control left that a row draws unconditionally.
  build();
  assert.deepEqual([...window.document.querySelectorAll('button')], []);
  assert.ok(rowOf(1), 'the rows are still there, and still open their panels');
});

test('nothing on the list writes to a clipboard', () => {
  // A copy button per row was the picker's replacement and lasted one commit:
  // reported as a control per item for something a reader would not do from a
  // list they came to read. The kit's pure `markdown()` is untouched; what went
  // is any way to reach it from a row.
  build({ onOpen: () => {} });
  layOut();
  assert.equal(window.document.querySelector('button[aria-label^="Copy card"]'), null);
  assert.equal(window.document.querySelector('.ph-clipboard-text'), null);
  assert.equal(window.document.querySelector('.ph-copy'), null);
  const wrote = [];
  Object.defineProperty(window.navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => { wrote.push(t); }, write: async () => { wrote.push(''); } } });
  const controls = [...trigs(1), ...trigs(2), ...window.document.querySelectorAll('button')];
  assert.equal(controls.length, 5, 'three chips and two deck glyphs');
  for (const c of controls) c.click();
  delete window.navigator.clipboard;
  assert.deepEqual(wrote, [], 'and no control writes one');
});

test('the pure markdown still takes an arbitrary selection, flags and all', () => {
  // It is the half both removals kept, and nothing in the estate calls it, so
  // this is the only thing holding its contract. The role flags decide which
  // turns come along and the render flags decide how much of each: emit() gives
  // a tool turn a heading whatever the render flags say, falling back to
  // "(call only)", so dropping a call is the SELECTION's job and not a flag's.
  const m = SE.model(RECORD);
  const card0 = m.cards[0].map((_, k) => m.cardStart[0] + k);
  const whole = SE.markdown(RECORD, card0);
  assert.match(whole, /First ask/);
  assert.match(whole, /ls -la/, 'a tool call rides along by default');
  assert.doesNotMatch(whole, /Second ask/, 'and the neighbouring exchange is not in this selection');
  assert.match(whole, /captured session record, not a full transcript/,
    'the header says what the excerpt is a fragment of');

  const noTools = card0.filter(i => m.flat[i].role !== 'tool');
  assert.doesNotMatch(SE.markdown(RECORD, noTools), /call only/,
    'a turn left out of the selection is absent, not stubbed');
  assert.match(SE.markdown(RECORD, noTools), /First ask/);

  assert.doesNotMatch(SE.markdown(RECORD, card0, { args: false, bodies: false }), /ls -la/,
    'and the render flags still strip a call kept in the selection');
});

test('the turn count is a readout and does not dress as a control', () => {
  build();
  // It was a bordered pill with a caret, which on this page is a dropdown, so
  // a reader tapped it for a list of turns and got the row's own expand
  // (reported 2026-09-01). The row is the control; nothing inside it may look
  // like a second one.
  const readout = [...rowOf(1).querySelectorAll('span')].find(e => /\d+ turns?$/.test(e.textContent.trim()));
  assert.ok(readout, 'the count is still on the row');
  assert.doesNotMatch(readout.className, /\bborder\b|\bbtn\b|\brounded/, readout.className);
  assert.equal(readout.tagName, 'SPAN', 'and it is not a button');
  // AND THE CARET IS GONE WITH THE EXPANSION. It was the row's open state; with
  // nothing opening it pointed at nothing, which is the same defect one step on.
  assert.equal(readout.querySelector('.ph-caret-down'), null);
  assert.equal(readout.querySelector('.ph-caret-up'), null);
});

// The card body is built after chat-render's ready() resolves, so a panel that
// only just opened is empty for a moment.
const drawn = () => until(() => window.document.querySelector('.shadow-xl > :last-child').textContent.trim(), 'the line to be drawn in the panel');

test('the panel is drawn by the deck\'s renderer, not by a second one here', async () => {
  // The whole point of the 2026-09-01 change: two drawings of one turn, met
  // within two taps of each other. If this file ever grows its own turn markup
  // again, the markdown stops being markdown and that is what fails first.
  // The REPLY line, because the ask is deliberately not markdown: chat-render
  // sends a prompt through rawPre, verbatim in a <pre>, since a prompt is typed
  // text. The reply is the half that has to arrive as prose.
  build();
  layOut();
  trigReply(1).click();
  await drawn();
  const panel = peekOf(1);
  assert.ok(panel, 'the panel is hung on the card that owns the line');
  assert.ok(panel.querySelector('p'), 'prose arrives as rendered markdown, which a plain-text row never produced');
  assert.ok(panel.textContent.includes('The reply runs on'), 'and the reply is in it');
});

test('nothing this file draws survives beside it', async () => {
  build();
  layOut();
  const { card } = window.sessionRender;
  window.sessionRender.card = async (turns, node) => { node.append('drawn by session-render: ' + turns[0].role); };
  try {
    trigReply(1).click();
    await drawn();
    await tick();
  } finally { window.sessionRender.card = card; }
  assert.equal(peekOf(1).lastElementChild.textContent, 'drawn by session-render: assistant', 'the card body is session-render\'s, whole');
});

test('no input of any kind survives in the list', () => {
  // The first design put a checkbox on every card and every turn inside it. The
  // Options row that replaced them kept seven, collapsed behind a button, and
  // went with the export bar on 2026-09-06. There is no form control left here
  // at all: the row's two buttons are the whole surface.
  build();
  assert.deepEqual([...window.document.querySelectorAll('input, select, textarea')], []);
});

test('there is one list, and no route from the deck to a second copy of it', async () => {
  // The loop: list -> deck -> a takeover holding the same list, so going
  // forward twice lands the reader back where they started.
  assert.equal(SE.open, undefined, 'the takeover is not an export any more');
  assert.equal(typeof SE.index, 'function', 'the list is still what every host mounts');
  const own = ['getClientRects', 'getBoundingClientRect', 'scrollIntoView', 'animate', 'setPointerCapture', 'releasePointerCapture', 'scrollTo'].map(k => [k, Object.getOwnPropertyDescriptor(window.Element.prototype, k)]);
  fakeLayout(window);
  const { index } = SE;
  let listed = 0;
  SE.index = (...a) => { listed++; return index(...a); };
  const deck = await window.sessionRender.open(RECORD);
  try {
    const controls = [...window.document.querySelectorAll('[data-deck] button, .swipe-deck button, dialog button, body > div button')];
    assert.ok(controls.length, 'the deck has controls');
    for (const c of controls) if (c.getAttribute('aria-label') !== 'Close') c.click();
    assert.equal(listed, 0, 'and none draws the list');
  } finally {
    deck.close();
    SE.index = index;
    for (const [k, d] of own) d ? Object.defineProperty(window.Element.prototype, k, d) : delete window.Element.prototype[k];
  }
});

test('one control per destination: the chip peeks, the glyph decks', () => {
  // It was the other way round, with the title AND the glyph both entering the
  // deck and a pill doing the expanding: two doors to one place, and the third
  // hidden behind a chip. Two destinations, and each has exactly one.
  const opened = [];
  const v = SE.index(RECORD, { onOpen: (i) => opened.push(i) });
  window.document.body.replaceChildren(v.el);
  layOut(20, v);

  trig(1).click();
  assert.deepEqual(opened, [], 'tapping the chip does not leave for the deck');
  decks()[1].click();
  assert.deepEqual(opened, [1], 'the glyph is the only way out to the deck');
});

test('the row carries the ask clamped, and the panel carries that line whole', async () => {
  build();
  layOut();
  const title = rowOf(1).querySelector('.line-clamp-2');
  assert.ok(title, 'closed, the ask is clamped to two lines');
  // The trap that made the clamp inert for one commit: `block` and
  // `line-clamp-2` both set `display`, `block` won, and every row rendered
  // whole while still carrying the clamp class. jsdom compiles no Tailwind, so
  // the collision is what is assertable rather than the computed height.
  assert.ok(!title.classList.contains('block'),
    'no second display utility beside the clamp, which is what silenced it');
  assert.match(title.textContent, /^First ask/, 'and it is the ask, not a title derived from it');
  // THE CLAMP NEVER COMES OFF NOW. The row stopped expanding on 2026-09-02, so
  // its lines stay one and two lines forever and the whole text is a panel away.
  trig(1).click();
  await drawn();
  assert.ok(rowOf(1).querySelector('.line-clamp-2'), 'the row is unchanged by a peek');
  assert.match(peekOf(1).textContent, /First ask/, 'and the panel has that line whole');
});

test('the panel is the line under the pointer, not the exchange around it', async () => {
  // It carried both halves until 2026-09-08, so hovering either line handed the
  // reader a second copy of the other and a scroll. The exchange has a better
  // home: the deck glyph on the same row reads the whole card.
  build();
  layOut();
  trig(1).click();
  await drawn();
  const onAsk = peekOf(1).textContent;
  assert.match(onAsk, /First ask/, 'the ask line opens on the ask');
  assert.ok(!onAsk.includes('The reply runs on'), 'and not on the reply beneath it');

  trigReply(1).click();
  await drawn();
  const onReply = peekOf(1).textContent;
  assert.ok(onReply.includes('The reply runs on'), 'the reply line opens on the reply');
  assert.ok(!onReply.includes('First ask'), 'and not on the ask above it');
  // Neither half carries the machinery: the tool run is summarised on the row
  // already, and the record's capture note belongs to the deck's first card.
  assert.ok(!onReply.includes('does not hold'), 'no capture note');
  assert.ok(!onReply.includes('ls -la'), 'no tool turns, which the row already counts');
});

test('the panel is labelled with its own turn\'s clock, not the card\'s', () => {
  // The card's clock is its FIRST turn, so it is wrong on the reply by however
  // long the work took. RECORD asks at 10:00 and answers at 10:05.
  build();
  layOut();
  trig(1).click();
  assert.match(peekOf(1).textContent, /10:00:00/, 'the ask says when it was asked');
  trigReply(1).click();
  assert.match(peekOf(1).textContent, /10:05:00/, 'and the reply when it was answered');
});

// ── The reply on the surface ────────────────────────────────────────────────
//
// Reported 2026-09-01, from the phone: every closed row said "You" and showed
// the ask, so the list read as half a conversation and what came back was a tap
// away. The row carries one line of the reply now, and these hold the three
// decisions inside that line.

test('the closed row previews the reply, and it is the LAST one', () => {
  buildWith(MD_RECORD);
  const p = preview();
  assert.ok(p, 'a closed row shows a line of what came back');
  assert.match(p.textContent, /Short answer: no\./);
  // A work exchange opens with the sentence that introduces the work, which
  // says nothing about how it turned out. The last turn is the answer.
  assert.doesNotMatch(p.textContent, /Let me check/, 'not the turn that only announced the work');
});

test('the preview is prose, not markdown', () => {
  buildWith(MD_RECORD);
  const t = preview().textContent;
  assert.doesNotMatch(t, /\*\*/, 'no emphasis markers');
  assert.doesNotMatch(t, /`/, 'no code ticks');
  assert.doesNotMatch(t, /https?:/, 'no URL');
  assert.match(t, /the registry/, 'the link keeps its label');
  assert.match(t, /registries\.csv/, 'and a path code span keeps the name');
  assert.doesNotMatch(t, /ls -la/, 'the fence is not read out on a one-line preview');
});

test('the clamp is on the text, and nothing else on that element sets display', () => {
  buildWith(MD_RECORD);
  // `flex` and `line-clamp-1` both set `display`, and one of them wins: the
  // same collision that silenced the ask's clamp, one line lower. jsdom
  // compiles no Tailwind, so the collision is what is assertable.
  for (const c of ['flex', 'block', 'inline-flex', 'grid', 'hidden'])
    assert.ok(!preview().classList.contains(c), `no ${c} beside the clamp`);
});

test('the answer is marked by the glyph alone, and set apart from the ask', () => {
  buildWith(MD_RECORD);
  // It carried the word `Claude` on a header line of its own for one commit,
  // which on a list is a column of the same fact down every row, in the space
  // the answer was going to use. The deck's dense mode drops the role word for
  // both chat roles and this follows it.
  assert.equal(mark().style.color, CLAY, 'in Claude\'s own clay, as everywhere else in the estate');
  assert.doesNotMatch(rowOf().textContent, /\bClaude\b(?!'s)/, 'the glyph says it, not a word');
  assert.ok(preview().classList.contains('mt-1.5'), 'with air between the fill above and the answer');
});

test('one gutter, one edge: the row is a grid and every part is a direct child', () => {
  buildWith(MD_RECORD);
  const row = rowOf();
  // The reply's mark used to sit INSIDE the text column, so the ask started at
  // the column edge and the answer started a glyph and a gap further in. The
  // Activity popover, which is chatRender's dense mode, puts every glyph in one
  // gutter and every text on one edge; a fixed first track is what makes that
  // exact rather than close. jsdom lays nothing out, so what is assertable is
  // the structure that produces it.
  assert.ok(row.classList.contains('grid'));
  assert.match(row.style.gridTemplateColumns, /^\d+px minmax\(0, ?1fr\)$/, row.style.gridTemplateColumns);
  const kids = [...row.children];
  assert.ok(kids.includes(lead()), 'the ask glyph is a cell, not a nested lead');
  assert.ok(kids.includes(mark()), 'and so is the reply glyph, in the same column');
  assert.ok(kids.includes(askOf()) && kids.includes(preview()), 'both texts in the second');
  assert.ok(!askOf().contains(mark()), 'the reply mark is out of the ask column, which is the whole fix');
  assert.ok(row.querySelector('.col-start-2'), 'and the facts line joins them on that edge');
});

test('the gutter carries the role, and the number is gone from the page', () => {
  buildWith(MD_RECORD);
  const g = lead();
  assert.ok(g.classList.contains('ph-user'), 'an ask is a user turn whatever the card kind says');
  assert.match(g.style.color, /--color-primary/);
  // The index survives where it was doing work rather than on the page: a mono
  // column of digits the eye skipped to reach the sentence.
  assert.doesNotMatch(rowOf().textContent, /^\s*\d/, 'no number opens the row');
  // It survives where it was doing work: `data-card` on the row, and the
  // aria-label of the deck glyph in the rail beside it.
  assert.equal(rowOf().getAttribute('data-card'), '1');
  buildWith(MD_RECORD, { onOpen: () => {} });
  assert.equal(decks()[0].getAttribute('aria-label'), 'Read card 1 in the deck');
});

test('a card with no ask takes its own role glyph, and the heavier line', () => {
  // The capture note is a note and the closing summary is Claude speaking,
  // which is what the gutter has to say where there is no blue block to say it.
  // The weight goes with it: with no prompt, the titler's sentence IS the
  // card's heading, so this is the one place the heavier setting survives.
  buildWith({ ...MD_RECORD, prompts: [], prompts_stored: 0, exchanges: 0 });
  assert.ok(!lead().classList.contains('ph-user'));
  const title = window.document.querySelector('[data-card] > div');
  assert.ok(title.className.includes('font-medium'));
  assert.equal(title.style.background, '', 'and no fill, since nothing was asked');
});

test('the ask takes the blue, and nothing else on the row does', () => {
  buildWith(MD_RECORD);
  const ask = askOf();
  // The same convention chatRender.message uses in dense mode, which is what
  // the deck's slide body and the Activity popover both render through.
  assert.match(ask.style.background, /--color-primary/);
  assert.equal(ask.style.borderRadius, '3px');
  assert.ok(ask.classList.contains('w-fit'), 'so a short ask hugs its words');
  assert.ok(ask.classList.contains('max-w-full'), 'and a long one caps at the column and wraps');

  // ONE ACCENT, AND NOTHING BEHIND IT. The row carried a tint for a while,
  // first at bg-primary/10 and then at a neutral, and both washed the ask
  // sitting on them: the greys in this theme are cool, so there is no step off
  // the page that is not a little blue. Reported twice on 2026-09-01. The
  // question it answered (which rows are in the excerpt) stopped being asked on
  // 2026-09-06, and this is what stops a fill returning to answer another one.
  // Scoped to the ROWS, which is what the claim is about. It swept the whole
  // document until the timeline rail landed above the list on 2026-09-08, and
  // the rail's position marker is a bg-primary by design: a mark that says
  // which card the reader is standing on is exactly the one accent the list
  // itself must not spend.
  // The strip at the card's edge is the one other mark, lit on hover.
  const painted = [...window.document.querySelectorAll('.mb-0\\.5.py-1.pl-3, .mb-0\\.5.py-1.pl-3 *')]
    .filter(el => /(^|[\s:])bg-/.test(el.className) || el.style.background)
    .filter(el => !el.matches('.pointer-events-none'));
  assert.deepEqual(painted, [ask], 'no row carries a fill but the ask');
});

test('no row carries a state of its own, so nothing behind the ask can return', () => {
  // THREE ANSWERS TO ONE QUESTION, and the question is gone. A row marked as
  // "in the excerpt" was a tint behind the head, then a neutral tint, then an
  // inset ring; the first two washed the blue ask sitting on them and were
  // reported for it, and the ring replaced them because it draws an edge and
  // takes no layout, leaving the grid the row's alignment depends on alone.
  //
  // With the selection gone no row has a state to draw. This holds the shape
  // any future one has to take: an edge, never a fill, and never inline on the
  // element the ask is painted on.
  buildWith(STATEFUL);
  const boxes = [...window.document.querySelectorAll('.mb-0\\.5.pl-3')];
  assert.ok(boxes.length >= 3, 'several cards are drawn');
  for (const b of boxes) {
    assert.equal(b.style.boxShadow, '', 'no ring, because nothing is picked');
    assert.equal(b.style.background, '', 'and no fill, which is the answer this replaced twice');
  }
});

test('a second tap on the owning row closes the panel, rather than reopening it', () => {
  // The toggle the trigger promises, and it did not fire. The root's capture
  // pointerdown ran BEFORE the click: it shut the panel and cleared peekAt, so
  // showPeek then saw nothing open and opened it again. Shut and reopened in
  // one gesture reads as nothing happening. Measured 2026-09-07 with hasTouch:
  // tapping row 2 twice left it open on row 2 both times.
  buildWith(STATEFUL);
  layOut();
  const down = (el) => el.dispatchEvent(new window.PointerEvent('pointerdown', { bubbles: true }));

  down(trig(1)); trig(1).click();
  assert.ok(peekOf(1), 'the row opens its panel');
  down(trig(1)); trig(1).click();
  assert.equal(peekOf(1), null, 'and the same row closes it');
});

test('a tap on a DIFFERENT row moves the panel rather than stacking a second', () => {
  // The other half of the same listener, and the half that was already right:
  // excluding the owning trigger must not exclude any other one.
  buildWith(STATEFUL);
  layOut();
  const down = (el) => el.dispatchEvent(new window.PointerEvent('pointerdown', { bubbles: true }));

  down(trig(1)); trig(1).click();
  assert.ok(peekOf(1));
  down(trig(2)); trig(2).click();
  assert.equal(peekOf(1), null, 'the first row gave the panel up');
  assert.ok(peekOf(2), 'and the second row has it');
  assert.equal(window.document.querySelectorAll('.shadow-xl').length, 1, 'one panel, moved');
});

test('a tap INSIDE the panel does not dismiss it on a coarse pointer', async (t) => {
  const time = await clock(t);
  // Reported 2026-09-07 from the phone: "I tap the popover and it disappears."
  // Lifting a finger fires pointerout with a NULL relatedTarget, so
  // `peek.contains(e.relatedTarget)` is false and the leave timer ran: the
  // panel vanished 220ms after being touched. The trigger's own hover handlers
  // were already gated on `(hover: hover)`; the panel's pair was not.
  //

  buildWith(STATEFUL);
  layOut();
  trig(1).click();
  assert.ok(peekOf(1), 'the row opens its panel');

  const panel = peekOf(1);
  panel.dispatchEvent(new window.PointerEvent('pointerout', { bubbles: true }));
  await time.advance(350);      // past LEAVE_MS, which is 220
  assert.ok(peekOf(1), 'and a touch that leaves the panel does not close it');

  // The routes that DO dismiss on a coarse pointer are unaffected, and they are
  // the whole set: the close button, Escape, an outside pointerdown, and a
  // second tap on the row.
  trig(1).click();
  assert.equal(peekOf(1), null, 'a second tap on the row still closes it');
});

test('the panel is bounded, so a long comment stays a panel in the list', () => {
  // The row expanded in place until 2026-09-02 and opened to nine screens of
  // reply, so the row that was tapped scrolled off the top and the list under
  // it was unreachable without dragging past it all. The panel is capped, and
  // it overlays rather than pushing, so the list never moves at all.
  //
  // 26rem, and it went to 14rem for half a day in between. The reason to keep
  // it short was that a panel could open on a hover anywhere along a line, so
  // the height was a cost paid on every pass of the pointer; with a chip as the
  // trigger the panel only opens on purpose, and its job is the rest of a
  // comment.
  buildWith(STATEFUL);
  layOut();
  trig(1).click();
  const panel = peekOf(1);
  assert.ok(panel.className.includes('overflow-y-auto'));
  assert.match(panel.className, /max-h-\[min\(60vh,26rem\)\]/);
  assert.ok(panel.className.includes('absolute'), 'it overlays, so nothing below it moves');
  assert.equal(panel.parentElement, boxOf(1), 'hung on the card it belongs to');
  // BOUNDED SIDEWAYS TOO. It spanned the whole card, so at 1280 the panel ran
  // 1,230px and its 13px prose crossed 150 characters a line, which is not what
  // a popover is. `left` and `right` both stay set, so a narrow screen keeps
  // the full span and the cap does not bite; measured 544px at 1280 and 382 at
  // 430, left-aligned on the card's own edge in both.
  assert.match(panel.className, /max-w-\[34rem\]/);
  assert.match(panel.className, /\bleft-2\b/);
  assert.match(panel.className, /\bright-2\b/);
});

test('every ask is set the same, whatever the exchange did', () => {
  // The title keyed on `kind` until 2026-09-02: quiet for an exchange that ran
  // tools, `font-medium` a notch larger for one that did not. So two of the
  // reader's own prompts sat on one screen in two weights for a reason about
  // neither of them, and the row already prints that reason in words as the
  // tool tally. Reported from the phone as the ask being bold "for some
  // reason", which is what it was.
  buildWith(STATEFUL);
  const titles = [...window.document.querySelectorAll('.mb-0\\.5.py-1.pl-3')]
    .map(b => b.querySelector('[data-card] > div'))
    .filter(t => t && t.style.background);          // the asks: a fill is the tell
  assert.ok(titles.length >= 3, 'several asks are drawn');
  for (const t of titles) {
    assert.ok(t.className.includes('font-normal'), 'no ask is set heavier than another');
    assert.ok(!t.className.includes('font-medium'));
    // 13px, DOWN FROM 14. The ask was the largest thing on the row while being
    // its context, and the reply preview under it runs 13; one size for both is
    // what makes the pair read as one exchange rather than a heading and a note.
    assert.ok(t.className.includes('text-[13px]'));
  }
});

test('the ask is blue everywhere it is drawn, which is what "consistent" meant', () => {
  // The row set it in `base-content/70`, a grey, while the panel showed the same
  // words in chat-render's ask colour, a primary darkened to 78%: two readings
  // of one prompt, one above the other. Off the THEME's primary rather than a
  // literal, so the text tracks a theme change the way its own fill does.
  buildWith(STATEFUL);
  const ask = askOf();
  assert.match(ask.style.color, /--color-primary/);
  assert.doesNotMatch(ask.className, /text-base-content\/\d/, 'and no grey class left to fight it');
});

test('a card with no ask takes no fill, and keeps its role word', () => {
  // The closing summary and the capture note have no user turn: the row shows
  // the titler's line, which is not something anybody said, so tinting it
  // would be the mark claiming an author it does not have.
  buildWith({ ...MD_RECORD, prompts: [], prompts_stored: 0, exchanges: 0 });
  const ask = askOf();
  assert.equal(ask.style.background, '');
  assert.ok(ask.classList.contains('w-full'));
  assert.match(rowOf(1).textContent, /Claude|Note/);
});

test('the row is unchanged by a peek, because the panel overlays it', async () => {
  // The expansion withdrew the preview, since the replies rendered under it in
  // full and a one-line copy of the last would have been the same words twice.
  // A panel is over the row rather than in it, so there is nothing to withdraw
  // and no display to toggle: the collision `hidden` and `line-clamp-1` had
  // over `display`, shipped twice in this file, has no site left here.
  buildWith(MD_RECORD);
  layOut();
  const before = rowOf(1).innerHTML;
  trig(1).click();
  await drawn();
  assert.equal(preview().style.display, '', 'the preview stays put');
  assert.equal(mark().style.display, '', 'and so does its glyph');
  assert.equal(rowOf(1).innerHTML.replace(/ aria-expanded="[^"]*"/g, ''),
               before.replace(/ aria-expanded="[^"]*"/g, ''),
               'nothing about the row moves but the trigger saying it is open');
});

test('the closed row no longer labels the half a reader can see', () => {
  buildWith(MD_RECORD);
  const row = rowOf(1);
  assert.doesNotMatch(row.textContent, /\bYou\b/,
    'with both halves present the ask is the lead, so a role word sat between them saying nothing');
});

test('without the kit the row still previews, and the emphasis still lands', () => {
  // The fallback is deliberate and it is the worse copy: raw text reads badly
  // and is never wrong, where an empty row would lose the half this exists to
  // show. session-brief loads the kit; a host that does not still gets a line.
  // The emphasis is not part of that fallback: splitting on `**` is this file's
  // own and runs whether or not the reduction does, so the kitless row loses
  // the link targets and the fences and keeps the bold.
  const kit = window.readAloud;
  try {
    delete window.readAloud;
    buildWith(MD_RECORD);
    assert.match(preview().textContent, /^Short answer: no\./);
    assert.equal(preview().querySelector('span.font-semibold').textContent, 'Short answer: no.');
  } finally { window.readAloud = kit; }
});

test('the panel takes the card\'s measure, not the row\'s', async () => {
  buildWith(MD_RECORD);
  layOut();
  trig(1).click();
  await drawn();
  // The open body used to be a cell of the head, pinned to the ask's column so
  // the two wrapped on one measure. A panel has no such constraint and wants
  // the opposite: it is the reading surface, so it spans the whole card rather
  // than stopping short by whatever the rail takes. jsdom lays nothing out, so
  // the structure that produces it is the assertion.
  const panel = peekOf(1);
  assert.equal(panel.parentElement, boxOf(1), 'a child of the card, not of the row or the head');
  assert.ok(rowOf(1).parentElement.style.gridTemplateColumns.includes('auto'),
    'and the row keeps its own two-track head for the rail');
});

// ── Where the exchange arrived ──────────────────────────────────────────────
//
// The left edge keyed on `kind` until 2026-09-02: blue down the asks, clay down
// the replies, nothing beside the work. It marked a subset of the rows in the
// same two colours the row already spends, and the distinction it drew
// (`calls === 0`) is printed on the row in words as the tool tally.
//
// What the row carries now is the conventions' closing state, and it took three
// readings in one day to land. A full-height 2px rail: adjacent rows drew one
// unbroken line and the rhythm was muted to 0.4, which is where 2px of green
// stops reading as green. A dot in the box's left pad: bounded and legible, but
// hung at the height of the ask, so the ASSISTANT's claim about where the work
// arrived sat on the row carrying what the READER said. A line under the reply,
// which is where it belongs and is also the only one of the three that can
// print what the exchange arrived AT rather than only that it arrived.

const STATEFUL = {
  ...RECORD,
  exchanges: 3, prompts_stored: 3,
  prompts: [{ at: '2026-09-01T10:00:00Z',
              text: 'First ask, and a good deal more of it so the line overflows.' },
            { at: '2026-09-01T10:30:00Z',
              text: 'Second ask, likewise long enough to clamp and carry a chip.' },
            { at: '2026-09-01T11:00:00Z',
              text: 'Third ask, also long enough that its own line overflows here.' }],
  replies_total: 4, replies_stored: 4,
  replies: [
    { at: '2026-09-01T10:05:00Z', text: 'Did it.\n\n🟢 **Ready to continue.** The first offer.' },
    // A second turn in the SAME exchange, closing on the same state: one line,
    // and it is this one.
    { at: '2026-09-01T10:10:00Z', text: 'And again.\n\n🟢 **Ready to continue.** The live offer.' },
    { at: '2026-09-01T10:35:00Z', text: 'Two ways.\n\n🆚 **Choice needed.** Pick one.\n\n🟢 **Ready.** Or go.' },
    { at: '2026-09-01T11:05:00Z', text: 'No state here at all.' },
  ],
  calls_total: 0, calls: [],
};

const boxOf = (n = 1) => [...window.document.querySelectorAll('.mb-0\\.5.py-1.pl-3')][n - 1];
const statesOf = (n = 1) => {
  const row = boxOf(n)?.querySelector('[data-card]');
  return [...(row?.querySelectorAll('span.rounded-full') || [])]
    .map(mark => ({ mark, line: mark.nextElementSibling }));
};

test('a closing state is a line under the reply, in the reply\'s own words', () => {
  buildWith(STATEFUL);
  assert.equal(statesOf(1).length, 1, 'a card that closed once draws one line');
  assert.equal(statesOf(2).length, 2, 'and a card that closed twice draws two, in order');
  assert.equal(statesOf(3).length, 0, 'a card that closed on nothing draws nothing');
  // The order is the exchange's, so a decision put and then acted on reads
  // top to bottom the way it happened.
  assert.match(statesOf(2)[0].line.textContent, /^Choice needed\. Pick one\./);
  assert.match(statesOf(2)[1].line.textContent, /^Ready\. Or go\./);
});

test('the bold lead stays, because the row has to survive without its colour', () => {
  // Dropped, the 🆚 line reads "Pick one." and the only thing saying a decision
  // was put to the reader is a pink dot.
  buildWith(STATEFUL);
  assert.match(statesOf(2)[0].line.textContent, /Choice needed/);
  // The markers go, since this runs through the same speechText pass the reply
  // preview does, but what they marked is set bold rather than flattened.
  assert.doesNotMatch(statesOf(2)[0].line.textContent, /\*\*/);
  const strong = statesOf(2)[0].line.querySelector('span.font-semibold');
  assert.equal(strong.textContent, 'Choice needed.');
});

test('a reduced line keeps every emphasis, and the space either side of it', () => {
  // speechText takes `**` off with the fences and the link targets, which is
  // right for a voice and wrong for a row: what an author set bold is the half
  // a reader scans for. It also trims, and emphasis puts the space on the
  // OUTSIDE of the marker, so `Yes. **A term…**` splits into a run ending in a
  // space and a bold run starting with a letter. Testing only the incoming run
  // rendered "Yes.A term that names".
  buildWith({
    ...STATEFUL,
    replies: [{ at: '2026-09-01T10:05:00Z',
                text: 'Yes. **A term that names an intention.** And more after it.'
                      + '\n\n🟢 **Ready to continue.** Go.' }],
    replies_total: 1, replies_stored: 1,
  });
  const box = [...window.document.querySelectorAll('.mb-0\\.5.py-1.pl-3')][0];
  const preview = [...box.querySelectorAll('span.line-clamp-1')][0];
  assert.match(preview.textContent, /^Yes\. A term that names an intention\. And more/);
  assert.equal(preview.querySelector('span.font-semibold').textContent,
               'A term that names an intention.');
});

test('two closings on one state are one line, and it is the later claim', () => {
  // Two assistant turns in one exchange both offering to continue are two
  // versions of one offer, not two offers.
  buildWith(STATEFUL);
  assert.equal(statesOf(1).length, 1);
  assert.match(statesOf(1)[0].line.textContent, /The live offer/);
  assert.doesNotMatch(statesOf(1)[0].line.textContent, /The first offer/);
});

test('the state line is nested under the reply, not drawn as its sibling', () => {
  // It was absolutely positioned in the box's left pad, then a grid child of
  // the row itself, which put it in the track the user and sparkle glyphs
  // occupy and made it read as a third turn. It is not one: a closing state is
  // a passage INSIDE the reply above it. So it rides a nested grid in the
  // row's second column, one 17px step in, which is chat-render's LEAD_INDENT
  // and the measure the open body already hangs on.
  buildWith(STATEFUL);
  const { mark } = statesOf(1)[0];
  const wrap = mark.parentElement;
  assert.ok(wrap.className.includes('col-start-2'), 'in the text column, not the gutter');
  assert.ok(wrap.parentElement.hasAttribute('data-card'));
  assert.match(wrap.getAttribute('style'), /grid-template-columns:11px/);
  assert.ok(mark.className.includes('rounded-full') && mark.className.includes('size-[6px]'));
  assert.equal(mark.style.background, 'rgb(63, 185, 80)', "🟢's own green");
  assert.equal(mark.style.opacity, '', 'and nothing is dimmed: the disc is small, not quiet');
});

test('the disc opens nothing and carries no tooltip', () => {
  // The words beside it carry the gloss.
  const opened = [];
  buildWith(STATEFUL, { onOpen: (i) => opened.push(i) });
  layOut();
  const { mark } = statesOf(1)[0];
  mark.click();
  assert.deepEqual([opened, peekOf(1)], [[], null], 'a tap on it goes nowhere');
  assert.equal(mark.getAttribute('data-title-tip'), null);
  assert.equal(mark.getAttribute('title'), null, 'and it is not a tooltip either');
  assert.equal(mark.getAttribute('aria-hidden'), 'true', 'the line beside it says the same thing');
});

test('the CHIP is the trigger, the line is not, and the card is still the scope', () => {
  // Three shapes in three days. The row was the single trigger and carried the
  // whole exchange; then each line was its own; now the chip on a line is, and
  // the line is only a place to be hovered. What did not move is the scope: the
  // panel hangs on the box and lights the card's rule, however it was opened.
  buildWith(STATEFUL);
  layOut();
  assert.equal(rowOf(1).getAttribute('role'), null, 'the row opens nothing');
  const lines = [...rowOf(1).querySelectorAll('.line-clamp-1,.line-clamp-2')];
  assert.equal(lines.length, 3, 'the ask, the reply, and the closing state under it');
  for (const l of lines) assert.equal(l.getAttribute('role'), null,
    'and no line opens anything: crossing prose must not open a panel');
  // THE STATE LINE IS CLAMPED AND GETS NO CHIP, deliberately. It is a closing
  // block's own words, already the short form of the reply above it, so the
  // rest of it is the reply's panel rather than a third one.
  assert.equal(lines[2].querySelector('.not-prose'), null, 'no chip on the state line');
  const inner = trigs(1);
  assert.equal(inner.length, 2, 'one chip a line, and nothing else on the row');
  for (const c of inner) assert.match(c.textContent, /^\+[\d,]+ chars$/, 'each is the chip');
  assert.ok(lines[0].contains(inner[0]), 'the ask chip sits inside the ask line');
  assert.ok(lines[1].contains(inner[1]), 'and the reply chip inside the reply');
  // One panel element, moved between them, so two open lines cannot coexist.
  inner[0].click();
  const first = peekOf(1);
  inner[1].click();
  assert.equal(peekOf(1), first, 'the same panel, moved rather than a second one');
});

test('a line that fits gets no chip, so nothing offers to repeat a whole line', () => {
  // The chip is gated on the clamp having hidden something. A panel repeating a
  // line the reader can already see whole is the copy this row does not need,
  // and with the line no longer a trigger there is nothing else to open one.
  const view = SE.index(RECORD, {});
  window.document.body.replaceChildren(view.el);
  view.measure();          // no layout stub, so nothing overflows
  assert.deepEqual(trigs(1), [], 'no trigger on the row at all');
  assert.deepEqual(chipsOf(1), [], 'nor a chip in it');
});

test('the capture note has no closing state, and draws no line', () => {
  // The one card that is the RENDERER's rather than the session's. It carried a
  // hollow ring for one commit, to say not-a-state without spending a colour;
  // with the mark moved onto the reply's line there is no reply to hang it on,
  // and the row already reads Note in the warning colour.
  buildWith({ ...STATEFUL, tools: { Bash: 3 } });
  const boxes = [...window.document.querySelectorAll('.mb-0\\.5.py-1.pl-3')];
  const note = boxes.find(b => /What this session touched/.test(b.textContent));
  assert.ok(note, 'the capture card is drawn');
  assert.equal(note.querySelectorAll('span.rounded-full').length, 0);
});

// ── The panel ───────────────────────────────────────────────────────────────
//
// It replaced the expansion on 2026-09-02. The row expanded in place and the
// expansion rendered every assistant turn whole, which is not what was asked
// for ("expand the truncated part but not expand the whole thing"): a card
// opened to nine screens, so it grew a height cap, and the cap needed a ring to
// say which card it was. A panel per HALF instead, since the ask and the reply
// are separate things to want.

test('one panel at a time, and opening another card moves it', async () => {
  buildWith(STATEFUL);
  layOut();
  trig(1).click();
  await drawn();
  assert.ok(peekOf(1));
  trig(2).click();
  await drawn();
  assert.equal(peekOf(1), null, 'the first is gone');
  assert.ok(peekOf(2), 'and the second has it');
});

test('a second tap on the same row closes it, so the trigger is a toggle', () => {
  buildWith(STATEFUL);
  layOut();
  const t = trig(1);
  t.click();
  assert.ok(peekOf(1));
  assert.equal(t.getAttribute('aria-expanded'), 'true');
  t.click();
  assert.equal(peekOf(1), null);
  assert.equal(t.getAttribute('aria-expanded'), 'false');
});

test('the trigger reaches a keyboard, and is the chip inside the clamped line', () => {
  // asTrigger emits role and tabindex rather than a real button because the
  // trigger used to be a clamped line, and Safari sizes a button from its
  // UNCLIPPED content: this branch shipped one at its full height (snags:
  // safari-button-sizes-from-unclipped-content). The chip is not clamped, so
  // that hazard no longer reaches it; the mechanism stayed because a chip needs
  // exactly the same reach and nothing about a button would buy more.
  buildWith(STATEFUL);
  layOut();
  assert.equal(trigs(1).length, 2);
  for (const t of trigs(1)) {
    assert.notEqual(t.tagName, 'BUTTON');
    assert.equal(t.getAttribute('tabindex'), '0');
    assert.equal(t.getAttribute('role'), 'button');
    assert.match(t.textContent, /^\+[\d,]+ chars$/, 'and every trigger is a chip');
    assert.ok(t.closest('.line-clamp-1,.line-clamp-2'), 'sitting inside the line it reports on');
  }
});

test('the panel is dismissed from inside the component, not from the document', () => {
  // This index is mounted per swiper slide, so a document listener would
  // outlive every copy of it.
  const { document } = window, listened = [];
  document.addEventListener = function (type, ...a) { listened.push(type); return window.EventTarget.prototype.addEventListener.call(this, type, ...a); };
  buildWith(STATEFUL);
  layOut();
  trig(1).click();
  delete document.addEventListener;
  assert.deepEqual(listened, [], 'no listener outlives the mount');
  assert.ok(peekOf(1));
  boxOf(2).dispatchEvent(new window.Event('pointerdown', { bubbles: true }));
  assert.equal(peekOf(1), null, 'a tap elsewhere in the list closes it');
});

// ── Hover, and the ask's own type ───────────────────────────────────────────


test('a fine pointer opens on hover after a dwell, and closes after leaving both', async (ctx) => {
  const time = await clock(ctx);
  // Asked for on 2026-09-02: a reader running a mouse down the list wants the
  // half under it, not a click per row. The dwell stops a pointer crossing the
  // row from flashing a panel at it; the grace after leaving is what lets the
  // panel be entered, which is the rule kits/title-tip.js can skip because its own
  // panel is `pointer-events:none` and this one is not.
  hoverable(true);
  buildWith(STATEFUL);
  layOut();
  const t = trig(1);
  t.dispatchEvent(new window.Event('pointerover', { bubbles: true }));
  await time.advance(100);
  assert.equal(peekOf(1), null, 'not on arrival');
  await time.advance(60);
  assert.ok(peekOf(1), 'and open after the dwell');

  t.dispatchEvent(new window.Event('pointerout', { bubbles: true }));
  await time.advance(200);
  assert.ok(peekOf(1), 'still there through the grace');
  await time.advance(40);
  assert.equal(peekOf(1), null, 'and gone after it');
});

test('entering the panel keeps it, which is why the grace exists', async (ctx) => {
  const time = await clock(ctx);
  hoverable(true);
  buildWith(STATEFUL);
  layOut();
  const t = trig(1);
  t.dispatchEvent(new window.Event('pointerover', { bubbles: true }));
  await time.advance(220);
  const panel = peekOf(1);
  t.dispatchEvent(new window.Event('pointerout', { bubbles: true }));
  panel.dispatchEvent(new window.Event('pointerover', { bubbles: true }));
  await time.advance(320);
  assert.ok(peekOf(1), 'the pointer is in the panel, so it stays');

  // A click inside the dwell opens the panel, and the dwell's own timer, which
  // would shut it again, is dropped.
  trig(2).dispatchEvent(new window.Event('pointerover', { bubbles: true }));
  trig(2).click();
  await time.advance(220);
  assert.ok(peekOf(2), 'still open once the dwell is over');
});

test('Escape closes the panel and is taken, so a deck under the list stays', () => {
  buildWith(STATEFUL);
  layOut();
  const press = () => {
    const e = new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    trig(1).dispatchEvent(e);
    return e.defaultPrevented;
  };
  trig(1).click();
  assert.equal(press(), true);
  assert.equal(peekOf(1), null);
  assert.equal(press(), false, 'with no panel open the key is the host\'s');
});

test('a line that cannot be drawn says so in its panel', async () => {
  buildWith(STATEFUL);
  layOut();
  const { card } = window.sessionRender;
  window.sessionRender.card = async () => { throw new Error('marked did not load'); };
  trig(1).click();
  await drawn();
  window.sessionRender.card = card;
  assert.match(peekOf(1).textContent, /This line did not open: marked did not load/);
});

test('a coarse pointer never hover-opens, because a tap synthesises one', async (ctx) => {
  const time = await clock(ctx);
  // Without the gate the dwell and the tap both fire and the panel opens and
  // toggles itself shut.
  buildWith(STATEFUL);
  layOut();
  trig(1).dispatchEvent(new window.Event('pointerover', { bubbles: true }));
  await time.advance(220);
  assert.equal(peekOf(1), null);
  trig(1).click();
  assert.ok(peekOf(1), 'the tap is what opens it');
});

test('the ask reads at the panel\'s size, and its double spaces are squeezed', async () => {
  // chat-render renders a prompt verbatim in a `<pre>`, because a prompt is
  // typed text and not markdown, and in dense mode drops it to 11px so the ask
  // reads under the reply it is context for. In a panel titled YOU there is
  // nothing to be under. And the verbatim whitespace shows every double space
  // after a sentence, which the row directly above collapses.
  buildWith({
    ...STATEFUL,
    prompts: [{ at: '2026-09-01T10:00:00Z',
                text: 'One.  Two. And a good deal more of it so the line overflows '
                    + 'and the ask has a chip of its own.\n\n    indented line' },
              ...STATEFUL.prompts.slice(1)],
  });
  layOut();
  trig(1).click();
  await drawn();
  const pre = peekOf(1).querySelector('pre');
  assert.equal(pre.style.fontSize, '13px', 'the reading size, not the deck\'s subordinate one');
  assert.match(pre.textContent, /One\. Two\./, 'the mid-line run is squeezed');
  assert.match(pre.textContent, /\n\n {4}indented line/,
    'and both the newlines and the line-leading indent survive, which is what a paste needs');
});

test('each card is an item, and the hovered one is scoped without a fill', () => {
  // The rows ran together: with the guideline gone from the left edge there was
  // nothing between one exchange and the next but 2px of margin. A hairline
  // under each is the cheapest thing that reads as a list, and the objection
  // this file used to carry against one went with the rule it named.
  //
  // The scope is a strip at the card's own edge, NOT a tint behind the head: a
  // band washes the blue ask sitting on it, since this theme's greys are cool,
  // and it was reported twice and removed for it. 3px at /40 since 2026-09-08,
  // up from 2px at /20, which was quiet enough that a reader asked for a hover
  // effect on the row while this one was already there. The strip is the part
  // that must not change; its weight is not.
  buildWith(STATEFUL);
  const boxes = [...window.document.querySelectorAll('.mb-0\\.5.pl-3')];
  for (const b of boxes) assert.match(b.className, /border-b/, 'every card is bounded');
  assert.match(boxes.at(-1).className, /last:border-b-0/, 'except under the last');
  const rule = boxes[0].querySelector('.pointer-events-none');
  assert.match(rule.className, /group-hover:opacity-100/, 'it lights on hover');
  // The step matters: 25 is not one Tailwind generates, so the class renders
  // fully transparent and reads as a colour that did not arrive. `dead-opacity`
  // is the gate for that and it named both the line and the nearest step.
  assert.match(rule.className, /bg-base-content\/40/);
  assert.equal(boxes[0].style.background, '', 'and nothing behind the head');
});

test('the scope stays lit while the panel is open, and is handed back after', () => {
  buildWith(STATEFUL);
  layOut();
  const rule = boxOf(1).querySelector('.pointer-events-none');
  assert.equal(rule.style.opacity, '', 'hover governs it to begin with');
  trig(1).click();
  assert.equal(rule.style.opacity, '1', 'and the open panel holds it');
  trig(1).click();
  assert.equal(rule.style.opacity, '', 'handed back on close, so :hover governs again');
});


// ── The timeline rail ───────────────────────────────────────────────────────
// Asked for on 2026-09-08: the estate's transcript card has one and this list,
// which reads as its bigger sibling, did not. It is the same rail, over cards
// rather than turns.
//
// jsdom has no layout, so getBoundingClientRect is all zeros: what is testable
// here is the PLACEMENT (a tick per card, positioned by its lead's instant
// across the record's span) and the two absences. Where the reader is standing
// needs a browser and is shot rather than asserted.

const railOf = () => window.document.querySelector('.sticky.top-\\[var\\(--chrome-h\\,0px\\)\\]');
const tickPcts = () => [...railOf().querySelectorAll('.h-2')]
  .map(t => +parseFloat(t.style.left).toFixed(2));

test('one tick a card, placed by when it happened rather than evenly', () => {
  // Two cards, at 10:00 and 10:30, in a session running 10:00 to 11:00. Placed
  // by time they land at 0 and 50; spaced evenly they would land at 0 and 100,
  // which is the whole difference the rail exists to draw.
  build();
  assert.deepEqual(tickPcts(), [0, 50]);
});

test('the labels are the record span, not the first card to the last', () => {
  // The last card's lead is said before the session's final write, so a rail
  // ending there would draw the tail as though nothing happened in it.
  build();
  const rail = railOf();
  assert.equal(rail.firstElementChild.textContent, new Date(RECORD.started)
    .toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }));
  assert.equal(rail.lastElementChild.textContent, new Date(RECORD.ended)
    .toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }));
});

test('a session across days names its ends by date, not by clock', () => {
  // "4:55 PM ... 1:28 AM" over a nine-day session (bb88ffa7) hid the nine days
  // (owner, 2026-10-22). The same record, its last write four days on.
  const later = new Date(Date.parse(RECORD.started) + 4 * 864e5).toISOString();
  buildWith({ ...RECORD, ended: later });
  const day = (iso) => new Date(iso).toLocaleDateString([], { month: 'short', day: 'numeric' });
  assert.equal(railOf().firstElementChild.textContent, day(RECORD.started));
  assert.equal(railOf().lastElementChild.textContent, day(later));
});

test('a session with one card draws no rail, since a rail of one says nothing', () => {
  buildWith(MD_RECORD);
  assert.ok(railOf().classList.contains('hidden'), 'built but not shown');
  assert.equal(tickPcts().length, 0, 'and no ticks under it');
});

test('with no instants the ticks space evenly and the rail claims no times', () => {
  // The schema-3 shape, and any record whose prompts carry no `at`. Even
  // spacing claims nothing about time, which is honest; a clock label over it
  // would not be.
  const undated = {
    ...RECORD, started: '', ended: '',
    prompts: RECORD.prompts.map(p => ({ ...p, at: '' })),
    replies: RECORD.replies.map(r => ({ ...r, at: '' })),
    calls: [],
  };
  buildWith(undated);
  assert.deepEqual(tickPcts(), [0, 100], 'evenly, end to end');
  assert.equal(railOf().firstElementChild.textContent, '', 'and no start label');
  assert.equal(railOf().lastElementChild.textContent, '', 'and no end label');
});

test('the cards clear the sticky chrome when the rail scrolls to one', () => {
  // scrollIntoView puts a box at the top of its scroller, and the top of the
  // scroller is under the rail and, in document flow, under the host's chrome
  // too. Without the margin a tapped card arrives behind both.
  build();
  assert.match(boxOf(1).className, /scroll-mt-\[calc\(var\(--chrome-h,0px\)\+2rem\)\]/);
});

test('index hands back the one listener that does not die with its element', () => {
  // The rail reads scroll off the window in capture, because a scroll event
  // does not bubble and a listener on the element would see the inner scroller
  // and never the page. Everything else this kit binds is hung on the tree.
  const added = [], removed = [];
  const addWas = window.addEventListener, remWas = window.removeEventListener;
  window.addEventListener = function (t, f, c) { added.push(t); return addWas.call(this, t, f, c); };
  window.removeEventListener = function (t, f, c) { removed.push(t); return remWas.call(this, t, f, c); };
  try {
    const view = build();
    assert.ok(added.includes('scroll'), 'registered on build');
    assert.equal(typeof view.destroy, 'function', 'and handed back for the host to release');
    view.destroy();
    assert.ok(removed.includes('scroll'), 'released on destroy');
  } finally {
    window.addEventListener = addWas; window.removeEventListener = remWas;
  }
});

test('an undated card is placed by index, and that is safe only while it is last', () => {
  // The mixed case is the NORM, not the schema-3 exception: every record in the
  // store ends with the renderer's own summary card, which carries a sort
  // sentinel rather than a time, so this fallback fires on all 345 of them
  // (measured 2026-09-08). It is correct because the card is last, where an
  // index of (n-1)/(n-1) puts it at 100%, the right end for a summary of the
  // whole. The same fallback in the MIDDLE would land a card by its count while
  // its neighbours were placed by time, so the position is what is held here.
  const withSummary = { ...RECORD, tokens: { output: 1234, input: 99 } };
  const line = window.sessionRender.outline(withSummary);
  assert.equal(line.length, 3, 'the tokens give the summary card something to say');
  // "Undated" is not "absent": the summary card carries a SORT SENTINEL in
  // `at`, which is a truthy string and not a time. The rail asks Date.parse,
  // so the test asks the same question rather than a weaker one.
  // Array.from rather than line.map: session-render runs inside the jsdom
  // realm, so the array it returns carries THAT realm's Array.prototype and
  // deepStrictEqual compares prototypes before contents. The failure reads as
  // two identical arrays being unequal.
  const dated = Array.from(line, c => Number.isFinite(Date.parse(c.at || '')));
  assert.deepEqual(dated, [true, true, false],
    'and only the LAST card is undated: turns() appends it positionally, and '
    + 'groups() folds a leading meta note into the first card rather than '
    + 'leaving it one of its own');
  buildWith(withSummary);
  // 10:00 and 10:30 inside a 10:00-11:00 span, then the undated tail.
  assert.deepEqual(tickPcts(), [0, 50, 100],
    'the dated two are placed by time and the tail lands at the end');
});

test('hovering a row lights that row\'s tick, and reading its panel keeps it lit', () => {
  // The join the two halves of this view were missing: the rail said where the
  // reader was SCROLLED to and nothing said where the row under the pointer sat
  // in the session, which on a bursty rail is the interesting question.
  build();
  const ticks = [...railOf().querySelectorAll('.h-2')];
  assert.equal(ticks.length, 2, 'a tick a card');
  assert.equal(ticks[1].style.background, '', 'unlit to begin with');

  boxOf(2).dispatchEvent(new window.PointerEvent('pointerenter'));
  assert.match(ticks[1].style.background, /--color-base-content/,
    'the second row lights the second tick');
  // INLINE STYLE, NOT A CLASS: the Tailwind browser build compiles what it
  // finds in the document, so a utility first added by script may generate no
  // rule at all. The width and height say the same thing the colour does.
  assert.equal(ticks[1].style.width, '2px');
  assert.equal(ticks[0].style.background, '', 'and only that one');

  boxOf(2).dispatchEvent(new window.PointerEvent('pointerleave'));
  assert.equal(ticks[1].style.background, '', 'and it goes out on leaving');
});

test('the lit tick is not the position marker, so the rail says two things once', () => {
  // The marker answers "where am I", off the scroll, and is primary and
  // rounded. The lit tick answers "where is that row". Two primaries would have
  // made one rail say one thing twice.
  build();
  const here = railOf().querySelector('.bg-primary');
  assert.ok(here, 'the position marker is its own element');
  boxOf(1).dispatchEvent(new window.PointerEvent('pointerenter'));
  const lit = [...railOf().querySelectorAll('.h-2')][0];
  assert.doesNotMatch(lit.className + lit.style.background, /primary/, 'drawn in the neutral, not the accent');
});

// ── The agenda: the outline grouped by topic ─────────────────────────────────
// The follow-up's stretches (web-tools-private sessions/topics/) become one
// section per stretch, each opening on a sticky header naming its topic. The
// header sticks under the rail, and a return to an earlier topic says so.
const STRETCHES = [
  { topic: 'Clamp the first line', kind: 'new', minor: false, start: 0, end: 0,
    at: '2026-09-01T10:00:00Z', state: { glyph: '🟡', name: 'Pending', line: '🟡 **Pending:** CI', at: '' } },
  { topic: 'Second ask', kind: 'improve', minor: false, start: 1, end: 1,
    at: '2026-09-01T10:30:00Z', state: null },
];

test('cardStretches: by instant, by prompt index without one, and -1 with no agenda', () => {
  const cards = SE.model(RECORD).cards;
  const n = cards.length;
  // Spread into this realm: the kit runs in jsdom's, and deepEqual compares prototypes.
  const of = (...a) => [...SE.cardStretches(...a)];
  assert.deepEqual(of(STRETCHES, cards, RECORD).slice(0, 2), [0, 1]);
  const f3 = STRETCHES.map(({ topic, start, end }) => ({ topic, start, end }));
  assert.deepEqual(of(f3, cards, RECORD).slice(0, 2), [0, 1], 'format 3 reads the record\'s prompts');
  assert.deepEqual(of(f3, cards, { prompts: [] }).slice(0, 2), [0, 1], 'and counts asks with none');
  assert.equal(of(STRETCHES, cards, RECORD)[n - 1], 1, 'a card with no ask stays with the stretch before');
  assert.deepEqual(of([], cards, RECORD), [...cards].map(() => -1));
});

test('with an agenda the list is sections, each under a sticky header', () => {
  const view = build({ agenda: STRETCHES });
  const secs = [...view.el.querySelectorAll('section[data-stretch]')];
  assert.equal(secs.length, 2);
  const heads = secs.map(s => s.firstElementChild);
  assert.ok(heads.every(h => h.hasAttribute('data-topic-head')));
  assert.match(heads[0].textContent, /Clamp the first line/);
  assert.match(heads[0].textContent, /turn 1/, 'turns are numbered from 1, as the page numbers them');
  assert.match(heads[0].textContent, /🟡/, 'the state the stretch ended on rides at the end');
  assert.match(heads[0].className, /\bsticky\b/);
  assert.match(heads[0].getAttribute('style'), /top:var\(--chrome-h,0px\)/);
  assert.ok(secs[0].querySelector('[class*="border-b"]'), 'the cards sit inside their section');
});

test('a return to an earlier topic is marked, and a minor aside is quieter', () => {
  const back = [STRETCHES[0], { ...STRETCHES[1], topic: 'clamp THE first line', minor: true }];
  const view = build({ agenda: back });
  const heads = [...view.el.querySelectorAll('[data-topic-head]')];
  assert.match(heads[1].textContent, /↩/);
  assert.match(heads[1].getAttribute('data-title-tip'), /comes back to this topic/);
  assert.match(heads[1].className, /text-base-content\/50/);
  assert.doesNotMatch(heads[0].textContent, /↩/);
});

test('without an agenda nothing changes: no sections, no headers', () => {
  const view = build();
  assert.equal(view.el.querySelectorAll('section, [data-topic-head]').length, 0);
});

// ── Gemini's turn notes ────────────────────────────────────────────────────
// The host hands in the topics file's per-turn summaries keyed by the instant
// the turn was sent (session-brief's turnNotes), and a row whose ask carries
// that instant gets one more line: Gemini's mark in the gutter, the summary
// clamped beside it, and a chip that opens the summary whole.
const NOTES = {
  '2026-09-01T10:00:00Z': { headline: 'The first exchange, in brief',
    summary: 'The owner asked for the first thing and the assistant did it, at some length, '
           + 'so that the summary runs past two lines and the chip has something to report.' },
};
const noteOf = (n = 1) => rowOf(n)?.querySelector('[data-turn-note]');

test('a turn with a note gets one more line, and a turn without one does not', () => {
  build({ notes: NOTES });
  assert.match(noteOf(1).textContent, /^The owner asked for the first thing/);
  assert.equal(noteOf(2), null, 'the second ask has no note, so its row is unchanged');
  build();
  assert.equal(window.document.querySelector('[data-turn-note]'), null, 'no notes, no lines');
});

test('two asks sent at one instant take their notes in row order', () => {
  // A message and the image sent with it: two prompts, one instant, two rows.
  const at = RECORD.prompts[0].at;
  buildWith({ ...RECORD, prompts: [RECORD.prompts[0], { ...RECORD.prompts[1], at }] },
            { notes: { [at]: [{ summary: 'Note for the message.', headline: '' },
                              { summary: 'Note for the image.', headline: '' }] } });
  assert.equal(noteOf(1).textContent, 'Note for the message.');
  assert.equal(noteOf(2).textContent, 'Note for the image.', 'not the first note again');
});

test('the note sits in the row\'s grid, in grey, under the reply', () => {
  build({ notes: NOTES });
  const row = rowOf(1);
  const kids = [...row.children];
  const note = noteOf(1);
  assert.ok(kids.includes(note), 'the note is a direct cell, on the text edge');
  assert.ok(kids.indexOf(note) > kids.indexOf(preview(1)), 'after the reply preview');
  assert.ok(note.classList.contains('line-clamp-2'));
  assert.match(note.className, /text-base-content\/60/);
  assert.doesNotMatch(note.className, /primary/, 'blue is the owner\'s, not Gemini\'s');
  assert.equal(note.style.background, '', 'and no fill, which is the ask\'s alone');
});

test('the note\'s chip opens the summary with its headline, and the ask and reply keep theirs', async () => {
  build({ notes: NOTES });
  layOut();
  const t = trigs(1);
  assert.equal(t.length, 3, 'three lines, three chips');
  t[2].click();
  await drawn();
  assert.match(peekOf(1).textContent, /The first exchange, in brief/);
  assert.match(peekOf(1).textContent, /chip has something to report/);
  assert.match(peekOf(1).textContent, /Gemini/, 'the panel says whose reading it is');
  t[0].click();
  await drawn();
  assert.match(peekOf(1).textContent, /First ask/, 'the ask chip still opens the ask');
});
