// lib/kits/look.js — look markers: a fragment that lands, says why, and rings
// the control to tap.
//
// The split is land.test.mjs's: what a DOM without layout can hold is here, and
// the geometry (where the dock sits, the ring over the control, the page not
// widening) is checked in pixels by `npm run shot` on lib/kits/demos/look.html.
// What is pinned here is the part a screenshot cannot show: which anchor a name
// resolves to, that a hidden target is revealed by clicking each named opener
// once and outermost first, that a miss says so instead of landing nowhere,
// that a message from a URL never becomes markup, and that a fragment is read
// the same way whether a page declared the walkthrough or the link carried it.

import test from 'node:test';
import assert from 'node:assert/strict';
import { runLib, withBase64 } from './bootstrap.mjs';
import { lookPage, KIT, card, said, loaded, wait } from './look-realm.mjs';

// Pseudo-elements read as "no icon font", which is what a bare page gets, so
// the kit adds Phosphor's stylesheets. jsdom has none and says so on each read.
const realm = (body, hash = '', at, { gh = true, before } = {}) => lookPage(body, { hash, at, kit: false, before(w) {
  const style = w.getComputedStyle.bind(w);
  w.getComputedStyle = (el) => style(el);
  if (gh) w.GH = withBase64({});
  before?.(w);
  new w.Function(KIT)();
} });

test('a link that says something lands, and the message stays text', async () => {
  // The message arrives from a URL. Set as HTML, `say=<img onerror=…>` would
  // run in the page; set as text it is only read.
  const w = realm('<p data-at="x">Hello</p>', 'show=x&say=' + encodeURIComponent('<b>bold</b> claim'));
  await loaded(w);
  await wait(30);
  assert.equal(said(w), '<b>bold</b> claim');
  assert.equal(card(w).querySelector('b'), null, 'no element was made from the message');
  assert.equal(card(w).style.display, '', 'the dock is on screen');
});

test('a lone landing with nothing to say draws no dock', async () => {
  const w = realm('<p data-at="x">Hello</p>');
  w.Look.start([{ at: 'x' }]);
  await wait(30);
  assert.equal(card(w).style.display, 'none');
  assert.equal(w.document.querySelector('[data-look="halo"]').style.display, 'block', 'the tint is the whole answer');
});

test('an absent anchor says so on screen rather than landing nowhere', async () => {
  const w = realm('<p data-at="x">Hello</p>');
  w.Look.start([{ at: 'nowhere', say: 'unused' }], { wait: 60, search: 0 });
  await wait(150);
  assert.match(said(w), /^This step didn't work: the walkthrough couldn't find the nowhere\.$/);
  assert.equal(card(w).querySelector('[data-look-anchor]').textContent, 'nowhere');
});

test('a saved link that wrote id:<id> or at:<name> lands on the name after the prefix', () => {
  const w = realm('<p id="card">a</p><p data-at="row">b</p><p data-at="id:row">c</p>');
  const text = (at) => w.Look.find(at)?.textContent;
  assert.deepEqual(['id:card', 'at:row', 'id:row', 'id:none'].map(text), ['a', 'b', 'c', undefined],
    'an element named with the prefix itself is found first');
});

test('a page that says it is busy is waited for past the anchor wait, then answered', async () => {
  // The session page marks itself aria-busy while it reads a record of several
  // megabytes; its marks exist only after that.
  const w = realm('<main aria-busy="true"></main>');
  w.Look.start([{ at: 'late', say: 'found it' }], { wait: 60 });
  await wait(250);
  assert.equal(said(w), undefined, 'still looking while the page is busy');
  const main = w.document.querySelector('main');
  main.innerHTML = '<p data-at="late">here</p>';
  main.setAttribute('aria-busy', 'false');
  await wait(250);
  assert.equal(said(w), 'found it', 'and lands once the anchor renders');
  const v = realm('<main aria-busy="true"></main>');
  v.Look.start([{ at: 'never', say: 'unused' }], { wait: 60, search: 0 });
  await wait(150);
  v.document.querySelector('main').setAttribute('aria-busy', 'false');
  await wait(700);
  assert.match(said(v), /^This step didn't work: the walkthrough couldn't find the never\.$/, 'a miss is still said once the page goes quiet');
});

