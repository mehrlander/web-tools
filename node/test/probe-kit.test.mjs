// kits/probe.js — the page shows its own conditions, so a screenshot carries
// them, and panel-tip.js's report hook, which is what puts a guard's REFUSAL into
// that picture.
//
// Held at the edges that decide whether the instrument can be trusted:
//
//   - silent unless the address asks, and a no-op shape when silent, so an
//     adopting page never branches and a reader never meets it by accident;
//   - never the pointer's target, which is the one rule the kit states as a
//     rule: the bug class it watches is decided by hit-testing, so an overlay
//     that can be hovered changes what it is measuring;
//   - panel-tip.js reports every branch it takes, the refusals included, and
//     reports nothing when nobody is listening.
//
// Each assertion below was checked to fail with its own fix removed.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fakeClock, makeWindow, repoRoot, runLib, tick } from './bootstrap.mjs';

const src = (p) => readFileSync(path.join(repoRoot, p), 'utf8');

// One window per case: the kit reads the address once, at load, and installs
// listeners, so a shared window would carry one case's state into the next.
function boot({ search = '', withCard = true } = {}) {
  const { window } = makeWindow({
    html: `<!doctype html><html><body>
      <button id="trigger" data-obs="n1">note</button>
      <div id="pop"><p>a card</p></div>
      <div id="probe-host"></div>
    </body></html>`,
  });
  window.matchMedia = (q) => ({ matches: !q.includes('hover: none') });
  // jsdom has no rAF in every configuration; the kit coalesces its draws
  // through one, so an immediate stand-in keeps the drawn output synchronous
  // and the assertions free of timers.
  window.requestAnimationFrame = (fn) => { fn(); return 0; };
  try { window.history.replaceState(null, '', '/probe.html' + search); } catch (e) {}
  if (withCard) new window.Function(src('lib/kits/panel-tip.js'))();
  new window.Function(src('lib/kits/probe.js'))();
  // The kit draws only into a host, which the FAB's Probe tab gives it; this
  // element stands in for that panel.
  if (window.Probe.on) window.Probe.host(window.document.getElementById('probe-host'));
  return window;
}
const hostOf = (w) => ({ host: w.document.getElementById('probe-host') });

test('silent unless the address asks for it, and a no-op shape when silent', () => {
  const w = boot({ search: '' });
  assert.equal(w.Probe.on, false);
  assert.equal(w.document.getElementById('wt-probe'), null);
  // The no-op has to answer every call an adopting page makes, or the page
  // that adopted it breaks the moment the probe is off, which is always.
  for (const m of ['log', 'watch', 'unwatch', 'file', 'state', 'trace']) {
    assert.equal(typeof w.Probe[m], 'function', m + ' missing from the no-op shape');
  }
  assert.doesNotThrow(() => { w.Probe.log('x', 'y'); w.Probe.watch('a', () => 'b'); });
  // ?probe=off is the explicit stand-down, for handing a probed link to
  // someone who should not meet the overlay.
  assert.equal(boot({ search: '?probe=off' }).Probe.on, false);
});

test('the picture leads with what the page had loaded and the note that names it', () => {
  const w = boot({ search: '?probe=1' });
  const shown = () => { w.Probe.log('tap', 'now'); return w.document.getElementById('wt-probe').textContent.replace(/\s+/g, ' '); };
  assert.match(shown(), /snapshot \(no note\)/);
  w.Probe.memo('after the back gesture');
  assert.match(shown(), /snapshot after the back gesture/);
  assert.match(shown(), /chain \d+ loads? in this tap/);
});

