// What jsdom lacks and a test has to supply: layout, speech recognition, and a
// clock the test moves. bootstrap.mjs re-exports all of it.
//
//   fakeLayout(window)                 every element drawn unless hidden
//   fakeLayout(window, { width: 400 }) and 400 by 300 pixels
//   fakeSpeech(window)                 window.SpeechRecognition, driven by say()
//   const time = fakeClock(t, window); await time.advance(8000);

// kits/swipe-deck.js counts slides in units of its track's width and pages by
// scrolling. Every element gets a scrollLeft that sticks and a scrollTo that
// fires the event the deck listens on. The deck's width probe falls back to 1
// when clientWidth is 0, so a slide index and a pixel offset coincide and go(2)
// lands on slide 2, which is all a logic test needs. The scenarios under
// node/render cover the real geometry.
export function deckGeometry(window) {
  const at = new WeakMap();
  Object.defineProperty(window.Element.prototype, 'scrollLeft', {
    configurable: true,
    get() { return at.get(this) || 0; },
    set(v) { at.set(this, v); },
  });
  window.Element.prototype.scrollTo = function ({ left } = {}) {
    at.set(this, left || 0);
    this.dispatchEvent(new window.Event('scroll'));
  };
  return window;
}

// deckGeometry's scrolling, with rectangles, scrollIntoView, animate, pointer
// capture and dialogs. An element inside [hidden] or display:none has no
// client rectangles, which is how the kits ask whether something is drawn.
// Returns { shown }, the elements scrollIntoView was called on.
export function fakeLayout(window, { width = 0, height = width && 300 } = {}) {
  deckGeometry(window);
  const shown = [], P = window.Element.prototype;
  const drawn = (el) => {
    for (let n = el; n?.nodeType === 1; n = n.parentElement) if (n.hidden || n.style?.display === 'none') return false;
    return el.isConnected;
  };
  const rect = () => ({ left: 0, top: 0, right: width, bottom: height, x: 0, y: 0, width, height });
  P.getClientRects = function () { return drawn(this) ? [rect()] : []; };
  P.getBoundingClientRect = rect;
  P.scrollIntoView = function () { shown.push(this); };
  P.animate = () => ({ cancel() {}, finish() {}, finished: Promise.resolve() });
  P.setPointerCapture = P.releasePointerCapture = () => {};
  const dialog = window.HTMLDialogElement?.prototype;
  if (dialog) {
    dialog.showModal = dialog.show = function () { this.open = true; };
    dialog.close = function () { this.open = false; this.dispatchEvent(new window.Event('close')); };
  }
  if (width) for (const [k, v] of [['clientWidth', width], ['clientHeight', height]])
    Object.defineProperty(P, k, { configurable: true, value: v });
  return { shown };
}

// Put a speech recognizer on the window and return its class. `last` is the
// newest one the page made, `started` how often it was started, and
// say([{ t, final }]) delivers what is heard as the browser does: a final result
// stays in the list, and the parts after it replace the words still in doubt.
export function fakeSpeech(window) {
  class FakeSpeech {
    static last = null;
    started = 0;
    results = [];
    constructor() { FakeSpeech.last = this; }
    start() { this.started++; }
    stop() { this.onend?.(); }
    say(parts) {
      this.results = this.results.filter((r) => r.isFinal);
      const resultIndex = this.results.length;
      this.results.push(...parts.map((p) => Object.assign([{ transcript: p.t }], { isFinal: !!p.final })));
      this.onresult({ resultIndex, results: this.results });
    }
  }
  window.SpeechRecognition = window.webkitSpeechRecognition = FakeSpeech;
  return FakeSpeech;
}

// Timers and Date under the test's hand, in Node and in each window given,
// until the test ends. For product code that waits: a toast that leaves after
// 8 s, a poll, a debounce, or to show that nothing happens within a time.
// advance(ms) moves in steps and lets promises settle between them, so a timer
// started by what an earlier one fetched still fires in its turn. tick() and
// until() keep the real clock and go on working. A timer already running when
// the clock is faked is not moved by it. A given window's animation frames come
// from the faked clock as well: jsdom's own frame timer, once started under it,
// would never run again in the file.
//
// A clear goes to the clock the timer was started on. jsdom stops its frame
// timer with Node's clearInterval, and a faked one left a timer started before
// the clock was faked running for good, so the file's process never ended.
const realImmediate = setImmediate, realClear = { clearTimeout, clearInterval };
const RealTimer = (() => { const id = setTimeout(() => {}, 0); clearTimeout(id); return id.constructor; })();
export function fakeClock(t, ...windows) {
  const names = ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'], frames = ['requestAnimationFrame', 'cancelAnimationFrame'];
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: Date.now() });
  for (const [k, real] of Object.entries(realClear)) {
    const faked = globalThis[k];
    globalThis[k] = (id) => (id instanceof RealTimer ? real : faked)(id);
  }
  for (const w of windows) {
    const own = [...names, ...frames].map((k) => [k, w[k]]);
    for (const k of names) w[k] = globalThis[k];
    w.requestAnimationFrame = (fn) => setTimeout(() => fn(performance.now()), 16);
    w.cancelAnimationFrame = (id) => clearTimeout(id);
    t.after(() => { for (const [k, v] of own) w[k] = v; });
  }
  const settle = () => new Promise((r) => realImmediate(r));
  return {
    async advance(ms) {
      await settle();
      for (let left = ms, step = Math.max(1, Math.ceil(ms / 100)); left > 0; left -= step) {
        t.mock.timers.tick(Math.min(step, left));
        await settle();
      }
    },
  };
}