test('a target that exists but never shows is reported as hidden, not absent', async () => {
  // Two different repairs: an absent anchor is a wrong name, a hidden one is a
  // region that names no opener.
  const w = realm('<section hidden><p data-at="h">x</p></section>');
  w.Look.start([{ at: 'h', say: 'unused' }], { wait: 60, search: 0 });
  await wait(150);
  assert.match(said(w), /^This step didn't work: the walkthrough found the h, but it is hidden\.$/);
});

test('a page Alpine has not started is waited for, not called hidden', async () => {
  // x-cloak hides an Alpine page whole until Alpine starts and lifts it; the
  // fixtures hide with `hidden`, so the start lifts both.
  const start = (w) => { const d = w.document.querySelector('[x-cloak]'); d.removeAttribute('x-cloak'); d.hidden = false; };
  const w = realm('<div x-cloak hidden><header><p data-at="c">x</p></header></div>');
  w.Look.start([{ at: 'c', say: 'found it' }], { wait: 60 });
  await wait(250);
  assert.equal(said(w), undefined, 'still waiting while the page is cloaked');
  start(w);
  await wait(250);
  assert.equal(said(w), 'found it', 'and lands once the page starts');
  // A target the start renders, absent until then, is waited for the same way.
  const v = realm('<div x-cloak hidden></div>');
  v.Look.start([{ at: 'late', say: 'rendered' }], { wait: 60 });
  await wait(250);
  v.document.querySelector('[x-cloak]').innerHTML = '<p data-at="late">here</p>';
  start(v);
  await wait(250);
  assert.equal(said(v), 'rendered');
});

test('a page that has just started is given a beat to draw its first view', async () => {
  // The app's Map drew the Icons tab a beat after Alpine lifted x-cloak, and
  // inside a toss that beat outlasted QUIET_FOR.
  const w = realm('<div x-cloak hidden></div>');
  w.Look.start([{ at: 'first', say: 'drawn' }], { wait: 60 });
  await wait(150);
  const root = w.document.querySelector('[x-cloak]');
  root.removeAttribute('x-cloak'); root.hidden = false;
  await wait(700);
  assert.equal(said(w), undefined, 'still waiting past QUIET_FOR after the start');
  root.innerHTML = '<p data-at="first">here</p>';
  await wait(250);
  assert.equal(said(w), 'drawn');
});

test('a closed region is opened by the control it names', async () => {
  const w = realm(
    '<button data-at="tab-b">B</button>' +
    '<section id="b" hidden data-at-open="tab-b"><p data-at="row">row</p></section>');
  let clicks = 0;
  w.document.querySelector('[data-at="tab-b"]').addEventListener('click', () => {
    clicks++;
    w.document.getElementById('b').hidden = false;
  });
  w.Look.start([{ at: 'row', say: 'here' }], { wait: 200 });
  await wait(120);
  assert.equal(clicks, 1);
  assert.equal(w.document.getElementById('b').hidden, false);
  assert.equal(said(w), 'here');
});

test('nested regions open outermost first, and each opener is clicked once', async () => {
  // A toggle clicked twice closes what the first click opened, so a walkthrough that
  // retried the inner opener while the outer one was still shut would leave
  // the target hidden behind a region it had opened and closed again.
  const w = realm(
    '<button data-at="outer">o</button>' +
    '<div id="o" hidden data-at-open="outer">' +
      '<button data-at="inner">i</button>' +
      '<div id="i" hidden data-at-open="inner"><p data-at="deep">deep</p></div>' +
    '</div>');
  const order = [];
  for (const id of ['outer', 'inner']) {
    w.document.querySelector(`[data-at="${id}"]`).addEventListener('click', () => {
      order.push(id);
      const r = w.document.getElementById(id[0]);
      r.hidden = !r.hidden;
    });
  }
  w.Look.start([{ at: 'deep', say: 'found' }], { wait: 300 });
  await wait(250);
  assert.deepEqual(order, ['outer', 'inner']);
  assert.equal(said(w), 'found');
});

test('an opener whose region is already open is not clicked, so the open region stays open', async () => {
  // A toggle clicked on an open region closes it, so the walkthrough must skip
  // an opener whose region is up and click only the one still shut.
  const w = realm(
    '<button data-at="outer">o</button>' +
    '<div id="o" data-at-open="outer">' +
      '<button data-at="inner">i</button>' +
      '<div id="i" hidden data-at-open="inner"><p data-at="deep">deep</p></div>' +
    '</div>');
  const order = [];
  for (const id of ['outer', 'inner']) {
    w.document.querySelector(`[data-at="${id}"]`).addEventListener('click', () => {
      order.push(id);
      const r = w.document.getElementById(id[0]);
      r.hidden = !r.hidden;
    });
  }
  w.Look.start([{ at: 'deep', say: 'found' }], { wait: 300 });
  await wait(250);
  assert.deepEqual(order, ['inner']);
  assert.equal(w.document.getElementById('o').hidden, false, 'the open region was not toggled shut');
  assert.equal(said(w), 'found');
});

test('doing a do step unlocks its forward arrow rather than moving on, and the tap reaches the page', async () => {
  // The reader should see what the tap did before going on, so the walkthrough
  // stays on the step: the hand becomes the arrow, the number becomes a check.
  const w = realm('<button data-at="go">Go</button><p data-at="after">after</p>');
  let pressed = 0;
  w.document.querySelector('[data-at="go"]').addEventListener('click', () => pressed++);
  w.Look.start([{ at: 'go', tap: true, say: 'tap it' }, { at: 'after', say: 'and here' }]);
  await wait(30);
  assert.equal(said(w), 'tap it');
  assert.ok(card(w).querySelector('[data-where]'), 'a do step shows the hand where the forward arrow would be');
  assert.equal(card(w).querySelector('[aria-label="Next"]'), null, 'and no arrow to tap past the action');
  assert.equal(card(w).querySelector('[aria-label="Skip to step 2"]')?.dataset.go, '1', 'skipping is offered, and named');
  w.document.querySelector('[data-at="go"]').click();
  await wait(250);
  assert.equal(pressed, 1, 'the page saw the tap');
  assert.equal(said(w), 'tap it', 'the walkthrough stays on the step');
  assert.equal(card(w).querySelector('[data-where]'), null, 'the hand is gone');
  assert.ok(card(w).querySelector('[aria-label="Next"]'), 'and the arrow is there');
  assert.equal(card(w).querySelector('[aria-label^="Skip"]'), null, 'with nothing left to skip');
  assert.ok(card(w).querySelector('[data-mark] i.ph-check'), 'the step is checked off');
  card(w).querySelector('[aria-label="Next"]').click();
  await wait(30);
  assert.equal(said(w), 'and here');
  assert.match(card(w).textContent, /2 of 2/);
});

test('a control that cancels its touches, as the launcher does, has its tap read from the touch', async () => {
  const w = realm('<div data-at="go" role="button">Go</div>');
  const el = w.document.querySelector('[data-at="go"]');
  el.addEventListener('touchstart', (e) => e.preventDefault());
  const touch = (type, x) => {
    const e = new w.Event(type, { bubbles: true, cancelable: true }), at = { clientX: x, clientY: 5 };
    Object.defineProperties(e, { changedTouches: { value: [at] }, touches: { value: type === 'touchstart' ? [at] : [] } });
    el.dispatchEvent(e);
  };
  w.Look.start([{ at: 'go', tap: true, say: 'tap it' }, { say: 'and on' }]);
  await wait(30);
  touch('touchstart', 5); touch('touchend', 60);
  assert.ok(card(w).querySelector('[data-where]'), 'a drag is no tap');
  touch('touchstart', 5); touch('touchend', 6);
  assert.equal(card(w).querySelector('[data-where]'), null, 'no click came, and the step is done');
});

test('tapping the hand before the step is done gets a short tip and a ping from the target', async () => {
  const w = realm('<button data-at="go" aria-label="Elements">E</button><p data-at="after">after</p>');
  const moved = [];
  w.Element.prototype.animate = function (frames) {
    const k = this.getAttribute('data-look');
    if (k && frames.length >= 3) moved.push(k);
    return { cancel() {} };
  };
  w.Look.start([{ at: 'go', tap: true, say: 'open it' }, { at: 'after', say: 'then here' }]);
  await wait(30);
  assert.equal(w.document.querySelector('[data-look="tip"]'), null);
  card(w).querySelector('[data-where]').click();
  const tip = w.document.querySelector('[data-look="tip"]');
  assert.ok(tip, 'the hand answers');
  assert.equal(tip.textContent, 'Complete the action first.');
  await wait(520);   // after the scroll that brings an off-screen target back, which this realm reports every target as
  assert.deepEqual([...new Set(moved)], ['halo'], 'and the ring sends out one ping, on the page');
  assert.equal(said(w), 'open it', 'and the walkthrough stays put');
  w.document.querySelector('[data-at="go"]').click();
  await wait(30);
  assert.equal(w.document.querySelector('[data-look="tip"]'), null, 'doing the step takes the tip down');
});

test('a single tap link is unlocked by its tap and finished by Done; with nothing to say it just ends', async () => {
  let w = realm('<button data-at="go">Go</button>');
  w.Look.start([{ at: 'go', tap: true, say: 'tap it' }]);
  await wait(30);
  w.document.querySelector('[data-at="go"]').click();
  await wait(30);
  const done = card(w).querySelector('[aria-label="Done"]');
  assert.ok(done, 'Done appears once tapped');
  done.click();
  await wait(30);
  assert.equal(w.document.querySelector('[data-look]'), null);
  w = realm('<button data-at="go">Go</button>');
  w.Look.start([{ at: 'go', tap: true }]);
  await wait(30);
  w.document.querySelector('[data-at="go"]').click();
  await wait(30);
  assert.equal(w.document.querySelector('[data-look]'), null, 'no dock to unlock, so the marker goes');
});

test('a single look ends on Done in place of the ✕; a walkthrough keeps its ✕', async () => {
  let w = realm('<p data-at="a">a</p>');
  w.Look.start([{ at: 'a', say: 'look here' }]);
  await wait(30);
  const done = card(w).querySelector('[aria-label="Done"]');
  assert.ok(done, 'a single card offers Done');
  assert.equal(card(w).querySelector('[aria-label="Close"]'), null, 'and no ✕ beside it');
  done.click();
  await wait(30);
  assert.equal(w.document.querySelector('[data-look]'), null, 'Done takes the marker down');
  w = realm('<p data-at="a">a</p><p data-at="b">b</p>');
  w.Look.start([{ at: 'a', say: 'first' }, { at: 'b', say: 'second' }]);
  await wait(30);
  assert.ok(card(w).querySelector('[aria-label="Close"]'), 'a walkthrough can still be left midway');
});

test('the note check is grey until the field has text', async () => {
  const w = realm('<p data-at="a">a</p>');
  w.Look.start([{ at: 'a', say: 'look here' }]);
  await wait(30);
  const add = card(w).querySelector('[data-add]'), field = card(w).querySelector('[data-draft]');
  assert.equal(add.getAttribute('aria-disabled'), 'true', 'empty: grey, nothing to add');
  field.value = 'A note';
  field.dispatchEvent(new w.Event('input', { bubbles: true }));
  assert.equal(add.getAttribute('aria-disabled'), 'false', 'typed: green, it will act');
  field.value = '  ';
  field.dispatchEvent(new w.Event('input', { bubbles: true }));
  assert.equal(add.getAttribute('aria-disabled'), 'true', 'spaces alone are nothing to add');
});

test('Next, Back and Done move through a walkthrough, and Done takes everything down', async () => {
  const w = realm('<p data-at="a">a</p><p data-at="b">b</p>');
  w.Look.start([{ at: 'a', say: 'first' }, { at: 'b', say: 'second' }]);
  await wait(30);
  card(w).querySelector('[data-go="1"]').click();
  await wait(30);
  assert.equal(said(w), 'second');
  card(w).querySelector('[data-go="-1"]').click();
  await wait(30);
  assert.equal(said(w), 'first');
  card(w).querySelector('[data-go="1"]').click();
  await wait(30);
  card(w).querySelector('[data-go="1"]').click();   // Done
  await wait(30);
  assert.equal(w.document.querySelector('[data-look]'), null, 'no marker left behind');
});

// THE READER MAY MOVE THE DOCK. jsdom has no layout, so the dock's box is read
// from its own left and top, 448 by 120, docked at the foot of jsdom's 1024
// by 768 window until it is moved.
test('a drag on the dock\'s body moves it and keeps it from step to step; a press on a control drags nothing', async () => {
  const w = realm('<p data-at="a">a</p><p data-at="b">b</p>');
  w.Look.start([{ at: 'a', say: 'first' }, { at: 'b', say: 'second' }]);
  await wait(30);
  const d = card(w);
  d.getBoundingClientRect = () => {
    const l = parseFloat(d.style.left), t = parseFloat(d.style.top);
    const left = Number.isFinite(l) ? l : 12, top = Number.isFinite(t) ? t : 768 - 12 - 120;
    return { left, top, right: left + 448, bottom: top + 120, width: 448, height: 120 };
  };
  const pointer = (el, type, x, y) => el.dispatchEvent(new w.PointerEvent(type,
    { bubbles: true, clientX: x, clientY: y, pointerId: 1, isPrimary: true, button: 0 }));
  const drag = (el, [x0, y0], [x1, y1]) => {
    pointer(el, 'pointerdown', x0, y0);
    pointer(el, 'pointermove', (x0 + x1) / 2, (y0 + y1) / 2);
    pointer(el, 'pointermove', x1, y1);
    pointer(el, 'pointerup', x1, y1);
  };
  const where = () => [d.style.left, d.style.top];
  assert.equal(d.style.touchAction, 'none', 'a finger on the dock does not scroll the page');

  drag(d.querySelector('[data-say]'), [100, 700], [300, 450]);
  assert.deepEqual(where(), ['212px', '386px'], 'the body drags the dock as far as the pointer went');
  d.querySelector('[data-go="1"]').click();
  await wait(60);
  assert.equal(said(w), 'second');
  assert.deepEqual(where(), ['212px', '386px'], 'and the next step keeps it there');

  const back = d.querySelector('[data-go="-1"]');
  drag(back, [500, 450], [700, 200]);
  back.click();
  await wait(60);
  assert.equal(said(w), 'first', 'a press on a control still acts');
  assert.deepEqual(where(), ['212px', '386px'], 'and drags nothing');

  drag(d.querySelector('[data-say]'), [300, 450], [3000, -900]);
  assert.deepEqual(where(), [`${1024 - 448 - 8}px`, '8px'], 'it stays inside the window');
});

// AN INTRO IS A MESSAGE WITH NOTHING TO POINT AT. A link handed over after a
// change says what changed before it shows where, so the first card has no
// target: no tint, no warning colour, no "not on this page", and the page is
// left where it loaded.
const halo = (w) => w.document.querySelector('[data-look="halo"]');

test('intro= alone is one card with the message, no target, and nothing to warn about', async () => {
  const w = realm('<p data-at="x">Hello</p>', 'intro=' + encodeURIComponent('I added the totals row.'));
  await loaded(w);
  await wait(30);
  assert.equal(said(w), 'I added the totals row.');
  assert.equal(card(w).style.display, '', 'the dock is on screen');
  assert.equal(halo(w).style.display, 'none', 'nothing is tinted');
  assert.doesNotMatch(card(w).style.background, /color-mix/, 'the plain dock, not the miss colour');
  assert.ok(card(w).querySelector('[data-stop]'), 'and it closes');
});

test('one message per card: an intro is the first card\'s message only when that card has none', async () => {
  // The owner's calls, 2026-10-16: the first card shows a place, and a card
  // says one thing, so a bold lead over a second line is gone.
  const w = realm('<p data-at="x">Hello</p><p data-at="y">There</p>',
    'intro=' + encodeURIComponent('Look at the greeting') + '&steps=' +
    encodeURIComponent(JSON.stringify([{ at: 'x' }, { at: 'y', say: 'And here' }])));
  await loaded(w);
  await wait(30);
  assert.equal(said(w), 'Look at the greeting', 'the first step had no message, so the intro is it');
  assert.match(card(w).textContent, /1 of 2/, 'no card of its own');
  assert.equal(halo(w).style.display, 'block', 'and the first card lands');
  assert.equal(card(w).querySelectorAll('p').length, 1, 'one message on the card');
  // A first step with a message of its own keeps it, and the intro goes ahead.
  const two = realm('<p data-at="x">Hello</p>', 'intro=Hi&show=x&say=There');
  await loaded(two);
  await wait(30);
  assert.equal(said(two), 'Hi');
  assert.match(card(two).textContent, /1 of 2/);
});

test('base64 steps read on a page without gh-api.js, UTF-8 intact', async () => {
  // The toss data route ran this kit before the page's boot loaded gh-api.js
  // (2026-10-21), and a tossed page that boots nothing never loads it at all
  // (2026-10-22), so the kit decodes with the platform's own codec.
  const steps = Buffer.from(JSON.stringify([{ at: 'x', say: 'Here · €5 – ✓' }])).toString('base64url');
  const w = realm('<p data-at="x">Hello</p>', 'steps=' + steps, undefined, { gh: false });
  await loaded(w);
  await wait(30);
  assert.equal(said(w), 'Here · €5 – ✓');
  assert.equal(w.Look.encode([{ at: 'x', say: 'Here · €5 – ✓' }]), steps, 'and encodes as Node does');
});

test('a broken walkthrough still shows its intro, then says what broke', async () => {
  const w = realm('<p data-at="x">Hello</p>', 'intro=' + encodeURIComponent('Read me first') + '&walkthrough=absent');
  await loaded(w);
  await wait(30);
  assert.equal(said(w), 'Read me first');
  card(w).querySelector('[aria-label="Next"]').click();
  await wait(30);
  assert.match(said(w), /declares no walkthrough named “absent”/);
});

test('a step with a message and no anchor survives cleaning as a note', async () => {
  const w = realm('<p data-at="a">a</p>');
  w.Look.start([{ say: 'context first' }, { at: 'a', say: 'then here' }, { tap: true }]);
  await wait(30);
  assert.equal(said(w), 'context first');
  assert.match(card(w).textContent, /1 of 2/, 'a step with neither anchor nor message is dropped');
});

// THE HAND SAYS WHAT TO DO, AND THE CARD SAYS HOW TO COME BACK (2026-10-16).
const act = (w) => w.document.querySelector('[data-look="pointer"] [data-act]')?.textContent;

test('the hand carries a label: the step\'s own, else one for the pointer', async () => {
  const w = realm('<button data-at="go">Go</button><button data-at="b">B</button>');
  w.Look.start([{ at: 'go', tap: 'Tap to open the tab', say: 'Open it' }]);
  await wait(30);
  assert.equal(act(w), 'Tap to open the tab');
  w.Look.start([{ at: 'b', tap: true, say: 'Press B' }]);
  await wait(30);
  assert.equal(act(w), 'Click here', 'a mouse clicks');
  const v = realm('<button data-at="b">B</button>', '', undefined, { before(w) { w.matchMedia = (q) => ({ matches: /pointer: coarse/.test(q) }); } });
  v.Look.start([{ at: 'b', tap: true, say: 'Press B' }]);
  await wait(30);
  assert.equal(act(v), 'Tap here', 'a finger taps');
});

test('a tap that opens another page says in the hand\'s label that Back returns here', async () => {
  const w = realm('<a data-at="away" href="/elsewhere.html">Elsewhere</a>' +
                  '<a data-at="tab" href="/x.html" target="_blank">New tab</a>' +
                  '<a data-at="here" href="?view=other">Same page</a>');
  w.Look.start([{ at: 'away', tap: true, say: 'Go there' }]);
  await wait(30);
  assert.match(act(w), /Back returns here$/);
  assert.equal(card(w).querySelectorAll('p').length, 1, 'and not as a second line on the card');
  w.Look.start([{ at: 'tab', tap: true, say: 'Open it' }]);
  await wait(30);
  assert.equal(act(w), 'Opens a new tab');
  w.Look.start([{ at: 'here', tap: true, say: 'Route in place' }]);
  await wait(30);
  assert.match(act(w), /^(Tap|Click) here$/, 'a link that only changes the query stays, as an app routes it in place');
});

test('the braces toggle the walkthrough\'s JSON as a tooltip, not a section of the card', async () => {
  const w = realm('<p data-at="a">a</p><button data-at="b">b</button>',
    'intro=Hi&steps=' + encodeURIComponent(JSON.stringify([{ at: 'a', say: 'one' }, { at: 'b', tap: 'Press', say: 'two' }])));
  await loaded(w);
  await wait(30);
  const tipEl = () => card(w).querySelector('[data-look="spec"]');
  assert.equal(tipEl(), null, 'nothing until asked');
  card(w).querySelector('[data-json]').click();
  assert.equal(tipEl().getAttribute('role'), 'tooltip');
  assert.match(tipEl().style.position, /absolute/, 'floating over the page, so the card keeps its size');
  assert.deepEqual(JSON.parse(tipEl().querySelector('[data-spec]').textContent),
    [{ say: 'Hi' }, { at: 'a', say: 'one' }, { at: 'b', say: 'two', tap: 'Press' }]);
  card(w).querySelector('[data-json]').click();
  assert.equal(tipEl(), null, 'the braces close it again');
});

// THE WALKTHROUGH TRAVELS IN THE ADDRESS (2026-10-17): stops may name their page,
// the position rides as stop=<n>, and nothing is stored, so nothing expires.
const steps3 = encodeURIComponent(JSON.stringify([{ at: 'a', say: 'one' }, { at: 'b', say: 'two' }, { at: 'c', say: 'three' }]));

test('the stop reached rides in the address, reopens there, and ending the walkthrough takes it out', async () => {
  const w = realm('<p data-at="a">a</p><p data-at="b">b</p><p data-at="c">c</p>', 'gh=o/r&steps=' + steps3);
  await loaded(w);
  await wait(30);
  card(w).querySelector('[aria-label="Next"]').click();
  await wait(30);
  assert.equal(said(w), 'two');
  assert.match(w.location.hash, /&stop=2$/);
  assert.match(w.location.hash, /^#gh=o\/r&/, "the page's own keys are left as written, not re-encoded");
  // What a reload or Back does: read the same address again.
  w.Look.fromLocation();
  await wait(30);
  assert.equal(said(w), 'two', 'reopened at the stop, from the address alone');
  card(w).querySelector('[data-stop]').click();
  assert.doesNotMatch(w.location.hash, /stop=/, 'ended, so the next load starts over');
  w.Look.fromLocation();
  await wait(30);
  assert.equal(said(w), 'one');
});

test('a link that names a stop opens there', async () => {
  const w = realm('<p data-at="a">a</p><p data-at="b">b</p><p data-at="c">c</p>', 'steps=' + steps3 + '&stop=3');
  await loaded(w);
  await wait(30);
  assert.equal(said(w), 'three');
});

test('an address splits at the first ! only when a page comes before it', () => {
  const w = realm('');
  const read = (at) => JSON.parse(JSON.stringify(w.Look.fromHash('#steps=' + encodeURIComponent(JSON.stringify([{ at }])))))[0];
  assert.deepEqual(read('pages/branch.html!files'), { at: 'files', say: '', tap: false, page: 'pages/branch.html' });
  assert.deepEqual(read('app/?view=map&tab=showing!text:Toss, data route'),
    { at: 'text:Toss, data route', say: '', tap: false, page: 'app/?view=map&tab=showing' });
  assert.equal(read('text:Really?! that').page, undefined, 'a text: anchor keeps its !');
  assert.equal(read('css:a[href="x/!"]').page, undefined, 'and so does a css: anchor');
  assert.equal(read('plain!name').page, undefined, 'a bare word is not a page');
});

const twoPages = encodeURIComponent(JSON.stringify([{ at: 'test/!a', say: 'here' }, { at: 'pages/other.html!b', say: 'over there' }]));
const readWalkthrough = (href) => {
  const u = new URL(href);
  const h = new URLSearchParams(u.hash.slice(1));
  return { u, stop: h.get('stop'),
    steps: JSON.parse(Buffer.from(h.get('steps').replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString()) };
};

test('Next toward a stop on another page goes there, carrying the walkthrough, the stop and the pin', async () => {
  // The arrows cross pages the way they cross stops (the owner, 2026-10-17).
  const w = realm('<p data-at="a">a</p>', 'steps=' + twoPages, 'https://localhost/test/?use=abc123');
  await loaded(w);
  await wait(30);
  assert.equal(said(w), 'here');
  assert.equal(halo(w).style.display, 'block', 'test/ is this page, so the first stop lands');
  let went = '';
  w.Look.leave = (href) => { went = href; };
  card(w).querySelector('[aria-label="Next"]').click();
  assert.ok(went, 'one tap, no Go card in between');
  const { u, stop, steps } = readWalkthrough(went);
  assert.equal(u.pathname, '/pages/other.html');
  assert.equal(u.searchParams.get('use'), 'abc123', 'the pin rides along, so the next page runs the same code');
  assert.equal(stop, '2');
  assert.deepEqual(steps, [{ at: 'test/!a', say: 'here' }, { at: 'pages/other.html!b', say: 'over there' }],
    'all of the walkthrough, so Back works there too');
});

// THE TOSS RENDERER'S TOP MODE HIDES ITS OWN KEYS: any URLSearchParams holding
// `top` answers as if `top` and the address key were absent (topParamsShim in
// pages/toss-render.html), a stand-in for which is installed here. Read through
// it, every tossed page was this page, and a stop on another was walked here
// (measured on the live site, 2026-10-22).
function tossTopShim(w) {
  const S = w.URLSearchParams, SP = S.prototype, g = SP.get, h = SP.has, en = SP.entries;
  const hid = (k) => k === 'top' || k === 'gh';
  const mine = (t) => h.call(t, 'top');
  const clean = (t) => { const c = new S(); for (const [k, v] of en.call(t)) if (!hid(k)) c.append(k, v); return c; };
  SP.get = function (k) { return mine(this) && hid(k) ? null : g.call(this, k); };
  SP.has = function (k) { return mine(this) && hid(k) ? false : h.call(this, k); };
  SP.entries = function () { return mine(this) ? en.call(clean(this)) : en.call(this); };
  SP[Symbol.iterator] = SP.entries;
}

test('a stop on another tossed page is another page, though top mode hides the address', async () => {
  const T = 'pages/toss-render.html?top&gh=o/r@main:';
  const steps = encodeURIComponent(JSON.stringify([{ at: T + 'a.html!a', say: 'here' }, { at: T + 'b.html!b', say: 'over there' }]));
  const w = realm('<p data-at="a">a</p>', 'steps=' + steps, 'https://localhost/' + T + 'a.html', { before: tossTopShim });
  await loaded(w);
  await wait(30);
  assert.equal(said(w), 'here');
  assert.equal(halo(w).style.display, 'block', 'a.html is this page, so the first stop lands');
  let went = '';
  w.Look.leave = (href) => { went = href; };
  card(w).querySelector('[aria-label="Next"]').click();
  assert.ok(went, 'b.html is another page, so Next leaves for it');
  const { u, stop } = readWalkthrough(went);
  assert.match(decodeURIComponent(u.search), /[?&]gh=o\/r@main:b\.html(&|$)/);
  assert.equal(stop, '2');
});

test('a page that rewrites its fragment as it boots keeps the walkthrough the link asked for', async () => {
  const steps = encodeURIComponent(JSON.stringify([{ at: 'a', say: 'here' }, { at: 'b', say: 'and here' }]));
  const w = realm('<p data-at="a">a</p><p data-at="b">b</p>', 'tab=drs&steps=' + steps + '&stop=2');
  w.history.replaceState(null, '', '/test/#tab=drs&sec=135');   // the page's own boot, as Budget bills does it
  await loaded(w);
  await wait(30);
  assert.equal(said(w), 'and here', 'the walkthrough starts, at the stop the link named');
});

// A STOP AT ANOTHER ADDRESS ON THIS PAGE'S PATH IS OFFERED TO THE PAGE FIRST
// (the owner, 2026-12-01: each call in a Calls walkthrough reloaded the app).
const twoCalls = encodeURIComponent(JSON.stringify([
  { at: 'test/?call=a!', say: 'call a' }, { at: 'test/?call=b!', say: 'call b' }]));
test('a page that routes in place takes a stop on its own path, and nothing reloads', async () => {
  const w = realm('<p>calls</p>', 'steps=' + twoCalls, 'https://localhost/test/?call=a');
  await loaded(w);
  await wait(30);
  let went = '', offered = '';
  w.Look.leave = (href) => { went = href; };
  w.addEventListener('look:route', (e) => { offered = e.detail.href; e.preventDefault(); w.history.pushState(null, '', e.detail.href); });
  card(w).querySelector('[aria-label="Next"]').click();
  await wait(30);
  assert.equal(went, '', 'not left');
  assert.equal(new URL(offered).search, '?call=b');
  assert.equal(said(w), 'call b');
});
test('a page that does not take the offer is left as before', async () => {
  const w = realm('<p>calls</p>', 'steps=' + twoCalls, 'https://localhost/test/?call=a');
  await loaded(w);
  await wait(30);
  let went = '';
  w.Look.leave = (href) => { went = href; };
  card(w).querySelector('[aria-label="Next"]').click();
  assert.equal(new URL(went).search, '?call=b');
});

test('on the far page, Back goes to the stop before it', async () => {
  const w = realm('<p data-at="b">b</p>', 'steps=' + twoPages + '&stop=2', 'https://localhost/pages/other.html');
  await loaded(w);
  await wait(30);
  assert.equal(said(w), 'over there');
  let went = '';
  w.Look.leave = (href) => { went = href; };
  card(w).querySelector('[aria-label="Back"]').click();
  const { u, stop } = readWalkthrough(went);
  assert.equal(u.pathname, '/test/');
  assert.equal(stop, '1');
});

// TAP AS DIRECTED AND THE PANEL JUST UPDATES (the owner, 2026-10-17): a tap
// that takes the page somewhere moves the walkthrough on by itself, and Back undoes
// the move, whether the dock's or the browser's.
const routed = encodeURIComponent(JSON.stringify([
  { at: 'go', tap: true, say: 'Open the tab' }, { at: 'b', say: 'In the tab' }]));
function routingRealm(how) {
  const w = realm('<button data-at="go">Tab</button><p data-at="b">b</p>', 'steps=' + routed);
  w.document.querySelector('[data-at="go"]').addEventListener('click', () => {
    w.history[how](null, '', '/test/?tab=b' + w.location.hash);     // the app routing in place
  });
  return w;
}

test('a tap that routes in place moves the walkthrough on by itself, staying in this page', async () => {
  const w = routingRealm('pushState');
  await loaded(w);
  await wait(30);
  let went = '';
  w.Look.leave = (href) => { went = href; };
  w.document.querySelector('[data-at="go"]').click();
  await wait(80);
  assert.equal(said(w), 'In the tab', 'no Next to press');
  assert.equal(went, '', 'and not sent away');
  assert.match(w.location.search, /tab=b/);
});

test('Back over a tap that pushed a route goes back in history, and the walkthrough follows', async () => {
  const w = routingRealm('pushState');
  await loaded(w);
  await wait(30);
  w.document.querySelector('[data-at="go"]').click();
  await wait(80);
  assert.equal(said(w), 'In the tab');
  card(w).querySelector('[aria-label="Back"]').click();
  await wait(120);
  assert.equal(w.location.search, '', 'the route the tap left from');
  assert.equal(said(w), 'Open the tab', 'and the tap\'s stop, ready to tap again');
});

test('the browser\'s Back after a routing tap takes the walkthrough back too', async () => {
  const w = routingRealm('pushState');
  await loaded(w);
  await wait(30);
  w.document.querySelector('[data-at="go"]').click();
  await wait(80);
  w.history.back();
  await wait(120);
  assert.equal(said(w), 'Open the tab');
});

test('Back over a tap that replaced the route loads the address the tap left from', async () => {
  const w = routingRealm('replaceState');
  await loaded(w);
  await wait(30);
  w.document.querySelector('[data-at="go"]').click();
  await wait(80);
  assert.equal(said(w), 'In the tab');
  let went = '';
  w.Look.leave = (href) => { went = href; };
  card(w).querySelector('[aria-label="Back"]').click();
  const u = new URL(went);
  assert.equal(u.pathname + u.search, '/test/', 'no history entry to undo, so the old address itself');
  assert.equal(new URLSearchParams(u.hash.slice(1)).get('stop'), '1', 'at the tap\'s stop');
});

test('a tapped link carries an unaddressed next stop, and stamps the stops before it with this page', async () => {
  const walkthrough = encodeURIComponent(JSON.stringify([{ at: 'go', tap: true, say: 'Open it' }, { at: 'x', say: 'Arrived' }]));
  const w = realm('<a data-at="go" href="/pages/other.html">Other</a>', 'steps=' + walkthrough);
  await loaded(w);
  await wait(30);
  const a = w.document.querySelector('[data-at="go"]');
  let seen = '';
  a.addEventListener('click', (e) => { seen = a.getAttribute('href'); e.preventDefault(); });
  a.click();
  const { u, stop, steps } = readWalkthrough(seen);
  assert.equal(u.pathname, '/pages/other.html');
  assert.equal(stop, '2', 'the next page opens at the next stop');
  assert.deepEqual(steps, [{ at: 'test/!go', say: 'Open it', tap: true }, { at: 'x', say: 'Arrived' }],
    'the tap\'s stop now names this page, so Back there comes back here; the next stop is taken to be there');
});

test('a link that opens at a stop on another page offers Go, and leaves the address at the stop seen here', async () => {
  const w = realm('<p data-at="a">a</p>', 'steps=' + twoPages + '&stop=2');
  await loaded(w);
  await wait(30);
  assert.equal(said(w), 'over there', 'one line, the stop\'s own');
  const go = card(w).querySelector('[data-go-page]');
  assert.ok(go, 'Go, where Next would be');
  assert.equal(readWalkthrough(go.href).u.pathname, '/pages/other.html');
  assert.match(w.location.hash, /stop=2$/, 'the stop the link named, unchanged: nothing on this page was seen yet');
});

test('a tapped link to the next stop\'s page carries the walkthrough; any other link is left alone', async () => {
  const walkthrough = (next) => encodeURIComponent(JSON.stringify([{ at: 'go', tap: true, say: 'Open it' }, { at: next, say: 'Arrived' }]));
  const w = realm('<a data-at="go" href="/pages/other.html">Other</a>', 'steps=' + walkthrough('pages/other.html!x'));
  await loaded(w);
  await wait(30);
  assert.equal(act(w), 'Click to open', 'the walkthrough goes along, so there is no Back to mention');
  const a = w.document.querySelector('[data-at="go"]');
  let seen = '';
  a.addEventListener('click', (e) => { seen = a.getAttribute('href'); e.preventDefault(); });
  a.click();
  assert.match(seen, /^https:\/\/localhost\/pages\/other\.html#steps=[\w-]+&stop=2$/, 'carried at the moment of the tap');
  await wait(10);
  assert.equal(a.getAttribute('href'), '/pages/other.html', 'and put back after');
  const v = realm('<a data-at="go" href="/pages/else.html">Else</a>', 'steps=' + walkthrough('pages/other.html!x'));
  await loaded(v);
  await wait(30);
  assert.match(act(v), /Back returns here$/, 'a link elsewhere does not carry, so the label says how to come back');
  const b = v.document.querySelector('[data-at="go"]');
  let kept = '';
  b.addEventListener('click', (e) => { kept = b.getAttribute('href'); e.preventDefault(); });
  b.click();
  assert.equal(kept, '/pages/else.html');
});

test('a missing target after a tap that was done names the target, not the tap', async () => {
  const w = realm('<button data-at="go">Go</button>');
  w.Look.start([{ at: 'go', tap: true, say: 'Press' }, { at: 'gone', say: 'unused' }], { wait: 60, search: 0 });
  await wait(30);
  w.document.querySelector('[data-at="go"]').click();
  await wait(30);
  card(w).querySelector('[aria-label="Next"]').click();
  await wait(150);
  assert.match(said(w), /^This step didn't work: the walkthrough couldn't find the gone\.$/);
});

test('the mark is a fixed highlighter yellow, not the theme\'s warning colour', async () => {
  // daisyUI's light theme makes --color-warning an amber, which tinted to 30%
  // read as peach on the app (2026-10-16).
  const w = realm('<p data-at="a">a</p>');
  w.Look.start([{ at: 'a', say: 'here' }]);
  await wait(30);
  const { border, backgroundColor } = w.document.querySelector('[data-look="halo"]').style;
  assert.equal(border, '3px solid rgb(250, 204, 21)');
  assert.equal(backgroundColor, 'color-mix(in oklab, rgb(253, 224, 71) 30%, transparent)');
});

test('Escape takes the marker down', async () => {
  const w = realm('<p data-at="a">a</p>');
  w.Look.start([{ at: 'a', say: 'x' }]);
  await wait(30);
  w.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape' }));
  assert.equal(w.document.querySelector('[data-look]'), null);
});

// EVERY STEP ONE TAP AWAY, AND A NOTE ON ANY OF THEM (the owner, 2026-10-22).
const three = [{ at: 'a', say: 'First' }, { at: 'b', say: 'Second' }, { at: 'c', say: 'Third' }];
const threeBody = '<p data-at="a">Alpha</p><p data-at="b">Beta</p><p data-at="c">Gamma</p>';

test('the dock\'s counter opens every step as a list, and a row goes to its step', async () => {
  const w = realm(threeBody);
  w.Look.start(three);
  await wait(30);
  card(w).querySelector('[data-list]').click();
  const rows = [...w.document.querySelectorAll('[data-look="steps"] [data-jump]')];
  assert.deepEqual(rows.map(b => b.textContent), ['1First', '2Second', '3Third']);
  assert.equal(rows[0].getAttribute('aria-current'), 'step', 'the current step is marked');
  rows[2].click();
  await wait(30);
  assert.equal(said(w), 'Third');
  assert.equal(w.document.querySelector('[data-look="steps"]'), null, 'the list closes on the jump');
});

// ONE ROW OR THE WHOLE PANEL (the owner, 2026-10-23): chosen in the number's
// list, kept from step to step, opened by typing and folded again when the
// field is left empty.
const folded = (w) => card(w).hasAttribute('data-folded');
// The counter opens the list here, since without layout the number reads its
// target as out of sight and offers the way back instead.
const fold = async (w) => {
  card(w).querySelector('[data-list]').click();
  w.document.querySelector('[data-look="steps"] [data-fold]').click();
  await wait(10);
};

test('the number\'s list folds the dock to one row, keeps it folded from step to step, and opens it again', async () => {
  const w = realm(threeBody);
  w.Look.start(three);
  await wait(30);
  card(w).querySelector('[data-list]').click();
  const row = w.document.querySelector('[data-look="steps"] [data-fold]');
  assert.equal(row.textContent, 'Fold to one row');
  row.click();
  assert.ok(folded(w), 'one row');
  assert.equal(w.document.querySelector('[data-look="steps"]'), null, 'the list closes on the choice');
  const field = card(w).querySelector('[data-draft]');
  assert.ok(field.parentElement.contains(card(w).querySelector('[data-mark]')), 'the number sits beside the field');
  assert.equal(field.placeholder, 'First', 'the message stands in the empty field');
  assert.equal(card(w).querySelector('[data-say]').parentElement.style.display, 'none', 'the message line is hidden');
  w.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'ArrowRight' }));
  await wait(30);
  assert.ok(folded(w), 'the next step stays folded');
  assert.equal(card(w).querySelector('[data-draft]').placeholder, 'Second');
  card(w).querySelector('[data-list]').click();
  const back = w.document.querySelector('[data-look="steps"] [data-fold]');
  assert.equal(back.textContent, 'Open the panel');
  back.click();
  assert.ok(!folded(w), 'the whole panel again');
  assert.equal(card(w).querySelector('[data-draft]').placeholder, 'Add a note');
});

test('typing opens a folded dock, and it folds again only when the field is left empty', async () => {
  const w = realm(threeBody);
  w.Look.start(three);
  await wait(30);
  await fold(w);
  const field = card(w).querySelector('[data-draft]');
  field.focus();
  assert.ok(!folded(w), 'open while the field has focus');
  assert.equal(field.placeholder, 'Add a note');
  field.blur();
  await wait(10);
  assert.ok(folded(w), 'left empty, it folds');
  field.focus();
  field.value = 'Half a thought';
  field.dispatchEvent(new w.Event('input', { bubbles: true }));
  field.blur();
  await wait(10);
  assert.ok(!folded(w), 'left with words in it, it stays open');
});

test('a folded walkthrough opens on a step whose target is missing', async () => {
  const w = realm('<p data-at="a">Alpha</p>');
  w.Look.start([{ at: 'a', say: 'First' }, { at: 'gone', say: 'Second' }], { wait: 0, search: 0 });
  await wait(30);
  await fold(w);
  assert.ok(folded(w));
  w.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'ArrowRight' }));
  await wait(60);
  assert.match(said(w), /^This step didn't work/);
  assert.ok(!folded(w), 'the miss is shown whole');
});