test('a caller can arm it with no address, and take it off again whole', () => {
  // The fab's launcher menu is the caller this exists for: a reader already
  // looking at the fault instruments it without retyping the URL on a phone.
  const w = boot({ search: '' });
  assert.equal(w.Probe.on, false);
  assert.equal(typeof w.Probe.arm, 'function', 'the idle shape must offer the way in');

  w.Probe.arm(hostOf(w));
  assert.equal(w.Probe.on, true);
  assert.ok(w.document.getElementById('wt-probe'), 'armed, it draws');
  assert.equal(typeof w.__panelTipProbe, 'function', 'armed, panel-tip.js has somewhere to report');
  const api = w.Probe;
  api.log('x', 'y');
  assert.ok(api.trace().length > 0);

  // OFF MEANS GONE. An instrument that can only be removed by reloading is one
  // a reader stops reaching for, and a reload is the one thing that loses the
  // trace it was turned on to collect.
  assert.equal(w.Probe.stop(), true);
  assert.equal(w.Probe.on, false);
  assert.equal(w.document.getElementById('wt-probe'), null, 'the overlay goes');
  assert.equal(w.document.getElementById('wt-probe-css'), null, 'and its stylesheet with it');
  assert.equal(w.__panelTipProbe, undefined, 'and the card hook goes back to what it was');
  // The page's own wrappers keep a reference to the old object; a call through
  // it after stop() must record nothing, or the next arm opens onto a trace
  // that has been filling invisibly.
  api.log('after', 'stop');
  assert.equal(api.trace().length, 0);

  // And it comes back clean rather than resuming a trace with a hole in it.
  w.Probe.arm(hostOf(w));
  assert.equal(w.Probe.on, true);
  assert.ok(w.Probe.trace().every((r) => r.tag !== 'after'));
});

test('the keyboard has a way off, and the overlay says which key it is', () => {
  // The overlay may never be tapped, so it cannot carry a close control; the
  // fab's launcher menu is the way off on a phone and this is the desktop's.
  // Both matter, because an instrument that can only be removed by reloading
  // loses the trace it was turned on to collect.
  const w = boot({ search: '?probe=1' });
  // The legend shows in a host wide enough for it, on a device with keys.
  w.matchMedia = (q) => ({ matches: !/hover: none|coarse/.test(q) });
  Object.defineProperty(w.document.getElementById('probe-host'), 'clientWidth', { value: 800 });
  w.Probe.log('t:redraw');
  assert.ok(w.document.getElementById('wt-probe'));
  assert.match(w.document.getElementById('wt-probe').textContent, /X off/,
    'a key nobody can find is not a way out');
  const ev = new w.KeyboardEvent('keydown', { code: 'KeyX', altKey: true, shiftKey: true, bubbles: true });
  w.dispatchEvent(ev);
  assert.equal(w.Probe.on, false);
  assert.equal(w.document.getElementById('wt-probe'), null);
});

test('a page declares what it knows and the probe adopts it, whichever starts first', () => {
  // DECLARED, NOT REGISTERED. A page that registers watchers itself inside an
  // `if (Probe.on)` has nothing to give a probe armed later, which is the case
  // the fab created: the declaration has already run and gone unheard, so the
  // capture names panel-tip.js's verdicts with nothing saying which panel each
  // belongs to.
  const before = boot({ search: '' });
  before.__probeWatch = { 'note card': () => 'open=no' };
  before.Probe.arm(hostOf(before));
  assert.match(before.document.getElementById('wt-probe').textContent, /note card/,
    'a declaration made before the probe started is taken up at arm time');

  // The other order: the address arms at boot and the page declares at its own
  // signal, minutes of DOM later. The check rides the draw, so neither side
  // has to announce itself.
  const after = boot({ search: '?probe=1' });
  assert.doesNotMatch(after.document.getElementById('wt-probe').textContent, /tip panel/);
  let handed = null;
  after.__probeWatch = (probe) => { handed = probe; probe.watch('tip panel', () => 'open=yes'); };
  after.Probe.log('nudge');   // any activity draws, and a draw adopts
  assert.equal(handed, after.Probe, 'the function is called with the probe itself');
  assert.match(after.document.getElementById('wt-probe').textContent, /tip panel/);

  // Once, not once per draw: a declaration that wraps handlers must not stack.
  let calls = 0;
  const w = boot({ search: '?probe=1' });
  w.__probeWatch = () => { calls++; };
  w.Probe.log('a'); w.Probe.log('b'); w.Probe.log('c');
  assert.equal(calls, 1);
});

test('it draws when asked, and the overlay is never the pointer target', () => {
  const w = boot({ search: '?probe=on' });
  assert.equal(w.Probe.on, true);
  const box = w.document.getElementById('wt-probe');
  assert.ok(box, 'the overlay should be in the document');
  assert.equal(box.getAttribute('aria-hidden'), 'true');
  // THE RULE. Asserted against the stylesheet the kit ships rather than
  // against a computed style jsdom does not compute, and asserted twice: the
  // root declares it, and nothing under the root takes it back.
  const css = w.document.getElementById('wt-probe-css').textContent;
  assert.match(css, /#wt-probe\{[^}]*pointer-events:\s*none/,
    'the overlay root must be pointer-events:none');
  assert.equal(/pointer-events:\s*(auto|all)/.test(css), false,
    'nothing in the overlay may take the pointer back');
});