test('a page can drive a walkthrough as its chooser: marks, a folded start, go and look:step', async () => {
  const w = realm(threeBody);
  const seen = [];
  w.addEventListener('look:step', (e) => seen.push(e.detail.i));
  w.Look.start(three.map((s, j) => ({ ...s, mark: 'ABC'[j] })), { folded: true });
  await wait(30);
  assert.ok(folded(w), 'folded from the start');
  // Without layout the dock's number reads its target as out of sight and
  // shows the way back, so the mark is read from the target's badge.
  const badge = () => w.document.querySelector('[data-look="num"]').textContent;
  assert.equal(badge(), 'A', 'the mark stands for the number');
  w.Look.go(2);
  await wait(30);
  assert.equal(said(w), 'Third');
  assert.equal(badge(), 'C');
  assert.ok(folded(w), 'and stays folded');
  assert.deepEqual(seen, [0, 2], 'the page hears each step drawn');
  card(w).querySelector('[data-list]').click();
  assert.deepEqual([...w.document.querySelectorAll('[data-look="steps"] [data-jump]')].map(b => b.textContent),
    ['AFirst', 'BSecond', 'CThird']);
});

test('note steps fold as well, their message standing in the field, with nothing drawn on the page', async () => {
  const w = realm(threeBody);
  w.Look.start([{ say: 'Columns', mark: 'A' }, { say: 'Lines', mark: 'B' }], { folded: true });
  await wait(30);
  assert.ok(folded(w));
  assert.equal(card(w).querySelector('[data-draft]').placeholder, 'Columns');
  assert.equal(w.document.querySelector('[data-look="halo"]').style.display, 'none', 'no tint on the page');
  assert.equal(w.document.querySelector('[data-look="num"]').style.display, 'none', 'and no badge');
});

test('a note is kept as a draft per walkthrough, follows it when a page is stamped in, and can be removed', async () => {
  const w = realm(threeBody);
  w.Look.start(three);
  await wait(30);
  const area = card(w).querySelector('[data-draft]');
  area.value = 'Is this the right label?';
  area.dispatchEvent(new w.Event('input'));
  card(w).querySelector('[data-add]').click();
  const key = Object.keys(w.localStorage).find(k => k.startsWith('look:notes:'));
  const kept = JSON.parse(w.localStorage.getItem(key));
  assert.equal(kept.length, 1);
  assert.equal(kept[0].text, 'Is this the right label?');
  assert.equal(kept[0].step, 0);
  assert.equal(kept[0].quote, 'Alpha', 'the marked words, short enough to quote');
  assert.match(kept[0].where, /step 1 of 3: "First"/);
  assert.match(card(w).querySelector('[data-send]').textContent, /Send 1/);
  // The same walkthrough with a page stamped into its first stop, as a carried
  // tap leaves it, reads the same drafts.
  w.Look.start([{ ...three[0], at: 'test/!a' }, three[1], three[2]]);
  await wait(30);
  assert.equal(card(w).querySelectorAll('[data-drop]').length, 1, 'the draft is shown on its step');
  card(w).querySelector('[data-drop]').click();
  assert.equal(w.localStorage.getItem(key), null, 'removing the last draft clears its key');
  assert.equal(card(w).querySelector('[data-send]'), null);
});

test('Send appends each draft as a note about the file its step shows, then lets the draft go', async () => {
  const at = 'https://mehrlander.github.io/web-tools/pages/toss-render.html?top&gh=o/r@main:pages/a.html';
  const w = realm(threeBody, '', at);
  const appended = [];
  let writes = 0;
  w.TOKEN = 't0ken';
  w.GH = function GH(conf) { this.repo = conf.repo; this.ref = conf.ref; };
  w.RepoAddress = {};
  w.Notes = {
    author: async () => 'reader',
    make: (n) => ({ id: 'n1', ...n }),
    append: async (reg, list) => { writes++; for (const n of list) appended.push({ repo: reg.repo, ref: reg.ref, ...n }); },
  };
  w.Look.start(three);
  await wait(30);
  card(w).querySelector('[data-draft]').value = 'Rename this';
  card(w).querySelector('[data-add]').click();
  card(w).querySelector('[data-go="1"]').click();
  await wait(30);
  card(w).querySelector('[data-draft]').value = 'And this';
  card(w).querySelector('[data-add]').click();
  card(w).querySelector('[data-send]').click();
  await wait(30);
  assert.equal(writes, 1, 'every draft in one write');
  assert.equal(appended.length, 2);
  const n = appended[0];
  assert.equal(n.repo, 'mehrlander/web-tools-private', 'the estate\'s notes store, on main');
  assert.equal(n.ref, 'main');
  assert.equal(n.about, 'o/r:pages/a.html', 'about the file the toss shows, not the renderer');
  assert.equal(n.author, 'reader');
  assert.deepEqual(JSON.parse(JSON.stringify(n.anchor)), { exact: 'Alpha' });
  assert.match(n.text, /^Rename this\n\nWritten on walkthrough step 1 of 3: "First"$/);
  assert.equal(Object.keys(w.localStorage).filter(k => k.startsWith('look:notes:')).length, 0, 'the draft is let go');
  assert.match(appended[1].text, /^And this\n\nWritten on walkthrough step 2 of 3: "Second"$/);
  assert.match(card(w).querySelector('[data-status]').textContent, /Sent 2 notes\./);
});

test('Enter adds the note, and Escape in it leaves the field, not the walkthrough', async () => {
  const w = realm(threeBody);
  w.Look.start(three);
  await wait(30);
  const field = card(w).querySelector('[data-draft]');
  field.value = 'Typed, then Enter';
  field.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  assert.equal(card(w).querySelectorAll('[data-drop]').length, 1, 'Enter added it');
  card(w).querySelector('[data-draft]').dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.ok(card(w), 'the walkthrough is still up');
});

test('the step list shows each step\'s drafted notes as text under its row', async () => {
  const w = realm(threeBody);
  w.Look.start(three);
  await wait(30);
  const field = card(w).querySelector('[data-draft]');
  field.value = 'A remark on the first';
  card(w).querySelector('[data-add]').click();
  card(w).querySelector('[data-list]').click();
  const list = w.document.querySelector('[data-look="steps"]');
  assert.match(list.textContent, /1FirstA remark on the first2Second/);
});

test('an anchor is a data-at name first, then an id, then words or a selector', () => {
  const w = realm(
    '<p id="dup">by id</p><p data-at="dup">by name</p>' +
    '<p hidden data-at="twice">hidden copy</p><p data-at="twice">shown copy</p>' +
    '<div class="bar"><span>Ignore</span><button>Export</button></div>' +
    '<p>Mixed Case Words</p>' +
    '<p>save all</p><div><button>Save all</button></div>');
  const { find } = w.Look;
  assert.equal(find('dup').textContent, 'by name', 'data-at wins over an id of the same name');
  assert.equal(find('twice').textContent, 'shown copy', 'a visible match is preferred');
  assert.equal(find('text:Export').tagName, 'BUTTON', 'the smallest element with exactly those words');
  assert.equal(find('text:mixed case words').tagName, 'P', 'case is a fallback, not the first try');
  assert.equal(find('text:Save all').tagName, 'BUTTON', 'the words as written before a match in another case, and the button before the box that holds only it');
  assert.equal(find('css:.bar button').textContent, 'Export');
  assert.equal(find('css:[[nonsense'), null, 'a bad selector is a miss, not a throw');
  assert.equal(find(''), null);
});

test('every fragment form reads to the same cleaned steps', () => {
  const w = realm(
    '<script type="application/json" id="look-walkthroughs">' +
    '{"tour":[{"at":"a","say":"one","tap":1,"extra":"dropped"},{"at":"b"}]}</script>');
  const { encode } = w.Look;
  // The kit's arrays belong to the page's realm; compare them as data.
  const fromHash = (h) => JSON.parse(JSON.stringify(w.Look.fromHash(h)));
  assert.deepEqual(fromHash('#show=a&say=hi'), [{ at: 'a', say: 'hi', tap: false }]);
  assert.deepEqual(fromHash('#tap=a&n=3&tab=x'), [{ at: 'a', say: '', tap: true }],
    'a nonce and a page\'s own keys ride beside it untouched');
  assert.deepEqual(fromHash('#walkthrough=tour'), [{ at: 'a', say: 'one', tap: true }, { at: 'b', say: '', tap: false }]);
  const steps = [{ at: 'café', say: 'Ünïcode & "quotes" + slashes/', tap: true }];
  const carried = fromHash('#steps=' + encode(steps));
  assert.deepEqual(carried, steps, 'base64url carries any text through a URL intact');
  assert.doesNotMatch(encode(steps), /[+/=]/, 'and needs no escaping in one');
  assert.deepEqual(fromHash('#steps=' + encodeURIComponent(JSON.stringify(steps))), steps, 'plain JSON is read too');
  assert.equal(fromHash('#tab=x&gh=o/r'), null, 'a fragment with no look key is not an ask');
  assert.equal(fromHash('#data=o/r@abc:a.md#intro=hi&show=x'), null,
    "a toss shell's fragment carries the page's keys after a nested '#', and they are not the shell's");
});

test('a fragment that cannot be followed becomes a miss the reader sees', () => {
  const w = realm('');
  const { fromHash } = w.Look;
  assert.match(fromHash('#walkthrough=absent')[0].miss, /no walkthrough named .absent./);
  assert.match(fromHash('#steps=!!!')[0].miss, /could not be read/);
  assert.match(fromHash('#steps=' + encodeURIComponent('[{"tap":true}]'))[0].miss, /no steps/,
    'a step with neither an anchor nor a message is nothing to show');
  // Before 2026-10-16 a message with no anchor was dropped too; it is a note now.
  assert.equal(JSON.stringify(fromHash('#steps=' + encodeURIComponent('[{"say":"no anchor"}]'))),
    JSON.stringify([{ at: '', say: 'no anchor', tap: false }]));
});

test('a link is untrusted, so steps are capped and coerced', () => {
  const w = realm('');
  const many = Array.from({ length: 80 }, (_, i) => ({ at: 'a' + i, say: 'x'.repeat(900), tap: 'yes' }));
  const out = w.Look.fromHash('#steps=' + w.Look.encode(many));
  assert.equal(out.length, 50);
  assert.equal(out[0].say.length, 500);
  assert.equal(out[0].tap, true);
});

test('the fragment changing its look keys starts a new run; the page rewriting its own keys does not', async () => {
  const w = realm('<p data-at="a">a</p><p data-at="b">b</p>', 'show=a&say=one&tab=x');
  await loaded(w);
  await wait(30);
  assert.equal(said(w), 'one');
  w.Look.stop();
  w.location.hash = 'show=a&say=one&tab=y';
  await wait(60);
  assert.equal(card(w), null, 'a tab switch is not a second ask');
  w.location.hash = 'show=b&say=two&tab=y';
  await wait(60);
  assert.equal(said(w), 'two');
});

test('a second copy of the kit defers to the first', () => {
  const w = realm('');
  const first = w.Look;
  new w.Function(KIT)();
  assert.equal(w.Look, first);
});

test('arriving scrolls every pane between the target and the page, not only the page', async () => {
  // The browser's scrollIntoView walkthroughs each scroller, which is the point: a
  // target in a pane that is itself out of view must reach the reader.
  // Measured 2026-10-04 through a toss, where the page-only scroll left the
  // target clipped in its pane with the tint drawn over the content below.
  const w = realm('<div id="pane" style="overflow:auto;height:100px"><p data-at="deep">deep</p></div>');
  const calls = [];
  w.Element.prototype.scrollIntoView = function (o) { calls.push([this.getAttribute('data-at'), o.block]); };
  w.Look.start([{ at: 'deep', say: 'here' }]);
  await wait(40);
  assert.deepEqual(calls, [['deep', 'center']]);
});