test('the verbs the keys reach are on the api too, since a phone has no keys', () => {
  // `held` is named on the object rather than living inside the key handler,
  // because the FAB's Hold button is the only way to it on a phone.
  const w = boot({ search: '?probe=1' });

  assert.equal(w.Probe.held, false);
  w.Probe.hold();
  assert.equal(w.Probe.held, true, 'a control that shows the state has to be able to read it');
  w.Probe.log('while held', 'x');
  assert.ok(w.Probe.trace().every((r) => r.tag !== 'while held'));
  w.Probe.hold();
  assert.equal(w.Probe.held, false);
});

test('a page error lands in the trace, where a capture will carry it', () => {
  // A reader saw a browser banner over `ResizeObserver loop completed with
  // undelivered notifications`, which is a notice rather than an exception:
  // no stack, nothing stopped. What the capture could not say was whether a
  // resize storm ran with it, and a console is not a surface a phone has open.
  const w = boot({ search: '?probe=1' });
  w.dispatchEvent(new w.ErrorEvent('error', { message: 'ResizeObserver loop completed with undelivered notifications' }));
  const hit = w.Probe.trace().find((r) => r.tag === 'page:error');
  assert.ok(hit, 'the trace is where a capture reads it');
  assert.match(hit.detail, /ResizeObserver loop/);
  assert.match(w.document.getElementById('wt-probe').textContent, /page:error/);

  // A page erroring every frame must not spend the sixteen lines the overlay
  // draws, which is what the run-length collapse is for.
  for (let i = 0; i < 30; i++) {
    w.dispatchEvent(new w.ErrorEvent('error', { message: 'ResizeObserver loop completed with undelivered notifications' }));
  }
  const lines = w.Probe.trace().filter((r) => r.tag === 'page:error');
  assert.equal(lines.length, 1);
  assert.equal(lines[0].n, 31);
});

test('only ?probe=on or ?probe=1 arms it, and with no host it draws nothing', () => {
  // text-lab's ?probe=<id> and toss-top-probe's ?probe=<errand id> are those
  // pages' own parameters; the instrument is not theirs to arm.
  for (const v of ['pop', 'p-123', 'off', '']) assert.equal(boot({ search: '?probe=' + v }).Probe.on, false, v);
  // The corner overlay is gone (2026-12-03): armed with no host, the kit keeps
  // its trace and draws nothing over the page.
  const w = boot({ search: '' });
  w.Probe.arm();
  assert.equal(w.Probe.on, true);
  assert.equal(w.document.getElementById('wt-probe'), null, 'nothing over the page');
  w.Probe.log('t:kept', 'x');
  w.Probe.host(w.document.getElementById('probe-host'));
  assert.match(w.document.getElementById('wt-probe').textContent, /t:kept/, 'the next host draws what was kept');
  assert.equal(/pointer-events:\s*(auto|all)/.test(w.document.getElementById('wt-probe-css').textContent), false);
});

test('a caller can host the reading in an element of another document, and take it down again', () => {
  // The FAB's floor panel lives in the toss shell's document while the probe
  // runs in the subject frame's realm, so the host is an element of a second
  // same-origin document, and the box and its stylesheet have to go there.
  const w = boot({ search: '?probe=on' });
  const shell = makeWindow({ html: '<!doctype html><html><head></head><body><div id="panel"></div></body></html>' }).window;
  const panel = shell.document.getElementById('panel');
  assert.equal(w.Probe.host(panel), true);
  assert.equal(w.Probe.hosted, true);
  const box = panel.querySelector('#wt-probe');
  assert.ok(box, 'the reading is drawn in the host');
  assert.equal(box.hasAttribute('data-host'), true);
  assert.ok(shell.document.getElementById('wt-probe-css'), 'and its stylesheet went with it');
  assert.equal(w.document.getElementById('wt-probe'), null, 'nothing is left over the watched page');
  assert.ok(box.querySelector('.wt-p-tail'), 'the trace is one block the host clips from the top');
  // Still never the pointer's target, hosted or not.
  assert.equal(/pointer-events:\s*(auto|all)/.test(shell.document.getElementById('wt-probe-css').textContent), false);
  // The watched realm is still the one listened to.
  w.Probe.log('t:one', 'x');
  assert.ok(box.textContent.includes('t:one'));
  w.Probe.unhost();
  assert.equal(w.Probe.hosted, false);
  assert.equal(panel.querySelector('#wt-probe'), null);
  assert.equal(w.document.getElementById('wt-probe'), null, 'unhosted, nothing is drawn over the page');
  // A host that leaves its document takes the reading down on the next draw.
  w.Probe.host(panel); panel.remove(); w.Probe.log('t:two');
  assert.equal(w.Probe.hosted, false);
  assert.equal(w.document.getElementById('wt-probe'), null);
  w.Probe.host(shell.document.body);
  w.Probe.stop();
  assert.equal(shell.document.getElementById('wt-probe-css'), null, 'off takes the host\'s stylesheet too');
  assert.equal(shell.document.getElementById('wt-probe'), null);
});

test('the window is a page on the house stack, light, with one scroll region', () => {
  // Three defects reported from a real screenshot, now answered by the stack
  // the rest of the estate uses rather than by a private stylesheet.
  const page = src('pages/probe-window.html');

  // SAME LIBRARIES, SAME URL as every page here.
  assert.match(page, /@tailwindcss\/browser@4/, 'Tailwind, from the house combine URL');
  assert.match(page, /daisyui@5/, 'daisyUI, from the house combine URL');
  assert.match(page, /cdn\.jsdelivr\.net\/combine\//, 'one combine request, not several');

  // LIGHT, pinned on the root (html-style rule 19). daisyUI's CDN build has
  // no prefers-color-scheme default (5.8.1, measured 2026-11-19), so the pin
  // chooses the theme; it does not guard against the machine's setting.
  assert.match(page, /<html[^>]*data-theme="light"/, 'the theme is pinned on the root');

  // HOUSE RULE 4: the panes divide a viewport, and exactly one opts into
  // overflow, which is the whole of what "one scroll region" means.
  assert.match(page, /fixed inset-0 grid grid-rows-\[auto_auto_1fr_auto\]/,
    'the root is the rule-4 shape');
  assert.match(page, /<body[^>]*\boverflow-hidden\b/, 'the document itself must not scroll');
  const scrollers = page.match(/overflow-y-auto/g) || [];
  assert.equal(scrollers.length, 1, 'exactly one pane may scroll; found ' + scrollers.length);
});

test('the kit stays the model: no second stylesheet, no second DOM', async () => {
  // The window is a page and owns its view. This is what stops the kit growing
  // a private copy of a stylesheet and a renderer, which is where the dark
  // theme and the double scrollbar came from.
  // It opens the page by NAVIGATION, never by writing a document: measured
  // 2026-09-10, a document written into a blank window loads no external
  // subresource at all, so a written window can never be on the house stack.
  const w = boot(), popup = makeWindow().window, asked = [], opened = [];
  const blank = popup.document.documentElement.outerHTML;
  // own way: this is the loader's gh.get, which reads one file, not a GitHub client
  w.gh = { get: async (p) => { asked.push(p); return { text: 'THE PAGE' }; } };
  w.URL.createObjectURL = (blob) => 'blob:' + blob.size;
  w.open = (url) => { opened.push(url); return popup; };
  w.Probe.arm(hostOf(w));
  await tick();
  assert.deepEqual(asked, ['pages/probe-window.html'], 'fetched at whatever ref the kit itself was loaded from, so it needs no deploy');
  assert.equal(w.Probe.openWindow(), true);
  w.Probe.log('while open', 'x');
  assert.deepEqual(opened, ['blob:8'], 'it opens the page source as a blob');
  assert.equal(popup.document.documentElement.outerHTML, blank, 'and puts neither a stylesheet nor an element in the window');
  w.Probe.closeWindow();
  w.Probe.stop();
});

test('the window page is asked for again after a failed fetch, and never on a phone', async () => {
  const w = boot(), notes = [], jobs = [];
  let answers = [() => { throw new Error('Load failed'); }, () => ({ text: 'THE PAGE' })];
  // own way: this is the loader's gh.get, which reads one file, not a GitHub client
  w.gh = { get: async () => answers.shift()() };
  w.__note = (e, about) => notes.push(e.message + ' | ' + about.where);
  w.__job = (name, o, fn) => { jobs.push(name); return fn(); };
  w.URL.createObjectURL = () => 'blob:1';
  w.open = () => makeWindow().window;
  w.Probe.arm(hostOf(w));
  await tick();
  assert.deepEqual(notes, ['Load failed | kits/probe.js']);
  assert.equal(w.Probe.openWindow(), false, 'nothing to open yet, and the page is asked for');
  await tick();
  assert.equal(w.Probe.openWindow(), true);
  assert.deepEqual(jobs, ['Probe window page', 'Probe window page']);
  w.Probe.stop();

  const phone = boot();
  let asked = 0;
  phone.matchMedia = (q) => ({ matches: q.includes('coarse') });
  // own way: as above
  phone.gh = { get: async () => { asked++; return { text: '' }; } };
  phone.Probe.arm(hostOf(phone));
  await tick();
  assert.equal(asked, 0, 'no key opens it there');
  phone.Probe.stop();
});

test('the trace is cut to its room with one measurement', () => {
  const w = boot({ search: '?probe=on' });
  let read = 0;
  const heights = { scrollHeight: (n) => n * 10, clientHeight: () => 105 };
  for (const [k, of] of Object.entries(heights)) Object.defineProperty(w.HTMLElement.prototype, k, { configurable: true,
    get() { if (this.className === 'wt-p-tail') read++; return of(this.childElementCount); } });
  for (let i = 0; i < 40; i++) w.Probe.log('line' + i);
  read = 0;
  w.Probe.log('newest');
  const tail = w.document.querySelector('.wt-p-tail');
  const lines = [...tail.children].map((l) => l.textContent);
  assert.equal(lines.length, 10);
  assert.match(lines.at(-1), /newest/);
  assert.ok(read <= 4, read + ' measurements');
  w.Probe.stop();
});

test('a live line is read at draw time, not at registration', () => {
  const w = boot({ search: '?probe=on' });
  let n = 0;
  w.Probe.watch('count', () => 'n=' + n);
  n = 7;
  w.Probe.log('tick');
  assert.match(w.document.getElementById('wt-probe').textContent, /n=7/,
    'a watcher caching its value at registration would still say n=0');
});

test('the trace keeps order, deltas and a bounded tail', () => {
  const w = boot({ search: '?probe=on' });
  const now = performance.now;
  w.Probe.log('one', 'a');
  performance.now = () => now.call(performance) + 2000;
  try { w.Probe.log('two', 'b'); } finally { performance.now = now; }
  const t = w.Probe.trace();
  assert.equal(t.at(-2).tag, 'one');
  assert.equal(t.at(-1).tag, 'two');
  assert.ok(t.at(-1).t >= t.at(-2).t, 'stamps must not go backwards');
  assert.ok(t.at(-1).d >= 2, 'each entry carries its delta from the one before');
  w.Probe.unhost();
  for (let i = 0; i < 500; i++) w.Probe.log('fill', i);
  assert.ok(w.Probe.trace().length <= 400, 'the retained trace is bounded');
});

test('panel-tip.js reports every branch it takes, refusals included', async (t) => {
  const w = boot({ search: '?probe=on' });
  const time = fakeClock(t, w);
  const seen = [];
  const chained = w.__panelTipProbe;              // the probe's own listener
  w.__panelTipProbe = (tag, el, d) => { seen.push(tag); chained(tag, el, d); };

  const pop = w.document.getElementById('pop');
  const trigger = w.document.getElementById('trigger');
  let closed = 0;
  const wired = w.PanelTip.wire(pop, { onClose: () => { closed++; }, except: ['[data-obs]'], label: 'note card' });
  assert.ok(seen.includes('wire:on'), 'the attach is reported, with the panel named');

  // A press on the trigger is NOT a press outside, and the refusal is the
  // line that says so. Without it, a card that stayed open on a press looks
  // the same as one whose listener never ran.
  trigger.dispatchEvent(new w.Event('pointerdown', { bubbles: true, cancelable: true }));
  assert.ok(seen.includes('press:except'), 'the except-match refusal is reported');
  assert.equal(closed, 0);

  // And the press that does close it.
  w.document.body.dispatchEvent(new w.Event('pointerdown', { bubbles: true, cancelable: true }));
  assert.ok(seen.includes('press:close'));
  assert.equal(closed, 1);

  // A scroll inside the panel is not a reason to close it, and says so.
  pop.firstElementChild.dispatchEvent(new w.Event('scroll', { bubbles: true }));
  assert.ok(seen.includes('scroll:inside'), 'the inside-scroll refusal is reported');
  assert.equal(closed, 1);

  // Escape closes it, and says so.
  w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.ok(seen.includes('key:esc'), 'the Escape close is reported');
  assert.equal(closed, 2);

  // A press inside, a pointer back on the trigger, a pointer that stays away,
  // the page scrolling and a resize; then the same scroll and resize over a
  // panel wired to ignore them.
  const send = (el, type) => el.dispatchEvent(new w.Event(type, { bubbles: true }));
  send(pop, 'pointerdown');
  send(w.document.body, 'pointerover'); send(trigger, 'pointerover');
  assert.equal(closed, 2);
  send(w.document.body, 'pointerover'); await time.advance(320);
  send(w.document, 'scroll'); send(w, 'resize');
  assert.equal(closed, 5);
  wired.detach();
  w.PanelTip.wire(pop, { onClose: () => { closed++; }, stale: false, label: 'note card' });
  send(w.document, 'scroll'); send(w, 'resize');
  assert.equal(closed, 5);
  assert.deepEqual([...new Set(seen)].sort(), ['gone:close', 'gone:off', 'key:esc', 'over:arm', 'over:close', 'over:near',
    'press:close', 'press:except', 'press:in', 'scroll:close', 'scroll:inside', 'scroll:off', 'wire:on']);

  // The trace carries them as card:<door>:<verdict>, which is the shape a
  // reader of the overlay is scanning for.
  const tags = w.Probe.trace().map((r) => r.tag);
  assert.ok(tags.some((t) => t.startsWith('card:press:')), 'card decisions reach the trace');
});

test('the geometry mode is reported as such, so a capture is not misread', () => {
  const w = boot({ search: '?probe=on' });
  const seen = [];
  const chained = w.__panelTipProbe;
  w.__panelTipProbe = (tag, el, d) => { seen.push([tag, d]); chained(tag, el, d); };
  const pop = w.document.getElementById('pop');
  w.PanelTip.wire(pop, { onClose() {}, stale: 'geometry', label: 'tip panel' });
  // A pointer arriving elsewhere must be reported as declined-by-mode rather
  // than silently ignored: "the pointer guard is off here" is the answer on a
  // note-kind panel, and a trace that omits it reads as a missing listener.
  w.document.body.dispatchEvent(new w.Event('pointerover', { bubbles: true }));
  const off = seen.filter(([t]) => t === 'over:off');
  assert.equal(off.length, 1, 'geometry mode declines the pointer guard, and says so');
  assert.equal(off[0][1].stale, 'geometry');
  assert.equal(off[0][1].name, 'tip panel', 'the label names the panel in the trace');
  // ONCE, because it is a fact about the panel rather than an event. Said per
  // move it buries the arm and the close under one line per mouse twitch.
  for (let i = 0; i < 5; i++) w.document.body.dispatchEvent(new w.Event('pointerover', { bubbles: true }));
  assert.equal(seen.filter(([t]) => t === 'over:off').length, 1,
    'the mode is reported once per wired panel, not once per pointer move');
});

test('a repeat is one line with a count, so a flood cannot fill the tail', () => {
  const w = boot({ search: '?probe=on' });
  w.Probe.log('win:scroll', 'document');
  for (let i = 0; i < 40; i++) w.Probe.log('win:scroll', 'document');
  const t = w.Probe.trace();
  assert.equal(t.length, 2, 'probe:on, then one coalesced run');
  assert.equal(t.at(-1).n, 41);
  assert.match(w.document.getElementById('wt-probe').textContent, /×41/);
  // A different detail is a different fact and starts its own line.
  w.Probe.log('win:scroll', 'div.list');
  assert.equal(w.Probe.trace().length, 3);
});

test('panel-tip.js costs nothing and says nothing with no listener attached', () => {
  const w = boot({ search: '', withCard: true });   // probe off: no hook installed
  assert.equal(w.__panelTipProbe, undefined);
  const pop = w.document.getElementById('pop');
  // The whole contract of the hook: with nobody listening the guards behave
  // exactly as before and nothing throws.
  let closed = 0;
  assert.doesNotThrow(() => {
    w.PanelTip.wire(pop, { onClose: () => { closed++; }, except: ['[data-obs]'] });
    w.document.body.dispatchEvent(new w.Event('pointerdown', { bubbles: true, cancelable: true }));
  });
  assert.equal(closed, 1, 'the dismissal contract is unchanged when nothing is watching');
});

test('filing fetches the reporter on the key press, and refuses in words', async () => {
  const w = boot({ search: '?probe=on' });
  // No gh, no reporter: the refusal names which of the two is missing, since
  // "it did not file" is the least useful thing a diagnostic can say.
  let r = await w.Probe.file();
  assert.equal(r.ok, false);
  assert.equal(r.why, 'no gh on this page');

  // With a loader present the kit fetches page-report.js rather than asking
  // every adopting page to carry a writer most loads never reach.
  const asked = [];
  w.gh = { load: (p) => { asked.push(p); w.PageReport = { watch() { this.watching = true; }, send: async (d) => ({ ok: true, path: 'logs/page/x.json', doc: d }) }; return Promise.resolve(); } };
  r = await w.Probe.file('probe:test');
  assert.deepEqual(asked, ['kits/page-report.js']);
  assert.equal(r.ok, true);
  assert.equal(r.doc.reason, 'probe:test');
  assert.equal(w.PageReport.watching, undefined, 'one capture filed by hand does not turn reporting on');
  assert.equal(r.doc.probeId, w.Probe.id, 'the filed capture carries the overlay id');
  assert.match(w.document.getElementById('wt-probe').textContent, /filed/,
    'and the overlay says so, so the screenshot proves the capture landed');
});

test('a filed capture carries what a screenshot cannot, joined by the load id', () => {
  const w = boot({ search: '?probe=on' });
  w.Probe.watch('obs', () => 'open=true pinned=false');
  w.Probe.log('card:over:arm', 'note card ms=220');
  const s = w.Probe.state();
  assert.equal(s.probeId, w.Probe.id, 'the capture and the overlay carry one id');
  // The capture is spread over PageReport's own document, so it must not
  // carry a key the reporter owns. `at` is the reporter's ISO stamp and a
  // number here broke the write inside it.
  assert.equal('at' in s, false, 'the capture may not shadow the reporter\'s own keys');
  assert.equal(typeof s.probeAt, 'number');
  assert.equal(s.live.obs, 'open=true pinned=false');
  assert.ok(Array.isArray(s.trace) && s.trace.length, 'the whole trace files, not the drawn tail');
  assert.equal(typeof s.conditions.hover, 'boolean');
  runLib(w, 'lib/kits/page-report.js');
  const filed = w.PageReport.collect(s);
  assert.equal(filed.environment.ua, w.navigator.userAgent, 'the browser facts stand beside the probe\'s');
  assert.equal(filed.conditions, s.conditions);
  w.document.elementFromPoint = () => w.document.getElementById('trigger');
  w.document.dispatchEvent(new w.MouseEvent('pointermove', { clientX: 12, clientY: 34, bubbles: true }));
  const { x, y, under } = w.Probe.state().pointer;
  assert.deepEqual([x, y], [12, 34]);
  assert.match(under, /trigger/, 'what the pointer was over is part of the capture');
});

test('a draw queued before stop() does not bring the overlay back', () => {
  // The FAB's Probe tab turns the probe off when the reader taps another tab;
  // that tap is logged first, which queues a draw for the next frame, so the
  // frame lands after stop() and found no live check before it.
  const w = boot({ search: '' });
  const frames = [];
  w.requestAnimationFrame = (fn) => { frames.push(fn); return frames.length; };
  w.Probe.arm(hostOf(w));
  frames.splice(0).forEach((f) => f());
  w.Probe.log('tap', 'queued');
  assert.ok(frames.length, 'the log queued a draw');
  w.Probe.stop();
  let asked = 0;
  w.__probeWatch = () => { asked += 1; };
  frames.splice(0).forEach((f) => f());
  assert.equal(w.document.getElementById('wt-probe'), null, 'the queued frame draws nothing');
  assert.equal(asked, 0, 'and reads nothing from the page, as a draw does');
});