test('a target scrolled out of its pane takes its mark with it', async () => {
  // The overlay lives on the root, so nothing clips it but this check: without
  // it the tint floats over whatever now occupies the target's old place.
  // Both longhands, since jsdom does not expand the overflow shorthand into
  // overflowX/overflowY the way a browser's computed style does.
  const w = realm('<div id="pane" style="overflow-x:auto;overflow-y:auto"><p data-at="deep">deep</p></div>');
  w.Element.prototype.scrollIntoView = () => {};
  const rect = (top) => () => ({ top, bottom: top + 20, left: 0, right: 100, width: 100, height: 20 });
  const pane = w.document.getElementById('pane'), deep = w.document.querySelector('[data-at="deep"]');
  pane.getBoundingClientRect = () => ({ top: 0, bottom: 100, left: 0, right: 300, width: 300, height: 100 });
  deep.getBoundingClientRect = rect(40);
  w.Look.start([{ at: 'deep', say: 'here' }]);
  await wait(60);
  const halo = w.document.querySelector('[data-look="halo"]');
  assert.equal(halo.style.visibility, '', 'in its pane: marked');
  deep.getBoundingClientRect = rect(400);
  await wait(60);
  assert.equal(halo.style.visibility, 'hidden', 'scrolled out of its pane: unmarked');
  assert.equal(said(w), 'here', 'and the message stays');
});

test('a walkthrough numbers its target and its dock alike, and the number becomes the way back', async () => {
  // The dock does not sit beside its target, so the number is what ties them.
  // Scrolled away, the dock's number turns into an arrow toward the target,
  // and tapping it brings the target back.
  const w = realm('<p data-at="a">a</p><p data-at="b">b</p>');
  const calls = [];
  w.Element.prototype.scrollIntoView = function () { calls.push(this.getAttribute('data-at')); };
  const a = w.document.querySelector('[data-at="a"]');
  a.getBoundingClientRect = () => ({ top: 100, bottom: 120, left: 0, right: 100, width: 100, height: 20 });
  w.Look.start([{ at: 'a', say: 'first' }, { at: 'b', say: 'second' }]);
  await wait(40);
  const mark = card(w).querySelector('[data-mark]');
  assert.equal(w.document.querySelector('[data-look="num"]').textContent, '1');
  assert.equal(mark.textContent, '1');
  a.getBoundingClientRect = () => ({ top: 3000, bottom: 3020, left: 0, right: 100, width: 100, height: 20 });
  await wait(60);
  assert.equal(mark.dataset.away, 'down', 'below the screen: an arrow down');
  assert.ok(mark.querySelector('i.ph-arrow-down'), 'drawn as Phosphor\'s arrow, not a character');
  assert.equal(w.document.querySelector('[data-look="num"]').style.visibility, 'hidden');
  calls.length = 0;
  mark.click();
  assert.deepEqual(calls, ['a'], 'the arrow brings the target back');
  a.getBoundingClientRect = () => ({ top: -300, bottom: -280, left: 0, right: 100, width: 100, height: 20 });
  await wait(60);
  assert.equal(mark.dataset.away, 'up');
  a.getBoundingClientRect = () => ({ top: 100, bottom: 120, left: 0, right: 100, width: 100, height: 20 });
  await wait(60);
  assert.equal(mark.textContent, '1', 'back in view: the number again');
  assert.equal(mark.style.display, 'inline-flex', 'shown as the badge it was styled as, so the number stays centred');
  assert.equal(w.document.querySelector('[data-look="num"]').style.display, 'inline-flex');
});

test('the arrow keys walkthrough, but not while the reader is typing', async () => {
  const w = realm('<input id="field"><p data-at="a">a</p><p data-at="b">b</p>');
  w.Look.start([{ at: 'a', say: 'first' }, { at: 'b', say: 'second' }]);
  await wait(30);
  const key = (k, target = w.document.body) =>
    target.dispatchEvent(new w.KeyboardEvent('keydown', { key: k, bubbles: true }));
  key('ArrowRight');
  await wait(30);
  assert.equal(said(w), 'second');
  key('ArrowRight');
  await wait(30);
  assert.equal(said(w), 'second', 'the last step stays: only Done ends a walkthrough');
  key('ArrowLeft', w.document.getElementById('field'));
  await wait(30);
  assert.equal(said(w), 'second', 'an arrow in a text field is the field\'s');
  key('ArrowLeft');
  await wait(30);
  assert.equal(said(w), 'first');
});

test('a step with a message keeps its tint while the dock is up; a bare landing fades', async () => {
  // The reader may scroll away and back to a step, so its mark has to be there
  // when they return. A landing with nothing to say has no dock to return by.
  const fades = (w) => {
    const seen = [];
    w.Element.prototype.animate = function (frames) {
      if (this.getAttribute('data-look') === 'halo' && frames.some(f => f.opacity === 0)) seen.push(1);
      return { cancel() {} };
    };
    return seen;
  };
  let w = realm('<p data-at="a">a</p>');
  let seen = fades(w);
  w.Look.start([{ at: 'a', say: 'stays' }]);
  await wait(30);
  assert.equal(seen.length, 0);
  w = realm('<p data-at="a">a</p>');
  seen = fades(w);
  w.Look.start([{ at: 'a' }]);
  await wait(30);
  assert.equal(seen.length, 1);
});

test('a page without Phosphor is given its stylesheets once; a page that links them is left alone', async () => {
  // The marker's arrows, close and hand are Phosphor classes, and a class with
  // no stylesheet behind it draws nothing, so a bare page has to be given one.
  const links = (w) => [...w.document.querySelectorAll('link[href*="@phosphor-icons/web"]')].map(l => l.href.split('/src/')[1]);
  let w = realm('<p data-at="a">a</p>');
  w.Look.start([{ at: 'a', say: 'x' }]);
  w.Look.start([{ at: 'a', say: 'again' }]);
  assert.deepEqual(links(w), ['bold/style.css', 'fill/style.css'], 'both weights, and not twice');
  w = realm('<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@phosphor-icons/web@2.1.2/src/bold/style.css">' +
    '<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@phosphor-icons/web@2.1.2/src/fill/style.css"><p data-at="a">a</p>');
  w.Look.start([{ at: 'a', say: 'x' }]);
  assert.equal(links(w).length, 2, 'nothing added beside the page\'s own');
  // A baked page carries Phosphor's rules inline, so no link says so; the
  // glyph its ::before draws does.
  w = realm('<p data-at="a">a</p>', '', undefined, { before(w) {
    const style = w.getComputedStyle;
    w.getComputedStyle = (el, pseudo) => pseudo === '::before' ? { content: '"\ue4f6"' } : style(el);
  } });
  w.Look.start([{ at: 'a', say: 'x' }]);
  assert.deepEqual(links(w), [], 'nor beside rules the page carries inline');
});

test('the layer clips nothing, and a mark at the right edge stays inside the page', async () => {
  // A zero-height layer that clipped sideways drew nothing on an iPhone: the
  // tint and the step's number were gone and only the fixed dock showed. With
  // no clip, the page's width is kept by clamping each mark to it instead.
  // The hand is 30 px wide and its label brings it to 90.
  const w = realm('<button data-at="edge">Edge</button>', '', undefined, { before(w) {
    Object.defineProperty(w.HTMLElement.prototype, 'offsetWidth', { get() { return this.dataset.look === 'pointer' ? 90 : 30; } });
  } });
  const vw = w.innerWidth;
  w.document.querySelector('[data-at="edge"]').getBoundingClientRect =
    () => ({ top: 100, bottom: 130, left: vw - 5, right: vw, width: 5, height: 30 });
  w.Look.start([{ at: 'edge', tap: true, say: 'here' }, { at: 'edge', say: 'again' }]);
  await wait(60);
  const q = (k) => w.document.querySelector(`[data-look="${k}"]`);
  const layer = q('layer');
  assert.equal(layer.style.overflow + layer.style.overflowX + layer.style.overflowY, '', 'no clip on the layer');
  const right = (el) => parseFloat(el.style.left) + parseFloat(el.style.width || el.offsetWidth || 0);
  assert.ok(right(q('halo')) <= vw, `halo ends at ${right(q('halo'))}, inside ${vw}`);
  assert.ok(parseFloat(q('num').style.left) + 24 <= vw, 'the number too');
  assert.equal(parseFloat(q('pointer').style.left), vw - 90, 'and the hand');
  assert.equal(q('pointer').style.flexDirection, 'row-reverse', 'its label on the left, where there is room');
});

test('skipping a do step passes over what its tap would have made, and so does Back', async () => {
  // The demo's Save button exists only while its row is being edited. Leaving
  // the edit undone must not land on the Save step, nor must coming back to
  // it after the edit is finished: neither has anything to point at.
  const w = realm('<p data-at="start">start</p><button data-at="edit">Edit</button><p data-at="end">end</p>');
  w.document.querySelector('[data-at="edit"]').addEventListener('click', () => {
    w.document.body.insertAdjacentHTML('beforeend', '<button data-at="save">Save</button>');
    w.document.querySelector('[data-at="save"]').addEventListener('click', (e) => e.target.remove());
  });
  w.Look.start([{ at: 'start', say: 'start' }, { at: 'edit', tap: true, say: 'edit' },
    { at: 'save', tap: true, say: 'save' }, { at: 'end', say: 'end' }], { wait: 60 });
  await wait(30);
  card(w).querySelector('[data-go="1"]').click();
  await wait(30);
  const skip = card(w).querySelector('[aria-label^="Skip"]');
  assert.equal(skip.getAttribute('aria-label'), 'Skip to step 4', 'past the Save step, which has no target yet');
  skip.click();
  await wait(30);
  assert.equal(said(w), 'end');
  card(w).querySelector('[aria-label="Back"]').click();
  await wait(30);
  assert.equal(said(w), 'edit', 'Back passes over the Save step too');
  w.document.querySelector('[data-at="edit"]').click();
  await wait(30);
  card(w).querySelector('[aria-label="Next"]').click();
  await wait(30);
  assert.equal(said(w), 'save', 'and doing the tap brings the Save step back');
  w.document.querySelector('[data-at="save"]').click();
  await wait(30);
  assert.ok(card(w).querySelector('[data-mark] i.ph-check'), 'a done step whose target went away keeps its check, not a way back');
  card(w).querySelector('[aria-label="Next"]').click();
  await wait(30);
  assert.equal(said(w), 'end');
  card(w).querySelector('[aria-label="Back"]').click();
  await wait(30);
  assert.equal(said(w), 'edit', 'once saved, Back from the end skips the Save step again');
});

test('a target an earlier tap makes, reached by Next, sends the reader back to that tap', async () => {
  // Next from a look step goes one on, since a target may still be
  // rendering; when it is missing for want of a skipped tap, the dock says so.
  const w = realm('<button data-at="edit">Edit</button><p data-at="mid">mid</p>');
  w.document.querySelector('[data-at="edit"]').addEventListener('click', () => {
    if (!w.document.querySelector('[data-at="save"]')) w.document.body.insertAdjacentHTML('beforeend', '<button data-at="save">Save</button>');
  });
  w.Look.start([{ at: 'edit', tap: true, say: 'edit' }, { at: 'mid', say: 'mid' }, { at: 'save', say: 'save' }], { wait: 60 });
  await wait(30);
  card(w).querySelector('[aria-label="Skip to step 2"]').click();
  await wait(30);
  card(w).querySelector('[aria-label="Next"]').click();
  await wait(150);
  assert.equal(said(w), 'This step needs step 1 first.');
  card(w).querySelector('[aria-label="Go to step 1"]').click();
  await wait(30);
  assert.equal(said(w), 'edit');
  w.document.querySelector('[data-at="edit"]').click();
  await wait(30);
  card(w).querySelector('[aria-label="Next"]').click();
  await wait(30);
  assert.equal(said(w), 'mid');
  card(w).querySelector('[aria-label="Next"]').click();
  await wait(30);
  assert.equal(said(w), 'save', 'and from there the walkthrough carries on');
});

test('a missing target with no tap before it is still a wrong name', async () => {
  const w = realm('<p data-at="a">a</p>');
  w.Look.start([{ at: 'a', say: 'one' }, { at: 'nowhere', say: 'two' }], { wait: 60, search: 0 });
  await wait(30);
  card(w).querySelector('[data-go="1"]').click();
  await wait(150);
  assert.match(said(w), /^This step didn't work: the walkthrough couldn't find the nowhere\.$/);
  assert.equal(card(w).querySelector('[aria-label^="Go to step"]'), null);
});

// A LOOK LINK IS A POINTER, NOT A LANDING (owner, 2026-10-16). The tint alone
// was easy to miss, so a look step also wears the ring, pings once it lands,
// pings again when the dock's arrow brings it back, and the dock itself wears
// the marker's yellow rather than the page's grey.
test('a look step rings, pings on landing and on the way back, and the dock wears the yellow', async () => {
  const w = realm('<p data-at="a">a</p><p data-at="b">b</p>');
  const pings = [];
  w.Element.prototype.animate = function (frames) {
    if (this.getAttribute('data-look') === 'halo' && frames.length >= 3) pings.push(Date.now());
    return { cancel() {}, playState: 'finished' };
  };
  w.Look.start([{ at: 'a', say: 'first' }, { at: 'b', say: 'second' }]);
  await wait(520);
  const halo = w.document.querySelector('[data-look="halo"]');
  assert.match(halo.style.border, /3px solid/, 'the ring, thicker than a do step\'s');
  assert.equal(pings.length, 1, 'one ping once it lands');
  const dock = w.document.querySelector('[data-look="dock"]');
  assert.match(dock.getAttribute('style'), /border:\s*var\(--look-dock-edge-w,\s*2px\) solid var\(--look-dock-edge,\s*#facc15\)/, 'the dock in the marker\'s yellow, unless a FAB lends it its edge');
  assert.doesNotMatch(dock.style.cssText, /NaN/, 'and its style survived being assembled');
  const a = w.document.querySelector('[data-at="a"]');
  a.getBoundingClientRect = () => ({ top: 3000, bottom: 3020, left: 0, right: 100, width: 100, height: 20 });
  await wait(60);
  card(w).querySelector('[data-mark]').click();
  await wait(520);
  assert.equal(pings.length, 2, 'and again when the arrow brings it back');
});

test('a target at the end of its pane gets room to clear the dock, taken back when the walkthrough stops', async () => {
  // The Map's Overview > Icons opened its last family under the dock, its pane
  // already scrolled to the end (2026-10-23). jsdom has no layout, so the pane,
  // the target and the dock are given the geometry that run measured.
  const rect = (top, height) => ({ top, bottom: top + height, height, left: 20, right: 220, width: 200 });
  const w = realm('<div id="pane" style="overflow-y:auto;padding-bottom:8px"><p>above</p><p data-at="last">last</p></div>',
    '', undefined, { before(w) {
      const at = { last: rect(650, 24), pane: rect(57, 700) };
      w.Element.prototype.getBoundingClientRect = function () {
        if (this.getAttribute('data-look') === 'dock') return rect(630, 150);
        return at[this.id] || at[this.getAttribute('data-at')] || rect(0, 0);
      };
      const pane = w.document.getElementById('pane');
      for (const [k, v] of Object.entries({ scrollHeight: 2000, clientHeight: 700, scrollTop: 1300 }))
        Object.defineProperty(pane, k, { configurable: true, get: () => v });
    } });
  await loaded(w);
  const pane = w.document.getElementById('pane');
  w.Look.start([{ at: 'last', say: 'the last family' }]);
  await wait(30);
  const padded = parseFloat(pane.style.paddingBottom);
  assert.ok(padded > 8 + (674 - 630), `the pane gained room past the dock's top (padding ${pane.style.paddingBottom})`);
  w.Look.stop();
  assert.equal(pane.style.paddingBottom, '8px', 'the pane has its own padding back');
});

test('a target already clear of the dock gets no room', async () => {
  const rect = (top, height) => ({ top, bottom: top + height, height, left: 20, right: 220, width: 200 });
  const w = realm('<div id="pane" style="overflow-y:auto"><p data-at="mid">mid</p></div>', '', undefined, { before(w) {
    w.Element.prototype.getBoundingClientRect = function () {
      if (this.getAttribute('data-look') === 'dock') return rect(630, 150);
      return this.id === 'pane' ? rect(57, 700) : rect(300, 24);
    };
    const pane = w.document.getElementById('pane');
    for (const [k, v] of Object.entries({ scrollHeight: 2000, clientHeight: 700, scrollTop: 0 }))
      Object.defineProperty(pane, k, { configurable: true, get: () => v });
  } });
  await loaded(w);
  w.Look.start([{ at: 'mid', say: 'in the middle' }]);
  await wait(30);
  assert.equal(w.document.getElementById('pane').style.paddingBottom, '');
});

// ── a miss is watched, logged, and can be asked about ─────────────────────

// The console of a realm, as the lines the kit wrote to it.
const lookLines = (w) => {
  const lines = [];
  w.console.info = (...a) => { if (String(a[0]).startsWith('[look]')) lines.push(a.join(' ')); };
  return lines;
};

test('an anchor that renders after the miss is landed on, and the miss message goes', async () => {
  // The app shell on a slow connection: quiet, not busy, and its controls
  // drawn seconds after the dock had already said "Not on this page".
  const w = realm('<main></main>');
  const lines = lookLines(w);
  w.Look.start([{ at: 'late', say: 'found it' }], { wait: 60 });
  await wait(150);
  assert.equal(said(w), 'Looking for the late…', 'the miss is said first, as a search still going');
  assert.equal(card(w).hasAttribute('data-look-failed'), false, 'not yet a failure');
  w.document.querySelector('main').innerHTML = '<p data-at="late">here</p>';
  await wait(500);
  assert.equal(said(w), 'found it', 'and the step lands once the anchor is there');
  assert.equal(w.document.querySelector('[data-look="halo"]').style.display, 'block');
  assert.equal(lines.length, 2, lines.join('\n'));
  assert.match(lines[0], /^\[look\] step 1 of 1: not found after [\d.]+ s, late; the page did not say it was busy; looking for 60 s more$/);
  assert.match(lines[1], /^\[look\] step 1: found [\d.]+ s after the miss, on check \d+; the page drew it late$/);
});

test('a reader who has moved on is not pulled back when the missed anchor turns up', async () => {
  const w = realm('<main><p data-at="b">second</p></main>');
  w.Look.start([{ at: 'late', say: 'first' }, { at: 'b', say: 'second' }], { wait: 60 });
  await wait(150);
  assert.equal(said(w), 'Looking for the late…');
  card(w).querySelector('[data-go]:not([disabled])').click();
  await wait(100);
  assert.equal(said(w), 'second');
  w.document.querySelector('main').insertAdjacentHTML('beforeend', '<p data-at="late">here</p>');
  await wait(500);
  assert.equal(said(w), 'second', 'the watch ended with the step it belonged to');
});

test('a missed anchor offers Look again, and the console where a page has a FAB', async () => {
  const w = realm('<main></main>');
  const lines = lookLines(w);
  w.Look.start([{ at: 'nowhere', say: 'unused' }], { wait: 60, search: 0 });
  await wait(150);
  const again = card(w).querySelector('[data-again]');
  assert.equal(again.getAttribute('aria-label'), 'Look again');
  assert.equal(card(w).querySelector('[data-console]'), null, 'no FAB on the page, so no console to point at');
  again.click();
  await wait(150);
  assert.match(said(w), /^This step didn't work: the walkthrough couldn't find the nowhere\.$/, 'looked again, and said so again');
  assert.ok(lines.some(l => /step 1: asked to look again/.test(l)), lines.join('\n'));

  const v = realm('<main></main><div x-data="fab()"><div data-fab-wrap style="position:absolute"></div></div>');
  let asked = null;
  v.addEventListener('web-tools:open-drawer', (e) => { asked = e.detail; });
  v.Look.start([{ at: 'nowhere', say: 'unused' }], { wait: 60, search: 0 });
  await wait(150);
  card(v).querySelector('[data-console]').click();
  assert.deepEqual({ ...asked }, { console: true }, 'the FAB is asked for its drawer with the console open');
  assert.equal(card(v).querySelector('[data-say]').style.textWrap || '', '', 'the message wraps where it wraps: no balancing');
});

// ── a component is a place ────────────────────────────────────────────────

// jsdom lays nothing out, so every box is 0 by 0. Here an element is as big as
// its data-size says ("120x40"), and 0 by 0 without one or while hidden.
const sized = (w) => {
  w.Element.prototype.getBoundingClientRect = function () {
    const [width, height] = this.closest('[hidden]') ? [0, 0] : (this.getAttribute('data-size') || '0x0').split('x').map(Number);
    return { left: 10, top: 10, right: 10 + width, bottom: 10 + height, width, height };
  };
};
const ringed = (w) => w.document.querySelector('[data-look="halo"]').style.display === 'block';

test('component:<name> lands on the element that mounts it, by the name its x-data opens with', async () => {
  const w = realm(`<div x-data="crumbBarHost()" data-size="300x40" id="host"></div>
    <nav x-data="crumbBar({ items: () => [] })" data-size="200x44" id="bar"></nav>
    <nav x-data=" crumbBar()" data-size="200x44" id="bar2"></nav>`, '', undefined, { before: sized });
  assert.equal(w.Look.find('component:crumbBar').id, 'bar', 'not the host whose name merely starts the same');
  assert.equal(w.Look.find('component:crumbBar#2').id, 'bar2', 'and #2 is the second in the page’s order');
  assert.equal(w.Look.find('component:crumbBar#3'), null);
  assert.equal(w.Look.find('component:nothing'), null);
  w.Look.start([{ at: 'component:crumbBar', say: 'the crumb bar' }], { wait: 60 });
  await wait(120);
  assert.equal(said(w), 'the crumb bar');
  assert.ok(ringed(w));
});

test('a component whose root has no box is ringed by what it draws', () => {
  // The FAB: a root 0 px tall, a full-window layer that takes no pointer, and
  // the launcher inside it, which takes the pointer back as the real one does
  // (pointer-events inherits); plus a nested component whose drawing is its own.
  const w = realm(`<div x-data="fab()">
      <div data-size="1280x800" style="pointer-events:none" id="layer">
        <button data-size="56x56" style="pointer-events:auto" id="launcher">open</button>
      </div>
      <div x-data="pathPicker()" data-size="400x300" id="nested"></div>
    </div>`, '', undefined, { before: sized });
  assert.equal(w.Look.find('component:fab').id, 'launcher');
});

test('a component that draws nothing is opened by the control its root names, or said to be hidden', async () => {
  const body = (opener) => `<button data-at="repo-menu-open" id="open">menu</button>
    <div x-data="repoMenu()" id="menu" ${opener}><ul hidden data-size="180x120" id="list"></ul></div>`;
  const w = realm(body('data-at-open="repo-menu-open"'), '', undefined, { before: sized });
  w.document.getElementById('open').addEventListener('click', () => w.document.getElementById('list').removeAttribute('hidden'));
  w.Look.start([{ at: 'component:repoMenu', say: 'the repo menu' }], { wait: 60 });
  await wait(250);
  assert.equal(said(w), 'the repo menu', 'the opener was clicked and the menu landed on');
  assert.ok(ringed(w));

  const v = realm(body(''), '', undefined, { before: sized });
  v.Look.start([{ at: 'component:repoMenu', say: 'unused' }], { wait: 60, search: 0 });
  await wait(250);
  assert.match(said(v), /^This step didn't work: the walkthrough found the repoMenu component, but it is hidden\.$/, 'mounted, drawing nothing, and no opener declared');
});

test('linkTo writes a look link for the page the reader is on, nested inside a toss', () => {
  const w = realm('<p>x</p>', 'tab=one', 'https://localhost/app/?view=map');
  assert.equal(w.Look.linkTo('component:crumbBar', 'the crumb bar'),
    'https://localhost/app/?view=map#tab=one&show=component%3AcrumbBar&say=the%20crumb%20bar');
  // The shell of a toss, asked for a place in the page it frames: the page's
  // fragment follows the address after %23, its own % and & escaped once more.
  const shell = realm('<p>x</p>', 'gh=o/r@abc:app/index.html?view=map%23show=old',
    'https://localhost/pages/toss-render.html');
  assert.equal(shell.Look.linkTo('component:crumbBar', 'a & b', true),
    'https://localhost/pages/toss-render.html#gh=o/r@abc:app/index.html?view=map%23show=component%253AcrumbBar%26say=a%2520%2526%2520b');
});

test('a region slid off the side of the window is opened before its target is landed on', async () => {
  // The app's sidebar on a phone: laid out in full, a screen's width to the
  // left, with the crumb bar inside it at its full size.
  const w = realm(`<button data-at="sidebar-open" id="open">menu</button>
    <aside data-at-open="sidebar-open" id="side"><nav x-data="crumbBar()" id="bar"></nav></aside>`, '', undefined, { before(w) {
    w.Element.prototype.getBoundingClientRect = function () {
      const side = w.document.getElementById('side');
      const left = this.closest('#side') && !side.hasAttribute('data-in') ? -288 : 0;
      const [width, height] = this.id === 'side' ? [288, 800] : this.id === 'bar' ? [200, 44] : [40, 40];
      return { left, top: 0, right: left + width, bottom: height, width, height };
    };
  } });
  let clicks = 0;
  w.document.getElementById('open').addEventListener('click', () => { clicks++; w.document.getElementById('side').setAttribute('data-in', ''); });
  w.Look.start([{ at: 'component:crumbBar', say: 'the crumb bar' }], { wait: 60 });
  await wait(250);
  assert.equal(clicks, 1, 'the sidebar’s opener was clicked once');
  assert.equal(said(w), 'the crumb bar');
});

test('component:<name> prefers the instance with the most of itself in sight', () => {
  // A strip of three cards, each mounting the component. The strip clips its
  // cards and starts at 300, so the first card overlaps the window (it ends
  // at 300) and none of it shows; the second is the one in view.
  const w = realm(`<div id="strip" style="overflow:hidden" data-left="300">
      <div x-data="viewer()" id="prev" data-left="-500"></div>
      <div x-data="viewer()" id="here" data-left="300"></div>
      <div x-data="viewer()" id="next" data-left="1100"></div>
    </div>`, '', undefined, { before(w) {
    w.Element.prototype.getBoundingClientRect = function () {
      if (!this.hasAttribute('data-left')) return { left: 0, top: 0, right: 1024, bottom: 768, width: 1024, height: 768 };
      const left = Number(this.getAttribute('data-left'));
      return { left, top: 10, right: left + 800, bottom: 410, width: 800, height: 400 };
    };
  } });
  assert.equal(w.Look.find('component:viewer').id, 'here');
  assert.equal(w.Look.find('component:viewer#1').id, 'prev', 'a number still counts in the page’s order');
});

// Where a FAB is on screen, a walkthrough's dock keeps a slot between its
// arrows for it and says so on the root; the FAB's drag out of the slot is the
// way to leave, so the corner ✕ gives way. Without a FAB the ✕ stays.
test('a walkthrough keeps a slot for the FAB between its arrows, in place of the ✕', async () => {
  const w = realm('<div x-data="fab()"><div data-fab-wrap style="position:absolute"></div></div><p id="a">A</p><p id="b">B</p>');
  w.Look.start([{ at: 'a', say: 'one' }, { at: 'b', say: 'two' }], { wait: 0 });
  await wait(30);
  const slot = card(w).querySelector('[data-look-fab-slot]');
  assert.ok(slot, 'the slot is in the dock');
  const row = [...slot.parentElement.children];
  const back = row.find(b => b.getAttribute('aria-label') === 'Back');
  assert.ok(back && row.indexOf(slot) === row.indexOf(back) + 1, 'right after Back');
  assert.equal(card(w).querySelector('[aria-label="Close"]').style.display, 'none', 'the exit gives way to the launcher');
  const next = row.find(b => b.getAttribute('aria-label') === 'Next');
  assert.ok(next, 'Next follows the slot');
  assert.doesNotMatch(next.getAttribute('style'), /background:\s*var\(--color-primary/, 'a bare chevron in the FAB\'s dock, not a solid block');
  assert.doesNotMatch(next.getAttribute('style'), /border-color:\s*var\(--color-base-300/, 'and no outline');
  assert.match(next.getAttribute('style'), /(^|;\s*)color:\s*var\(--color-primary/, 'blue, the way open');
  assert.equal(w.document.documentElement.hasAttribute('data-look-open'), true);
  w.Look.stop();
  assert.equal(w.document.documentElement.hasAttribute('data-look-open'), false, 'the end of the walkthrough says so');
});

test('without a mounted FAB, a walkthrough uses the same chevrons and keeps its exit', async () => {
  const w = realm('<p id="a">A</p><p id="b">B</p>');
  w.Look.start([{ at: 'a', say: 'one' }, { at: 'b', say: 'two' }], { wait: 0 });
  await wait(30);
  assert.equal(card(w).querySelector('[data-look-fab-slot]').style.display, 'none');
  assert.equal(card(w).querySelector('[aria-label="Close"]').style.display, '');
  const next = card(w).querySelector('[aria-label="Next"]');
  assert.match(next.getAttribute('style'), /border:\s*0px/, 'a bare chevron before equipment arrives');
  assert.doesNotMatch(next.getAttribute('style'), /background:\s*var\(--color-primary/, 'no boxed-arrow variant');
  assert.equal(w.document.documentElement.hasAttribute('data-look-open'), false);
});

test('a late FAB attaches and leaves without replacing the focused note or changing the step', async () => {
  const w = realm('<p id="a">A</p><p id="b">B</p>');
  w.Look.start([{ at: 'a', say: 'one' }, { at: 'b', say: 'two' }], { wait: 0 });
  await wait(30);
  const dock = card(w), field = dock.querySelector('[data-draft]');
  const slot = dock.querySelector('[data-look-fab-slot]'), close = dock.querySelector('[aria-label="Close"]');
  field.focus();
  field.value = 'Keep this note';
  field.dispatchEvent(new w.Event('input', { bubbles: true }));
  field.setSelectionRange(2, 7);
  const events = [];
  w.addEventListener('look:slot', () => events.push(w.document.documentElement.hasAttribute('data-look-open')));
  const mount = w.document.createElement('div');
  mount.setAttribute('x-data', 'fab()');
  w.document.body.append(mount);
  await wait(30);
  assert.equal(slot.style.display, 'none', 'empty FAB markup cannot serve the slot');
  assert.equal(close.style.display, '');
  mount.innerHTML = '<div data-fab-wrap hidden></div>';
  await wait(30);
  assert.equal(slot.style.display, 'none', 'an unstyled launcher does not take away the exit');
  mount.firstElementChild.style.position = 'absolute';
  await wait(50);
  assert.equal(slot.style.display, '', 'a tucked launcher can still serve the walkthrough');
  assert.equal(close.style.display, 'none');
  assert.equal(said(w), 'one', 'still the same step');
  assert.equal(card(w), dock, 'still the same panel');
  assert.equal(dock.querySelector('[data-draft]'), field, 'the field is not rebuilt');
  assert.equal(w.document.activeElement, field);
  assert.equal(field.value, 'Keep this note');
  assert.deepEqual([field.selectionStart, field.selectionEnd], [2, 7]);
  assert.deepEqual(events, [true], 'the serving window hears the slot becoming available once');
  mount.remove();
  await wait(50);
  assert.equal(slot.style.display, 'none');
  assert.equal(close.style.display, '', 'the exit returns when the launcher disappears');
  assert.equal(w.document.activeElement, field);
  assert.deepEqual([field.selectionStart, field.selectionEnd], [2, 7]);
  assert.deepEqual(events, [true, false]);
  close.click();
  assert.equal(card(w), null, 'the available exit ends the walkthrough');
});

test('a folded panel releases its hidden FAB slot and reattaches when its note opens', async () => {
  const w = realm('<div x-data="fab()"><div data-fab-wrap style="position:absolute"></div></div><p id="a">A</p><p id="b">B</p>');
  w.Look.start([{ at: 'a', say: 'one' }, { at: 'b', say: 'two' }], { wait: 0, folded: true });
  await wait(30);
  const dock = card(w), field = dock.querySelector('[data-draft]');
  assert.equal(dock.hasAttribute('data-folded'), true);
  assert.equal(w.document.documentElement.hasAttribute('data-look-open'), false, 'the launcher cannot stand in an invisible slot');
  field.focus();
  await wait(30);
  assert.equal(dock.hasAttribute('data-folded'), false);
  assert.equal(w.document.documentElement.hasAttribute('data-look-open'), true);
  assert.equal(w.document.activeElement, field);
});

test('the step list shows a step\'s message as text, never as markup', async () => {
  const w = realm('<p data-at="a">a</p><p data-at="b">b</p>',
    'steps=' + encodeURIComponent(JSON.stringify([{ at: 'a', say: '<b>bold</b> <img src=x>' }, { at: 'b', say: 'Second' }])));
  await loaded(w);
  await wait(30);
  card(w).querySelector('[data-list]').click();
  const list = w.document.querySelector('[data-look="steps"]');
  assert.equal(list.querySelector('b, img'), null, 'no element came out of the message');
  assert.equal(list.querySelector('[data-jump]').textContent, '1<b>bold</b> <img src=x>');
});


test('a legacy file step lands in Toss only for the exact source, without a redirect loop',async()=>{
  const source='owner/repo@abc123:docs/readme.md';
  const w=realm('<h2>File heading</h2>','','https://localhost/pages/toss-render.html#data='+source);
  await loaded(w);
  w.Look.start([{at:'pages/data-view.html?src='+source+'!text:File heading',say:'Same file'}],{link:false});await wait(30);
  assert.equal(card(w).querySelector('[data-go-page]'),null);
  assert.equal(said(w),'Same file');
});

test('legacy file identity does not equate different refs, paths or extra view options',async()=>{
  const actual='owner/repo@abc123:docs/readme.md';
  for(const wanted of ['owner/repo@abc123ffff:docs/readme.md','owner/repo@abc123:docs/other.md','owner/repo@abc123:docs/readme.md&item=other']){
    const w=realm('<h2>File heading</h2>','','https://localhost/pages/toss-render.html#data='+actual);await loaded(w);
    w.Look.start([{at:'pages/data-view.html?src='+wanted+'!text:File heading',say:'Other file'}],{link:false});await wait(30);
    assert.ok(card(w).querySelector('[data-go-page]'),wanted+' remains a distinct address');
  }
});

test('a toss address names one page by #gh= and by the #data= the renderer rewrites it to',async()=>{
  const at=(k,src)=>'pages/toss-render.html#'+k+'='+src+'!text:File heading';
  const w=realm('<h2>File heading</h2>','','https://localhost/pages/toss-render.html#data=o/r@main:docs/a.md#look=261224-plefzc');await loaded(w);
  w.Look.start([{at:at('gh','o/r@main:docs/a.md'),say:'Here'}],{link:false});await wait(30);
  assert.equal(card(w).querySelector('[data-go-page]'),null);
  w.Look.start([{at:at('gh','o/r@main:docs/b.md'),say:'There'}],{link:false});await wait(30);
  assert.ok(card(w).querySelector('[data-go-page]'));
});

test('a tap step follows a click an ancestor received inside the control, and no other click there',async()=>{
  const w=realm('<div id="wrap"><button data-at="go">Go</button></div><p data-at="after">After</p>');await loaded(w);
  const go=w.document.querySelector('[data-at="go"]'),wrap=w.document.getElementById('wrap');
  go.getBoundingClientRect=()=>({left:10,right:50,top:10,bottom:50,width:40,height:40,x:10,y:10});
  w.Look.start([{at:'go',tap:true,say:'tap it'},{at:'after',say:'and here'}]);await wait(30);
  const click=(x,y,detail=1)=>wrap.dispatchEvent(new w.MouseEvent('click',{bubbles:true,clientX:x,clientY:y,detail}));
  const next=()=>card(w).querySelector('[aria-label="Next"]');
  click(90,20);await wait(30);assert.equal(next(),null,'beside the control');
  click(20,20,0);await wait(30);assert.equal(next(),null,'a click by script or key on the ancestor');
  click(20,20);await wait(250);assert.ok(next(),'inside the control');
});

test('place() separates geometry reads from style writes and skips redundant writes on steady frames', async () => {
  const w = realm('<button data-at="tap-me">Tap</button>');
  // Use a controllable rAF so we can observe exact frames without waiting on timers.
  const rafs = [];
  w.requestAnimationFrame = (cb) => { rafs.push(cb); return rafs.length; };
  w.cancelAnimationFrame = () => {};
  w.Element.prototype.getBoundingClientRect = function () {
    return { left: 100, top: 120, right: 180, bottom: 150, width: 80, height: 30 };
  };
  Object.defineProperty(w.HTMLElement.prototype, 'offsetWidth', { configurable: true, get() { return 60; } });
  Object.defineProperty(w, 'innerWidth', { configurable: true, value: 1024 });
  Object.defineProperty(w, 'innerHeight', { configurable: true, value: 768 });

  w.Look.start([{ at: 'tap-me', tap: true, say: 'Tap it' }], { wait: 0 });
  await wait(30);
  assert.ok(rafs.length > 0, 'place scheduled an animation frame');

  // Run one settling frame so initial styles are written.
  rafs.shift()(16);

  // Instrument reads and writes on the overlay elements and target.
  const halo = w.document.querySelector('[data-look="halo"]');
  const pointer = w.document.querySelector('[data-look="pointer"]');
  const num = w.document.querySelector('[data-look="num"]');
  const target = w.document.querySelector('[data-at="tap-me"]');
  const ops = [];
  let writes = 0;

  for (const el of [halo, pointer, num]) {
    const style = el.style;
    const origSet = style.setProperty.bind(style);
    const vals = new Map();
    for (const prop of ['left', 'top', 'width', 'height', 'visibility', 'zIndex', 'flexDirection']) {
      const cssName = prop.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase());
      vals.set(prop, style[prop]);
      Object.defineProperty(style, prop, {
        configurable: true,
        get() { return vals.get(prop); },
        set(v) { writes++; ops.push('write:' + prop); vals.set(prop, v); origSet(cssName, v); },
      });
    }
  }
  const origRect = w.Element.prototype.getBoundingClientRect;
  w.Element.prototype.getBoundingClientRect = function () {
    ops.push('read:rect');
    return origRect.call(this);
  };
  const origOW = Object.getOwnPropertyDescriptor(w.HTMLElement.prototype, 'offsetWidth').get;
  Object.defineProperty(w.HTMLElement.prototype, 'offsetWidth', {
    configurable: true,
    get() { ops.push('read:offsetWidth'); return origOW.call(this); },
  });

  // Steady frame with unchanged geometry: zero redundant writes.
  rafs.shift()(32);
  assert.equal(writes, 0, 'steady frame rewrote no overlay styles');

  // Moved frame: every read occurs before the first write.
  ops.length = 0;
  w.Element.prototype.getBoundingClientRect = function () {
    ops.push('read:rect');
    if (this === target) return { left: 200, top: 220, right: 280, bottom: 250, width: 80, height: 30 };
    return origRect.call(this);
  };
  rafs.shift()(48);
  const firstWrite = ops.findIndex((o) => o.startsWith('write:'));
  const lastRead = ops.findLastIndex((o) => o.startsWith('read:'));
  assert.ok(firstWrite > -1, 'moved frame wrote overlay styles');
  assert.equal(halo.style.left, '96px', 'halo moved with the target (200 - PAD - layer.left 100)');
  assert.ok(lastRead < firstWrite, `reads (${lastRead}) must all finish before first write (${firstWrite}): ${ops.join(', ')}`);
});

test('an opener is not clicked while the page says it is still starting', async () => {
  // The app's shell puts its sidebar away as its boot route lands, so an
  // opener clicked before that was undone, and the target ringed off-screen.
  const w = realm('<main aria-busy="true"><button data-at="open">Open</button><section hidden data-at-open="open"><p data-at="x">x</p></section></main>');
  let clicks = 0;
  w.document.querySelector('[data-at="open"]').addEventListener('click', () => { clicks++; w.document.querySelector('section').hidden = false; });
  w.Look.start([{ at: 'x', say: 'here' }], { wait: 60 });
  await wait(250);
  assert.equal(clicks, 0, 'left alone while the page is busy');
  w.document.querySelector('main').setAttribute('aria-busy', 'false');
  await wait(300);
  assert.equal(clicks, 1, 'then opened, once');
  assert.equal(said(w), 'here');
});

// Which parts of the marker are set moving for good, and how the page scrolls.
const motion = (w) => {
  const seen = { moving: [], scrolls: [] };
  w.Element.prototype.animate = function (_frames, o) {
    if (o.iterations === Infinity) seen.moving.push(this.getAttribute('data-look') || (this.closest('[data-look="dock"]') ? 'dock hand' : 'page hand'));
    else seen.moving.push('once');
    return { cancel() {} };
  };
  w.Element.prototype.scrollIntoView = (o) => { seen.scrolls.push(o.behavior); };
  return seen;
};

test('a do step\'s glow and both hands keep moving; a reader who asks for less motion gets none, and no smooth scroll', async () => {
  const steps = [{ at: 'go', tap: true, say: 'Press' }, { at: 'b', say: 'then' }];
  const body = '<button data-at="go">Go</button><p data-at="b">b</p>';
  let seen;
  let w = realm(body, '', undefined, { before(w) { seen = motion(w); } });
  w.Look.start(steps);
  await wait(30);
  assert.deepEqual(seen.moving.filter(k => k !== 'once').sort(), ['dock hand', 'page hand', 'pulse']);
  assert.deepEqual(seen.scrolls, ['smooth']);
  w = realm(body, '', undefined, { before(w) {
    seen = motion(w);
    w.matchMedia = (q) => ({ matches: /prefers-reduced-motion: reduce/.test(q) });
  } });
  w.Look.start(steps);
  await wait(30);
  w.Look.go(1);
  await wait(400);   // past the ping a landed look step sends
  assert.equal(said(w), 'then');
  assert.deepEqual(seen.moving, [], 'nothing moves');
  assert.deepEqual([...new Set(seen.scrolls)], ['instant'], 'and the page does not glide');
});

test('moving on before a landing\'s flash is over takes the flash off, so it does not wash out the next control', async () => {
  const w = realm('<p data-at="a">a</p><button data-at="go">Go</button>');
  const flashes = [];
  w.Element.prototype.animate = function (frames) {
    const a = { on: true, cancel() { this.on = false; } };
    if (this.getAttribute('data-look') === 'halo' && frames[0].backgroundColor) flashes.push(a);
    return a;
  };
  w.Look.start([{ at: 'a', say: 'look' }, { at: 'go', tap: true, say: 'press' }]);
  await wait(30);
  assert.deepEqual(flashes.map(a => a.on), [true], 'the landing flashes its tint');
  card(w).querySelector('[aria-label="Next"]').click();
  await wait(30);
  assert.equal(said(w), 'press');
  assert.deepEqual(flashes.map(a => a.on), [false]);
});

test('drafts belong to the walkthrough they were written on, and removing one leaves the others', async () => {
  const w = realm(threeBody);
  const add = (text) => { card(w).querySelector('[data-draft]').value = text; card(w).querySelector('[data-add]').click(); };
  const shown = () => [...card(w).querySelectorAll('[data-drop]')].map(b => b.parentElement.textContent);
  w.Look.start(three);
  await wait(30);
  add('Keep me'); add('Drop me');
  assert.deepEqual(shown(), ['Keep me', 'Drop me']);
  w.Look.start([{ at: 'a', say: 'Another' }, { at: 'b', say: 'walkthrough' }, { at: 'c', say: 'as long' }]);
  await wait(30);
  assert.deepEqual(shown(), [], 'another walkthrough of the same length shows none of them');
  w.Look.start(three);
  await wait(30);
  card(w).querySelectorAll('[data-drop]')[1].click();
  assert.deepEqual(shown(), ['Keep me']);
});

test('a note added while others are being sent is kept for the next Send', async () => {
  const w = realm(threeBody);
  let land;
  const sent = [];
  w.TOKEN = 't0ken';
  w.GH = function GH() {};
  w.RepoAddress = {};
  w.Notes = { author: async () => 'reader', make: (n) => n,
    append: (_reg, list) => new Promise(r => { sent.push(...list.map(n => n.text.split('\n')[0])); land = r; }) };
  w.Look.start(three);
  await wait(30);
  const add = (text) => { card(w).querySelector('[data-draft]').value = text; card(w).querySelector('[data-add]').click(); };
  add('Sent now');
  card(w).querySelector('[data-send]').click();
  await wait(20);
  add('Written meanwhile');
  land();
  await wait(20);
  assert.deepEqual(sent, ['Sent now']);
  assert.deepEqual([...card(w).querySelectorAll('[data-drop]')].map(b => b.parentElement.textContent), ['Written meanwhile']);
  assert.match(card(w).querySelector('[data-send]').textContent, /Send 1/);
});

test('the dock shows one tooltip at a time', async () => {
  const w = realm('<button data-at="go">Go</button><p data-at="b">b</p>');
  w.Look.start([{ at: 'go', tap: true, say: 'Press' }, { at: 'b', say: 'then' }]);
  await wait(30);
  const tips = () => [...card(w).querySelectorAll('[data-look="tip"],[data-look="spec"]')].map(t => t.getAttribute('data-look'));
  card(w).querySelector('[data-json]').click();
  assert.deepEqual(tips(), ['spec']);
  card(w).querySelector('[data-where]').click();
  assert.deepEqual(tips(), ['tip'], 'the hand\'s answer takes the JSON\'s place');
  card(w).querySelector('[data-where]').click();
  assert.deepEqual(tips(), ['tip'], 'a second try does not stack a second answer');
});

test('what the dock opens goes above it at the screen\'s foot and below it at the top, and stays inside the window', async () => {
  const w = realm(threeBody);
  let top = 636;
  const right = 1284;   // where the list would end, in a window 1024 wide
  w.Element.prototype.getBoundingClientRect = function () {
    const k = this.getAttribute('data-look');
    const [l, t, wd, h] = k === 'dock' ? [560, top, 448, 120] : k === 'steps' ? [560, 100, right - 560, 200] : [0, 0, 0, 0];
    return { left: l, top: t, right: l + wd, bottom: t + h, width: wd, height: h };
  };
  w.Look.start(three);
  await wait(30);
  const list = () => w.document.querySelector('[data-look="steps"]');
  card(w).querySelector('[data-list]').click();
  assert.match(list().style.bottom, /100%/, 'above a dock at the foot');
  assert.equal(list().style.left, `${1024 - 8 - right}px`, 'pulled back in from the right edge');
  card(w).querySelector('[data-list]').click();
  top = 8;
  card(w).querySelector('[data-list]').click();
  assert.match(list().style.top, /100%/, 'below a dock the reader moved to the top');
  assert.equal(list().style.bottom, 'auto');
});

test('Back over a tap\'s route takes a walkthrough started by the page back too, with nothing in the address to say so', async () => {
  const w = realm('<button data-at="go">Tab</button><p data-at="b">b</p>');
  await loaded(w);
  w.document.querySelector('[data-at="go"]').addEventListener('click', () => w.history.pushState(null, '', '/test/?tab=b'));
  w.Look.start([{ at: 'go', tap: true, say: 'Open the tab' }, { at: 'b', say: 'In the tab' }]);
  await wait(30);
  w.document.querySelector('[data-at="go"]').click();
  await wait(80);
  assert.equal(said(w), 'In the tab');
  assert.equal(w.location.hash, '');
  w.history.back();
  await wait(120);
  assert.equal(said(w), 'Open the tab');
});

test('a folded dock opened for a note stays open under a press on it, and folds once the press is over', async () => {
  // The press blurs the field before its click lands; folding at the blur
  // moved the button out from under the finger.
  const w = realm(threeBody);
  w.Look.start(three, { folded: true });
  await wait(30);
  const field = card(w).querySelector('[data-draft]');
  field.focus();
  const button = card(w).querySelector('[data-json]');
  button.dispatchEvent(new w.Event('pointerdown', { bubbles: true }));
  field.blur();
  await wait(30);
  assert.ok(!folded(w), 'open while the press is held');
  button.dispatchEvent(new w.Event('pointerup', { bubbles: true }));
  await wait(300);
  assert.ok(folded(w), 'folded after it, the field being empty');
  field.focus();
  field.blur();
  await wait(30);
  assert.ok(folded(w), 'and the press is not remembered');
});

test('a target a late layout pushes away is brought back, unless the reader has taken the page over', async () => {
  // The contents above the app's Map entry arrived after the walkthrough had
  // centred it (2026-10-16).
  const run = async (hands) => {
    const w = realm('<p data-at="a">a</p>');
    const scrolls = [];
    w.Element.prototype.scrollIntoView = function () { scrolls.push(this.getAttribute('data-at')); };
    const a = w.document.querySelector('[data-at="a"]');
    const at = (top) => { a.getBoundingClientRect = () => ({ top, bottom: top + 20, left: 0, right: 100, width: 100, height: 20 }); };
    at(300);
    w.Look.start([{ at: 'a', say: 'here' }]);
    await wait(800);   // past the landing's own scroll
    assert.deepEqual(scrolls, ['a'], 'the landing');
    if (hands) w.document.body.dispatchEvent(new w.Event('wheel', { bubbles: true }));
    at(3000);
    await wait(350);
    return scrolls.length - 1;
  };
  assert.ok(await run(false) > 0, 'brought back');
  assert.equal(await run(true), 0, 'a reader who is scrolling is not pulled back');
});

test('a walkthrough that replaced another is the only one the keys reach', async () => {
  const w = realm(threeBody);
  w.Look.start(three);
  await wait(30);
  w.Look.start([{ at: 'b', say: 'New first' }, { at: 'c', say: 'New second' }]);
  await wait(30);
  card(w).querySelector('[data-list]').click();
  w.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape' }));
  assert.equal(w.document.querySelector('[data-look="steps"]'), null, 'Escape closes the open list');
  assert.equal(said(w), 'New first', 'and only that');
});

test('a missed target that only a stylesheet shows, which no observer reports, is still landed on', async () => {
  let styled = false;
  const w = realm('<p data-at="x">x</p>', '', undefined, { before(w) {
    w.Element.prototype.getClientRects = function () { return this.matches('[data-at="x"]') && !styled ? [] : [{}]; };
  } });
  w.Look.start([{ at: 'x', say: 'here' }], { wait: 60 });
  await wait(250);
  assert.notEqual(said(w), 'here');
  styled = true;
  await wait(500);
  assert.equal(said(w), 'here');
});

test('the look for a missed target ends after a minute, and says so once', async () => {
  const w = realm('<main></main>');
  const lines = lookLines(w);
  w.Look.start([{ at: 'nowhere', say: 'unused' }], { wait: 60, search: 0 });
  await wait(150);
  await wait(62_000);
  assert.equal(lines.filter(l => /stopped looking/.test(l)).length, 1, lines.join('\n'));
  w.document.querySelector('main').innerHTML = '<p data-at="nowhere">here</p>';
  await wait(400);
  assert.notEqual(said(w), 'unused', 'and a target drawn later still is not jumped to');
});

test('a link pressed after its walkthrough was closed goes where it says', async () => {
  const w = realm('<a data-at="go" href="/pages/other.html">Other</a>');
  await loaded(w);
  w.Look.start([{ at: 'go', tap: true, say: 'Open it' }, { at: 'x', say: 'Arrived' }]);
  await wait(30);
  card(w).querySelector('[data-stop]').click();
  const a = w.document.querySelector('[data-at="go"]');
  let seen = '';
  a.addEventListener('click', (e) => { seen = a.getAttribute('href'); e.preventDefault(); });
  a.click();
  assert.equal(seen, '/pages/other.html', 'no walkthrough rides along');
});

const typed = (w, text) => {
  const field = card(w).querySelector('[data-draft]');
  field.focus();
  field.value = text;
  field.dispatchEvent(new w.Event('input', { bubbles: true }));
  return field;
};
const key = (w, k, on = w) => on.dispatchEvent(new w.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));

test('words the browser would not keep stay in the field, and the line saying so stays on its own card', async () => {
  const w = realm('<p data-at="a">A</p><p data-at="b">B</p>');
  w.Storage.prototype.setItem = () => { throw new Error('full'); };
  w.Look.start([{ at: 'a', say: 'one' }, { at: 'b', say: 'two' }]);
  await wait(30);
  key(w, 'Enter', typed(w, 'my long note'));
  assert.equal(card(w).querySelector('[data-draft]').value, 'my long note');
  assert.match(card(w).textContent, /would not keep the note/);
  card(w).querySelector('[data-go="1"]').click();
  await wait(30);
  assert.equal(said(w), 'two');
  assert.doesNotMatch(card(w).textContent, /would not keep the note/);
});

test('a redraw the reader did not ask for leaves them typing', async () => {
  const w = realm('<p data-at="a">A</p>');
  w.Look.start([{ at: 'absent', say: 'one' }], { wait: 30, search: 200 });
  await wait(100);
  typed(w, 'hello wo').setSelectionRange(3, 5);
  await wait(300);
  const now = w.document.activeElement;
  assert.deepEqual([now.matches('[data-draft]'), now.value, now.selectionStart, now.selectionEnd], [true, 'hello wo', 3, 5]);
});

test('a step taken from the keyboard leaves the focus on Next', async () => {
  const w = realm('<p data-at="a">A</p><p data-at="b">B</p>');
  w.Look.start([{ at: 'a', say: 'one' }, { at: 'b', say: 'two' }]);
  await wait(30);
  const next = card(w).querySelector('[data-go="1"]');
  next.focus(); next.click();
  await wait(30);
  assert.equal(said(w), 'two');
  assert.equal(w.document.activeElement, card(w).querySelector('[data-go="1"]'));
});

test('Escape closes the JSON tooltip first, and leaves a walkthrough alone when something else took it', async () => {
  const w = realm('<p data-at="a">A</p><div id="tip"></div>');
  runLib(w, 'lib/kits/panel-tip.js');
  w.Look.start([{ at: 'a', say: 'one' }]);
  await wait(30);
  card(w).querySelector('[data-json]').click();
  key(w, 'Escape');
  assert.ok(card(w) && !card(w).querySelector('[data-look="spec"]'));
  const tip = w.document.getElementById('tip');
  const wired = w.PanelTip.wire(tip, { onClose: () => { tip.style.display = 'none'; }, stale: false });
  key(w, 'Escape', w.document);
  assert.ok(card(w), 'the first closes the tip');
  key(w, 'Escape', w.document);
  assert.equal(card(w), null, 'the next ends the walkthrough');
  wired.detach();
});

test('Back to the place the current stop was shown keeps the stop', async () => {
  const w = realm('<p data-at="a">A</p><p data-at="b">B</p>', 'steps=' + encodeURIComponent(JSON.stringify([{ at: 'a', say: 'one' }, { at: 'b', say: 'two' }])));
  await loaded(w);
  await wait(30);
  card(w).querySelector('[data-go="1"]').click();
  await wait(30);
  w.history.pushState(null, '', '?x=1' + w.location.hash);
  await wait(30);
  w.history.back();
  await wait(120);
  assert.equal(said(w), 'two');
});

test('a tossed page is named with the renderer\'s own keys, which its shim hides', async () => {
  const at = 'https://localhost/pages/toss-render.html?top&gh=o/r@main:pages/a.html&use=x';
  const w = realm('<a data-at="go" href="/pages/other.html">Other</a>',
    'steps=' + encodeURIComponent(JSON.stringify([{ at: 'go', tap: true, say: 'Open it' }, { at: 'x', say: 'Arrived' }])), at);
  // The renderer's shim, as far as this matters.
  const text = w.URLSearchParams.prototype.toString;
  w.URLSearchParams.prototype.toString = function () { return this.has('top') ? '' : text.call(this); };
  await loaded(w);
  await wait(30);
  const a = w.document.querySelector('[data-at="go"]');
  a.addEventListener('click', (e) => e.preventDefault());
  a.click();
  const [first] = w.Look.fromHash(new URL(a.href).hash);
  assert.equal(first.page, 'pages/toss-render.html?top&gh=o/r@main:pages/a.html');
});

test('a note is about the file on screen, a space in its name included', async () => {
  const about = async (w) => {
    w.Look.start([{ at: 'a', say: 'one' }]);
    await wait(30);
    key(w, 'Enter', typed(w, 'note'));
    const k = Object.keys(w.localStorage).find(x => x.startsWith('look:notes:'));
    return JSON.parse(w.localStorage.getItem(k))[0].about;
  };
  assert.equal(await about(realm('<p data-at="a">A</p>', '', 'https://localhost/t.html?src=me/books:docs/A%20B.md')), 'me/books:docs/A%20B.md');
});

test('a walkthroughs block that is not JSON is said to be unreadable, not empty', async () => {
  const w = realm('<script type="application/json" id="look-walkthroughs">{ "tour": [{"at":"a"},] }</scr' + 'ipt>', 'walkthrough=tour');
  const lines = [];
  w.console.info = (t) => lines.push(t);
  await loaded(w);
  await wait(30);
  assert.match(said(w), /walkthroughs could not be read/);
  assert.match(lines.join('\n'), /look-walkthroughs block is not JSON/);
});

test('steps past the most a walkthrough holds are counted in the console', () => {
  const w = realm('<p data-at="a">A</p>'), lines = [];
  w.console.info = (t) => lines.push(t);
  w.Look.start(Array.from({ length: 60 }, () => ({ at: 'a', say: 'x' })));
  assert.match(lines.join('\n'), /10 of 60 steps left out/);
});

test('a done step whose target has gone is not searched for on every frame', async () => {
  const w = realm('<button>Save</button><p data-at="b">B</p>');
  w.Look.start([{ at: 'text:Save', tap: true, say: 'one' }, { at: 'b', say: 'two' }]);
  await wait(30);
  const save = w.document.querySelector('button');
  save.click(); save.remove();
  let walks = 0;
  const all = w.Element.prototype.querySelectorAll;
  w.Element.prototype.querySelectorAll = function (q) { if (this === w.document.body && q === '*') walks++; return all.call(this, q); };
  await wait(1000);
  assert.equal(walks, 0);
});
