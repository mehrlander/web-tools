// fab-bottom.test.mjs — the FAB's floor panel: a band along the foot of the
// window that holds the subjects (the page's own, New, Files, Threads, Standing), the tools
// (the console, the probe, notes) and Peek's readings when the
// menu's Peek starts it, opened on Front from the sidebar's one footer
// button. It takes turns with the sidebar on a phone, its header is the
// handle that sets its height, and the launcher stands on its top edge.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, tick, until, withTraffic } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
window.GH = fakeGH({ answers: { '': { default_branch: 'main' }, commits: [], pulls: [] } }).GH;
const doc = window.document;
withTraffic(window);
const Alpine = await startAlpine(window, [
  'lib/vanilla-bundle.js', 'lib/kits/csv.js', 'lib/kits/guide-render.js', 'lib/kits/peek.js', 'lib/kits/swipe-deck.js', 'lib/kits/traffic-log.js', 'lib/alpineComponents/path-picker.js', 'lib/alpineComponents/traffic-view.js', 'lib/alpineComponents/fab.js', 'lib/alpineComponents/floor-matters.js', 'lib/alpineComponents/floor-questions.js', 'lib/alpineComponents/floor-standing.js',
]);

async function mountFab() {
  const host = doc.createElement('div');
  host.innerHTML = '<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="pages/index.html"></div>';
  doc.body.appendChild(host);
  Alpine.initTree(host);
  await tick(3);
  return { d: Alpine.$data(host.firstElementChild), host };
}
const wide = (on) => {
  const mm = window.matchMedia;
  window.matchMedia = (q) => ({ ...mm(q), matches: on && /min-width/.test(q) });
  return () => { window.matchMedia = mm; };
};

test('the sidebar has no floor panel footer; opening the panel lands on its first subject', async () => {
  for (const isWide of [false, true]) {
    const restore = wide(isWide);
    const { d, host } = await mountFab();
    try {
      d.toggle(); await tick(3);
      assert.equal(d.open, true);
      assert.equal(host.querySelector('[data-fab-footer]'), null, 'the footer is gone');
      d.close(); await tick(3);
      d.openPanel(); await tick(3);
      assert.equal(d.bottom, 'branches', 'it opens on the first subject, the page pill\'s page');
      assert.equal(d.open, false);
      const panel = host.querySelector('[data-fab-bottom]');
      assert.ok(panel && !panel.closest('[data-fab-viewport]'), 'the panel is its own surface, outside the sidebar');
      assert.match(panel.className, /bottom-0/);
      assert.equal(panel.getAttribute('aria-label'), 'Floor panel');
      if (!isWide) {
        d.toggle(); await tick(3);
        assert.equal(d.bottom, '', 'opening the sidebar on a phone puts the panel away');
      }
    } finally { restore(); host.remove(); }
  }
});

test('the launcher rests where its own page asks, above the standing strip', async () => {
  const { d, host } = await mountFab();
  try {
    assert.ok(d.footerLift > 0, 'the strip stands');
    assert.match(d.wrapStyle, new RegExp('^--fab-bottom:' + (d.HOME + d.footerLift) + 'px;'));
    doc.body.style.setProperty('--fab-bottom', '4.5rem');
    d.x += 1;   // anything that places it again
    assert.match(d.wrapStyle, new RegExp('^--fab-bottom:calc\\(4\\.5rem \\+ ' + d.footerLift + 'px\\);'), 'turn.html asked for this in vain');
  } finally { doc.body.style.removeProperty('--fab-bottom'); host.remove(); }
});

test('the launcher keeps its place while the floor panel opens, is dragged and shuts', async () => {
  const { d, host } = await mountFab();
  try {
    const home = d.wrapStyle;
    d.openFloor('branches'); await tick(2);
    assert.equal(d.wrapStyle, home, 'opened');
    for (const pct of [15, 50, 85]) { d.bottomPct = pct; await tick(1); assert.equal(d.wrapStyle, home, `dragged to ${pct}%`); }
    d.closeFloor(); await tick(2);
    assert.equal(d.wrapStyle, home, 'shut');
  } finally { host.remove(); }
});

test('the New pill carries no New-badge review chip and no count of waiting headlines', async () => {
  // Every unit marked new, as the app's retired newMark answered while a
  // data/new-material.csv row waited for review (retired 2026-12-16).
  window.__app = { newMark: () => 'new', newShow() {} };
  const { d, host } = await mountFab();
  try {
    d.openFloor('branches'); await tick(3);
    const pill = host.querySelector('[data-fab-bottom-new]');
    assert.ok(pill);
    assert.equal(pill.querySelector('[data-new-chip]'), null, 'no New chip on the New pill');
    assert.doesNotMatch(pill.innerHTML, /fab\/recent/, 'nothing on the pill reads the review store');
    assert.equal(pill.querySelector('[data-fab-news-count]'), null, 'no waiting-headlines count, until walkthroughs exist (the owner, 2026-12-08)');
    assert.equal(pill.querySelector('span').textContent.trim(), 'New');
  } finally { host.remove(); delete window.__app; }
});

test('the bar names the subjects as pills, and the footer carries the tools, Peek always among them', async () => {
  const { d, host } = await mountFab();
  try {
    d.openFloor('search'); await tick(3);
    const head = host.querySelector('[data-fab-bottom-head]');
    assert.match(head.className, /\bbg-blue-900\b/);
    assert.match(head.className, /\btext-blue-50\b/);
    const pills = [...head.querySelectorAll('[data-fab-bottom-tabs] [role="tab"]')];
    assert.equal(pills.map(p => p.querySelector('span').textContent).join(), 'index.html,New,Files,Threads,Propositions,Standing,Prompts,Stage,Traffic', 'the page pill, named for the page in view, then the subjects, and nothing else');
    for (const p of pills) assert.doesNotMatch(p.innerHTML, /sr-only/, 'no pill hides its name');
    assert.ok(head.querySelector('[data-fab-floor-time]'), 'the time is in the header');
    assert.ok(head.firstElementChild.nextElementSibling, 'and leads it, after the grip');
    // The owner, 2026-12-08: a footer replaced the gear and its subheader.
    assert.equal(head.querySelector('[data-fab-floor-gear]'), null, 'no gear on the bar');
    assert.equal(host.querySelector('[data-fab-floor-tools]'), null, 'and no subheader');
    const tools = host.querySelector('[data-fab-floor-footer]');
    assert.equal(tools.parentElement, host.querySelector('[data-fab-bottom]'), 'the footer is the panel\'s own row');
    assert.equal(tools.parentElement.lastElementChild, tools, 'at its bottom');
    // The owner, 2026-12-08: the footer is shorter than the header's old
    // 24px and light; only the header stays dark, as the divider.
    assert.match(tools.className, /\bbg-base-200\b/, 'the footer is light');
    assert.match(tools.className, /\bborder-t\b/, 'with a rule above it');
    assert.doesNotMatch(tools.className, /\bbg-blue-\d/, 'and not dark');
    assert.match(tools.className, /(^|\s)h-5(\s|$)/, 'and 20px tall');
    assert.notEqual(tools.style.display, 'none', 'and shows with a subject open');
    assert.equal([...tools.querySelectorAll('[role="tab"]')].map(b => b.getAttribute('aria-label')).join(), 'Console,Probe,Notes,Peek');
    const peek = tools.querySelector('[data-fab-bottom-peek]');
    assert.equal(d.peekHosted, false);
    assert.notEqual(peek.style.display, 'none', 'Peek is offered before it has ever run');
    let peeked = 0; const was = d.openPeek; d.openPeek = () => { peeked++; };
    peek.click(); await tick(2);
    d.openPeek = was;
    assert.equal(peeked, 1, 'and its button starts Peek');
    tools.querySelector('[data-fab-bottom-console]').click(); await tick(2);
    assert.equal(d.bottom, 'console');
    assert.equal(tools.querySelector('[data-fab-bottom-console]').getAttribute('aria-selected'), 'true', 'the tool showing is marked');
    d.noteLoaded = true; d.notesList = [{ text: 'a' }, { text: 'b' }]; await tick(2);
    assert.equal(tools.querySelector('[data-fab-notes-count]').textContent, '2', 'the Notes tool counts the page\'s notes');
    d.openFloor('threads'); await tick(2);
    assert.notEqual(tools.style.display, 'none', 'a subject keeps the footer');
    d.openFloor('console'); await tick(2);
    d.closeFloor(); await tick(2);
    d.openPanel(); await tick(2);
    assert.equal(d.bottom, 'console', 'a drag into the bottom zone reopens the view shown last');
    d.bottomLast = ''; d.closeFloor(); await tick(2); d.bottomLast = '';
    d.openPanel(); await tick(2);
    assert.equal(d.bottom, 'branches', 'or the first subject, the page pill\'s, when none has shown');
    d.closeFloor(); await tick(2);
    d.openFloor('front'); await tick(2);
    assert.equal(d.bottom, 'new', 'Front, a name from before, opens New');
    d.openFloor('comment'); await tick(2);
    assert.equal(d.bottom, 'notes', 'and Comment opens Notes');
    d.openFloor('recent'); await tick(2);
    assert.equal(d.bottom, 'new', 'Recent, the Renders page merged into New, opens New');
    d.openFloor('renders'); await tick(2);
    assert.equal(d.bottom, 'new');
  } finally { host.remove(); }
});

test('the subjects are pages of one sideways snap track, each scrolling on its own, and a settled swipe names its page', async () => {
  const { d, host } = await mountFab();
  try {
    // A page is drawn once shown (fab.js, floorDrawn): show both that scroll a list inside.
    d.openFloor('matters'); await tick(4);
    d.openFloor('search'); await until(() => host.querySelector('[data-fab-search-list]'), 'the Files page');
    const track = host.querySelector('[data-fab-floor-track]');
    assert.match(track.className, /\bsnap-x\b/); assert.match(track.className, /\bsnap-mandatory\b/);
    assert.match(track.className, /\boverflow-x-auto\b/);
    const pages = [...track.querySelectorAll(':scope > [data-fab-floor-page]')];
    assert.equal(pages.map(p => p.dataset.fabFloorPage).join(), 'branches,new,search,threads,matters,standing,prompts,stage,traffic', 'one page per pill, in the bar\'s order, the page\'s own first');
    assert.equal(pages.map(p => p.dataset.fabFloorPage).join(), d.FLOOR_SUBJECTS.join(), 'the track is FLOOR_SUBJECTS');
    for (const p of pages) assert.ok(p.hasAttribute('data-slide'), 'each page is a slide of the strip driver (kits/swipe-deck.js)');
    for (const p of pages) {
      assert.match(p.className, /\bsnap-start\b/);
      // A page scrolls on its own, or (Matters) holds its head still and
      // scrolls one list inside its bounded height.
      if (/\boverflow-hidden\b/.test(p.className)) assert.ok(p.querySelector('.min-h-0.overflow-y-auto'), p.dataset.fabFloorPage + ': a bounded page scrolls a list inside');
      else assert.match(p.className, /\boverflow-y-auto\b/);
      assert.match(p.className, /\bw-full\b/);
    }
    assert.equal(host.querySelector('[data-fab-front]'), null, 'Front\'s stacked scroll is gone');
    // jsdom lays nothing out and keeps scrollLeft at 0: give the track a
    // width and a scroll position of its own, and each page a box where that
    // scroll puts it, as the strip driver (kits/swipe-deck.js) measures.
    let left = 0;
    Object.defineProperty(track, 'clientWidth', { value: 390, configurable: true });
    Object.defineProperty(track, 'scrollLeft', { get: () => left, set: (v) => { left = v; }, configurable: true });
    track.getBoundingClientRect = () => ({ left: 0, top: 0, width: 390, height: 300, right: 390, bottom: 300 });
    pages.forEach((p, i) => { p.getBoundingClientRect = () => ({ left: i * 390 - left, top: 0, width: 390, height: 300, right: (i + 1) * 390 - left, bottom: 300 }); });
    const settle = async (key) => { track.dispatchEvent(new window.Event('scroll')); await until(() => d.bottom === key, key + ' to be the page named'); await tick(2); };
    // Opening Search asked the strip to jump to its page, and the strip
    // retries until the track has a width (kits/swipe-deck.js, jump). Wait
    // for that jump to land, or on a slow runner it lands mid-swipe and
    // scrolls the track back to Search.
    await until(() => left === 2 * 390, 'the opening jump to Search');
    // A swipe that settles on the fourth page names Threads.
    left = 3 * 390; await settle('threads');
    assert.equal(head(host).querySelector('[data-fab-bottom-threads]').getAttribute('aria-selected'), 'true', 'and its pill is marked');
    // The page nearest the track's edge is the one named.
    left = 4 * 390 - 40; await settle('matters');
    d.openFloor('console');
    await until(() => track.style.display === 'none', 'the track to hide behind a tool');
  } finally { host.remove(); }
});
const head = (host) => host.querySelector('[data-fab-bottom-head]');

test('on a wide screen the panel spans the width under an open sidebar, which ends at its top edge', async () => {
  const restore = wide(true);
  const { d, host } = await mountFab();
  try {
    d.toggle(); await tick(3);
    d.consoleOpen = !d.consoleOpen; await tick(3);
    assert.equal(d.open, true, 'both stay up');
    assert.equal(d.bottom, 'console');
    assert.doesNotMatch(host.querySelector('[data-fab-bottom]').className, /sm:right-/, 'the panel keeps the full width');
    const drawer = host.querySelector('[data-fab-viewport] > div');
    assert.match(drawer.className, /sm:bottom-\[var\(--fab-floor\)\]/, 'the sidebar ends at the panel\'s top edge');
    d.bottomPct = 50; await tick(2);
    assert.equal(drawer.style.getPropertyValue('--fab-floor'), '50%', 'following the header as it is dragged');
    assert.equal(d.yShown, 0, 'and the launcher stays put');
    d.consoleOpen = !d.consoleOpen; await tick(2);
    assert.equal(d.bottom, '', 'the row puts it away again');
    assert.doesNotMatch(drawer.className, /sm:bottom-/, 'and the sidebar runs full height again');
  } finally { restore(); host.remove(); }
});

test('the launcher keeps its place over the panel, which runs to the edge, and the fab-open event still reaches the console', async () => {
  // The owner, 2026-12-03: "We don't adjust for the FAB. It sits on top of
  // whatever else is there." No gutter, whatever the launcher is doing.
  const { d, host } = await mountFab();
  try {
    window.dispatchEvent(new window.CustomEvent('web-tools:open-drawer', { detail: { console: true } })); await tick(3);
    assert.equal(d.bottom, 'console', 'a caller asking for the console gets it');
    assert.equal(d.yShown, 0, 'the panel does not lift the launcher');
    const cls = () => host.querySelector('[data-fab-bottom]').className;
    for (const [why, set, reset] of [
      ['in its corner', () => {}, () => {}],
      ['hidden from the menu', () => { d.hidden = true; }, () => { d.hidden = false; }],
      ['dragged to the left', () => { d.x = -400; }, () => { d.x = 0; }],
      ['docked in a walkthrough', () => { d.lookSlot = { left: 20, top: 600 }; }, () => { d.lookSlot = null; }],
    ]) {
      set(); await tick(2);
      assert.match(cls(), /\bright-0\b/, why + ': the panel runs to the edge');
      assert.doesNotMatch(cls(), /right-20/, why + ': no gutter');
      reset(); await tick(2);
    }
    // Drawn over the panel: the launcher's layer is above the panel's.
    const z = (el) => Number((el.className.match(/z-\[(\d+)\]/) || [])[1]);
    assert.ok(z(host.querySelector('[data-fab-wrap]')) > z(host.querySelector('[data-fab-bottom-viewport]')), 'the launcher sits above the panel');
    d.closeFloor(); await tick(2);
    assert.equal(d.yShown, 0);
  } finally { host.remove(); }
});

test('the panel opens at its default height for the width, and keeps a height the reader set', async () => {
  const { d, host } = await mountFab();
  let restore = () => {};
  try {
    try { window.localStorage.clear(); } catch (e) {}
    d.openFloor('console'); await tick(3);
    assert.equal(d.bottomPct, 38, 'a phone keeps 38%');
    assert.equal(host.querySelector('[data-fab-bottom]').style.height, '38%');
    d.closeFloor(); await tick(2);
    restore = wide(true);
    d.openFloor('console'); await tick(3);
    assert.equal(d.bottomPct, 28, 'a wide screen opens lower');
    d.closeFloor(); await tick(2);
    window.localStorage.setItem('wt:fab-bottom-height:wide', '50');
    d.openFloor('console'); await tick(3);
    assert.equal(d.bottomPct, 50, 'a height kept in this browser wins');
  } finally { restore(); try { window.localStorage.clear(); } catch (e) {} host.remove(); }
});

// A pointer event jsdom can dispatch: it has no PointerEvent, so a
// MouseEvent carries the pointer's id. `at` sets its time in ms, for a drag whose
// speed matters.
const pointer = (type, y, x = 100, at) => {
  const e = new window.MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 });
  Object.defineProperty(e, 'pointerId', { value: 1 });
  if (at !== undefined) Object.defineProperty(e, 'timeStamp', { value: at });
  return e;
};

test('the header is the handle: a vertical drag sets the height and keeps it, a tap on a pill stays a tap, a tap on bare ground closes', async () => {
  const { d, host } = await mountFab();
  try {
    try { window.localStorage.clear(); } catch (e) {}
    d.openFloor('branches'); await tick(3);
    assert.ok(!host.querySelector('[data-fab-bottom-splitter]'), 'no separate drag-splitter');
    const head = host.querySelector('[data-fab-bottom-head]');
    const vp = host.querySelector('[data-fab-bottom-viewport]');
    vp.getBoundingClientRect = () => ({ top: 0, left: 0, width: 400, height: 1000, right: 400, bottom: 1000 });
    const threads = head.querySelector('[data-fab-bottom-threads]');
    // A tap: down and up with no movement switches views.
    threads.dispatchEvent(pointer('pointerdown', 600)); threads.dispatchEvent(pointer('pointerup', 600));
    threads.click(); await tick(2);
    assert.equal(d.bottom, 'threads', 'a tap on a pill switches views');
    // A sideways move is not a drag.
    threads.dispatchEvent(pointer('pointerdown', 600, 100)); threads.dispatchEvent(pointer('pointermove', 603, 160));
    assert.equal(d.floorDragging, false, 'sideways is the pills\' scroll');
    threads.dispatchEvent(pointer('pointerup', 603, 160));
    // A drag up by 200px of a 1000px layer adds 20 points.
    const front = head.querySelector('[data-fab-bottom-branches]');
    front.dispatchEvent(pointer('pointerdown', 600));
    front.dispatchEvent(pointer('pointermove', 590));
    front.dispatchEvent(pointer('pointermove', 400));
    assert.equal(d.floorDragging, true);
    assert.equal(Math.round(d.bottomPct), 58);
    front.dispatchEvent(pointer('pointerup', 400));
    front.click(); await tick(2);
    assert.equal(d.bottom, 'threads', 'the click a drag ends with does not switch views');
    assert.equal(window.localStorage.getItem('wt:fab-bottom-height:narrow'), '58', 'and the height is kept');
    // Dragged under 15%, the panel goes away and the kept height stands.
    const drag = (from, to, ms) => {
      head.dispatchEvent(pointer('pointerdown', from, 100, 0));
      head.dispatchEvent(pointer('pointermove', to, 100, ms));
      head.dispatchEvent(pointer('pointerup', to, 100, ms + 50));
    };
    drag(400, 950, 1000); await tick(2);
    assert.equal(d.bottom, '', 'a slow drag to the floor puts it away');
    d.openFloor('branches'); await tick(2);
    assert.equal(d.bottomPct, 58, 'and it comes back at the kept height');
    drag(400, 500, 1000); await tick(2);
    assert.equal(d.bottom, 'branches', 'a slow drag that stops at 48% only resizes');
    drag(400, 500, 20); await tick(2);
    assert.equal(d.bottom, '', 'a fling down puts it away from any height');
    window.localStorage.setItem('wt:fab-bottom-height:narrow', '58');
    d.openFloor('branches'); await tick(2);
    // The grip takes the arrow keys, and draws nothing until keyboard focus.
    const grip = head.querySelector('[data-fab-floor-grip]');
    assert.match(grip.className, /(^|\s)opacity-0(\s|$)/, 'no handle shows on the header');
    assert.match(grip.className, /\bfocus-visible:opacity-100\b/);
    grip.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }));
    assert.equal(d.bottomPct, 60);
    // A tap on the time keeps the panel up; a tap on the header's bare
    // ground puts it away (the owner, 2026-12-08).
    head.querySelector('[data-fab-floor-time]').click(); await tick(2);
    assert.equal(d.bottom, 'branches', 'the time keeps its own tap');
    head.click(); await tick(2);
    assert.equal(d.bottom, '', 'a tap on the bare header closes the panel');
  } finally { try { window.localStorage.clear(); } catch (e) {} host.remove(); }
});

// THE STANDING FOOTER (inquiry floor-footer-xquzyv): put away, the panel
// keeps its header in view, a tap on its bare ground or a drag up opens the
// panel, the page is padded so no row sits under it, and ?footer=0 hides it.
test('put away, the header stands as the footer: a tap or a drag up opens the panel, and the page makes room', async () => {
  const { d, host } = await mountFab();
  try {
    try { window.localStorage.clear(); } catch (e) {}
    await until(() => doc.body.style.paddingBottom, 'the footer to stand');
    const panel = host.querySelector('[data-fab-bottom]');
    const head = host.querySelector('[data-fab-bottom-head]');
    assert.equal(d.footerOn, true, 'the footer stands by default');
    assert.equal(d.bottom, '');
    assert.ok(panel.hasAttribute('data-fab-standing-footer'), 'the put-away panel is the footer');
    assert.doesNotMatch(panel.className, /(^|\s)translate-y-full(\s|$)/, 'it does not slide out of view');
    assert.match(panel.className, /pointer-events-auto/, 'and takes taps');
    assert.equal(panel.getAttribute('aria-hidden'), 'false');
    assert.match(doc.body.style.paddingBottom, /safe-area-inset-bottom/, 'the page is padded by the footer and the safe area');
    assert.ok(d.footerLift > 0, 'and the launcher rests above it');
    assert.equal(doc.documentElement.style.getPropertyValue('--deck-bottom'), `calc(${d.footerLift}px + env(safe-area-inset-bottom, 0px))`, 'a deck ends above it');
    assert.equal(d.clockOn, true, 'the clock runs in the footer');
    assert.ok(head.querySelector('[data-fab-footer-tool="console"]'), 'the console tool stands at the right');
    assert.ok(head.querySelector('[data-fab-footer-tool="notes"]'), 'as does notes');
    head.click(); await tick(2);
    assert.equal(d.bottom, 'branches', 'a tap on the bare footer opens the panel on its first subject, the page pill\'s');
    assert.equal(panel.hasAttribute('data-fab-standing-footer'), false);
    head.click(); await tick(2);
    assert.equal(d.bottom, '', 'and a tap on the open header puts it away, as #1971 made it');
    assert.equal(d.clockOn, true, 'the clock keeps running');
    head.querySelector('[data-fab-bottom-branches]').click(); await tick(2);
    assert.equal(d.bottom, 'branches', 'a pill on the footer opens the panel on its view');
    d.closeFloor(); await tick(2);
    // A drag up pulls it open from the footer's height; a drag down does nothing.
    const vp = host.querySelector('[data-fab-bottom-viewport]');
    vp.getBoundingClientRect = () => ({ top: 0, left: 0, width: 400, height: 1000, right: 400, bottom: 1000 });
    head.dispatchEvent(pointer('pointerdown', 990)); head.dispatchEvent(pointer('pointermove', 1000));
    assert.equal(d.bottom, '', 'a drag down on the footer opens nothing');
    head.dispatchEvent(pointer('pointerup', 1000)); await tick(2);
    assert.equal(d.bottom, '');
    head.dispatchEvent(pointer('pointerdown', 990));
    head.dispatchEvent(pointer('pointermove', 980));
    head.dispatchEvent(pointer('pointermove', 600));
    assert.equal(d.bottom, 'branches', 'a drag up opens the panel on the view it showed last');
    assert.equal(Math.round(d.bottomPct), 39, 'at the height the pointer reached');
    head.dispatchEvent(pointer('pointerup', 600)); await tick(2);
    assert.equal(window.localStorage.getItem('wt:fab-bottom-height:narrow'), '39', 'and keeps it');
    d.closeFloor(); await tick(2);
    d._footerPad(false);
    assert.equal(doc.body.style.paddingBottom, '', 'going, the footer gives the page its padding back');
    assert.equal(d.footerLift, 0);
    assert.equal(doc.documentElement.style.getPropertyValue('--deck-bottom'), '');
  } finally { try { window.localStorage.clear(); } catch (e) {} host.remove(); }
});

test('?footer=0 on the address hides the footer for that load', async () => {
  window.history.replaceState(null, '', '?footer=0');
  const { d, host } = await mountFab();
  try {
    await tick(3);
    assert.equal(d.footerOn, false);
    assert.match(host.querySelector('[data-fab-bottom]').className, /(^|\s)translate-y-full(\s|$)/, 'the put-away panel leaves the window');
  } finally { window.history.replaceState(null, '', window.location.pathname); host.remove(); }
});

test('the menu\'s Peek reads into the panel, which stays on the bottom edge whatever Peek asks, and putting the panel away ends it', async () => {
  const { d, host } = await mountFab();
  try {
    await d.openPeek(); await tick(3);
    assert.equal(window.Peek.enabled, true);
    assert.equal(d.bottom, 'peek');
    assert.equal(d.peekHosted, true);
    const hostEl = host.querySelector('[data-fab-peek-host]');
    assert.ok(hostEl.querySelector('[data-peek-panel]'), 'Peek\'s readings are inside the panel');
    assert.equal(doc.body.querySelectorAll(':scope > [data-peek-panel]').length, 0, 'and Peek drew no band of its own');
    assert.equal(doc.documentElement.hasAttribute('data-peek-open'), false, 'nor announced one');
    window.Peek.select(doc.body); await tick(1);
    host.querySelector('[data-peek-act="dock"]').click(); await tick(2);
    const panel = host.querySelector('[data-fab-bottom]');
    assert.match(panel.className, /\bbottom-0\b/, 'Peek\'s request for the other edge leaves the panel on the bottom');
    assert.doesNotMatch(panel.className, /\btop-0\b/);
    assert.equal(d.yShown, 0, 'and the launcher keeps its place');
    d.consoleOpen = !d.consoleOpen; await tick(2);
    assert.equal(d.bottom, 'console', 'the console shares the panel');
    assert.equal(window.Peek.enabled, true, 'without ending Peek');
    d.consoleOpen = !d.consoleOpen; await tick(2);
    assert.equal(d.bottom, 'peek', 'closing the console goes back to Peek');
    d.closeFloor(); await tick(2);
    assert.equal(window.Peek.enabled, false, 'putting the panel away ends Peek');
    assert.equal(d.peekHosted, false);
    await d.openPeek(); await tick(3);
    window.Peek.disable(); await tick(2);
    assert.equal(d.bottom, '', 'and Peek ending on its own puts the panel away');
  } finally { if (window.Peek?.enabled) window.Peek.disable(); host.remove(); }
});

test('the Probe pill shows with no probe armed', async () => {
  const { d, host } = await mountFab();
  try {
    d.openFloor('console'); await tick(3);
    const tab = host.querySelector('[data-fab-bottom-probe]');
    assert.ok(tab && tab.style.display !== 'none', 'the Probe pill shows with no probe armed');
  } finally { host.remove(); }
});

test('leaving the Probe tab turns the probe off, unless its trace is held', async () => {
  const { d, host } = await mountFab();
  let offs = 0;
  const off = d.probeOff;
  d.probeOff = function () { offs++; this.probeArmed = false; };
  try {
    d.probeArmed = true; d.openFloor('probe'); await tick(2);
    d.openFloor('console'); await tick(2);
    assert.equal(offs, 1, 'tabbing away turns it off');
    d.probeArmed = true; d.probeHeld = true; d.openFloor('probe'); await tick(2);
    d.closeFloor(); await tick(2);
    assert.equal(offs, 1, 'a held trace stays on');
  } finally { d.probeOff = off; d.probeArmed = false; d.probeHeld = false; host.remove(); }
});


test('retired floor Calls links and saved state recover on New without a Calls page', async () => {
  const { d, host } = await mountFab();
  const session = '01Ug8CXAtTdCAqhzUhcYETSa';
  try {
    window.localStorage.setItem('fab-floor-dock', 'calls');
    d.floorAddress({ tab: 'calls', session }); await tick(4);
    assert.equal(d.bottom, 'new', 'old floor Calls addresses open New');
    assert.equal(d.pagesSession, session, 'the New session filter survives the alias');
    assert.equal(d.floorDock, '', 'a retired page cannot remain docked');
    assert.equal(window.localStorage.getItem('fab-floor-dock'), null, 'and its saved dock is removed');
    assert.equal(host.querySelector('[data-fab-bottom-calls]'), null, 'no Calls pill');
    assert.equal(host.querySelector('[data-fab-floor-page="calls"]'), null, 'and no swipe-reachable Calls page');
    assert.equal(host.querySelector('[data-fab-call-section="released"]'), null, 'released document history left with the retired pane');
    assert.ok(!d._floorKeys().includes('calls'));
    assert.ok(!window.FabParts.floorViews.some(v => v.key === 'calls'), 'the structure model matches the visible pages');
    assert.equal(d.loadCalls, undefined, 'the floor no longer reads its own Calls preview');
    d.closeFloor(); await tick(2); d.bottomLast = 'calls';
    d.openPanel(); await tick(2);
    assert.equal(d.bottom, 'new', 'the last-page alias also recovers');
    d.closeFloor(); await tick(2); d.bottomLast = 'missing-page';
    d.openPanel(); await tick(2);
    assert.equal(d.bottom, 'branches', 'an unavailable last page falls back to the landing page, the page pill\'s');
  } finally { window.localStorage.removeItem('fab-floor-dock'); host.remove(); }
});

// THE STANDING TAB is the tab, so it carries no section head and no count
// (the owner, 2026-12-15). Its list takes the Finds page's two columns from
// @2xl and scrolls inside the page, with the link to each session's workers
// under it.
test('the Standing tab has no count badge or section head, lists in two columns, and scrolls its list', async () => {
  const { d, host } = await mountFab();
  try {
    d.openFloor('standing');
    await until(() => host.querySelector('[data-fab-standing-workers]'), 'the Standing page');
    const pill = host.querySelector('[data-fab-bottom-standing]');
    assert.equal(pill.querySelector('.tabular-nums'), null, 'no count on the Standing pill');
    const page = host.querySelector('[data-fab-floor-page="standing"]');
    assert.ok(page.querySelector('[data-fab-floor-part="standing"]'), 'drawn by floor-standing.js, mounted once shown');
    const sec = page.querySelector('[data-fab-floor-standing]');
    assert.ok(sec);
    assert.equal(sec.querySelector('.ph-broadcast, button.uppercase'), null, 'no section head naming the tab again');
    const list = sec.querySelector('[data-fab-standing-list]');
    for (const c of ['grid', 'gap-x-6', '@2xl:grid-cols-2']) assert.ok(list.classList.contains(c), 'the Finds page\'s grid: ' + c);
    for (const c of ['flex-1', 'min-h-0', 'overflow-y-auto']) assert.ok(list.classList.contains(c), 'the list scrolls in the page: ' + c);
    const workers = sec.querySelector('[data-fab-standing-workers]');
    assert.ok(workers, 'pages/standing.html stays one tap away');
    assert.equal(workers.previousElementSibling, list, 'under the list');
    assert.match(workers.getAttribute('href') || '', /pages\/standing\.html/);
  } finally { host.remove(); }
});

// THE TRAFFIC PAGE is the Traffic view (alpineComponents/traffic-view.js),
// mounted by x-if only while the page shows. It reads gh-boot's in-memory
// ledgers and this browser's localStorage and must not fetch, since a tab
// switch is meant to be cheap; and it must leave no listener or clock behind
// once the page or the panel goes, since a self-rearming timer once held this
// file open until CI's limit.
test('the Traffic page mounts the Traffic view, fetches nothing, and leaves no timer behind', async () => {
  const t0 = Date.now() - 5000;
  window.__jobs = [{ id: 1, name: 'Sessions crawl', t: t0, end: t0 + 900, state: 'done', cause: 'arrival', calls: 2, wire: 2048, result: {} }];
  window.__traffic = [
    { n: 1, t: t0 + 100, url: 'https://api.github.com/repos/o/r/contents/a', method: 'GET', status: 200, wire: 1024, job: 1, where: '' },
    { n: 2, t: t0 + 200, url: 'https://api.github.com/repos/o/r/contents/b', method: 'GET', status: 200, wire: 1024, job: 1, where: '' },
    { n: 3, t: t0 + 300, url: 'https://api.github.com/repos/o/r/commits', method: 'GET', status: 500, wire: 10, job: null, where: 'sessions' },
  ];
  window.__trafficTotals = { calls: 3, wire: 2058, errors: 1 };
  const fetch0 = window.fetch;
  let fetched = 0;
  window.fetch = (...a) => { fetched++; return fetch0 ? fetch0(...a) : Promise.reject(new Error('no fetch')); };
  // A minute of the counter store an app tab files (kits/traffic-log.js).
  const m0 = Math.floor(Date.now() / 60000) * 60000 - 120000;
  const key = (t) => new Date(t).toISOString().slice(0, 16);
  window.localStorage.setItem('traffic:counter', JSON.stringify({
    [key(m0)]: { used: 100, limit: 5000, reset: 9e9, at: m0 + 2000 },
    [key(m0 + 60000)]: { used: 140, limit: 5000, reset: 9e9, at: m0 + 62000, mine: 25 },
  }));
  const { d, host } = await mountFab();
  // Every interval and second-long timeout armed once the panel is up, and
  // which are still alive.
  const live = new Set();
  const si = window.setInterval, ci = window.clearInterval, st = window.setTimeout, ct = window.clearTimeout;
  window.setInterval = (f, ms, ...a) => { const id = si(f, ms, ...a); live.add('i' + id); return id; };
  window.clearInterval = (id) => { live.delete('i' + id); return ci(id); };
  window.setTimeout = (f, ms, ...a) => { let id; id = st(() => { live.delete('t' + id); f(...a); }, ms); if (ms >= 1000) live.add('t' + id); return id; };
  window.clearTimeout = (id) => { live.delete('t' + id); return ct(id); };
  try {
    assert.equal(host.querySelector('[data-counter-strip]'), null, 'nothing is mounted while the page is closed');
    fetched = 0;
    d.openFloor('traffic');
    assert.equal(d.bottom, 'traffic');
    const page = await until(() => host.querySelector('[data-fab-floor-traffic]'), 'the Traffic page');
    const strip = await until(() => page.querySelector('[data-counter-strip]'), 'the counter strip');
    await tick(3);
    assert.equal(fetched, 0, 'opening the Traffic page fetched');
    assert.equal(d.floorTrafficReady, true);
    assert.equal(page.querySelector('[data-fab-floor-traffic-loading]').style.display, 'none', 'the loading line is put away');
    const view = page.querySelector('[data-fab-floor-traffic-view]');
    assert.equal(view.querySelector('.ph-arrows-down-up'), null, 'the view drops its own title line under the floor\'s pill');
    // The page opens on Now: the budget and the counter strip read the
    // store, not the network.
    assert.match(view.querySelector('[data-budget]').textContent, /140 of 5,000/);
    assert.match(strip.textContent, /40 charged · 25 sent from this browser/);
    // Four pills: Now, History, Live, Routes; wide short hosts stay side by side.
    const pillKeys = [...view.querySelectorAll('[data-traffic-pill]')].map(b => b.dataset.trafficPill);
    assert.deepEqual(pillKeys, ['now', 'history', 'live', 'routes', 'browser']);
    const tv = Alpine.$data(view.querySelector('[data-traffic-root]'));
    tv.narrow = false; tv.compact = true; tv.tall = false;
    assert.equal(tv.mode, 'side');
    assert.equal(tv.split, false);
    // History shows 24 hours and 7 days only (no 30 days).
    view.querySelector('[data-traffic-pill="history"]').click();
    await until(() => view.querySelector('[data-traffic-page="history"]'), 'the History page');
    const rangeLabels = [...view.querySelectorAll('[data-traffic-page="history"] [role="group"][aria-label="Range"] button')].map(b => b.textContent.trim());
    assert.deepEqual(rangeLabels, ['24 hours', '7 days']);
    assert.ok(view.querySelector('[data-lane]') && view.querySelector('[data-callers]'), 'History draws the lane and callers');
    // Live's pill: the jobs, and the calls no job made, under the view
    // that made them.
    view.querySelector('[data-traffic-pill="live"]').click();
    await until(() => view.querySelector('[data-part="list"]'), 'the Live page');
    const items = () => [...view.querySelectorAll('[data-part="list"] [data-part="item"]')].map(b => b.querySelector('[data-part="title"]').textContent.trim());
    assert.deepEqual(items(), ['Sessions crawl', 'Page load', 'sessions'], 'a job row, the page load, then a view row');
    assert.match(view.querySelector('[data-part="detail"]').textContent, /3 calls/, 'every call is listed under the rows');
    // A new call redraws the view while it shows.
    window.__traffic.push({ n: 4, t: Date.now(), url: 'https://api.github.com/repos/o/r/pulls', method: 'GET', status: 200, wire: 5, job: null, where: 'map' });
    window.__trafficTotals = { calls: 4, wire: 2063, errors: 1 };
    window.dispatchEvent(new window.Event('traffic'));
    await until(() => items().includes('map'), 'the new view row');
    assert.equal(fetched, 0, 'a redraw fetched');
    // Routes' pill: navigation history entries open via __app.openNavHref.
    let navigatedTo = '';
    window.__app = { openNavHref(h) { navigatedTo = h; } };
    window.localStorage.setItem('wt:navHistory', JSON.stringify([
      { t: Date.now(), href: '/web-tools/app/?view=sessions', label: 'Sessions', view: 'sessions', repo: 'mehrlander/web-tools', ref: '' },
    ]));
    view.querySelector('[data-traffic-pill="routes"]').click();
    await until(() => view.querySelector('[data-route-item]'), 'the Routes list');
    view.querySelector('[data-route-item]').click();
    assert.equal(navigatedTo, '/web-tools/app/?view=sessions');
    // Another page puts the view away, and its clock with it.
    assert.ok(live.size > 0, 'the open view runs its clock');
    d.openFloor('threads'); await tick(3);
    assert.equal(page.querySelector('[data-counter-strip]'), null, 'leaving the page unmounts the view');
    d.openFloor('traffic');
    await until(() => page.querySelector('[data-counter-strip]'), 'the strip again');
  } finally {
    host.remove(); await tick(3);
    const left = [...live];
    // Cleared either way, so a leak fails here instead of holding the file open.
    for (const k of left) (k[0] === 'i' ? ci : ct)(Number(k.slice(1)));
    window.setInterval = si; window.clearInterval = ci; window.setTimeout = st; window.clearTimeout = ct;
    window.fetch = fetch0;
    delete window.__jobs; delete window.__traffic; delete window.__trafficTotals; delete window.__app;
    window.localStorage.removeItem('traffic:counter');
    window.localStorage.removeItem('wt:navHistory');
    assert.deepEqual(left, [], 'no interval or long timeout outlives the panel');
  }
});

test('Home on main is in the floor header while the view runs off the default branch, and Visited is gone', async () => {
  const { d, host } = await mountFab();
  try {
    assert.equal(host.querySelector('[data-fab-bottom-visited]'), null, 'the Visited pill is back');
    assert.equal(host.querySelector('[data-fab-visited]'), null, 'the Visited page is back');
    const home = head(host).querySelector('[data-fab-floor-home]');
    assert.ok(home, 'the header has no Home on main');
    assert.equal(home.style.display, 'none', 'Home on main shows on the default branch');
    let went = '';
    d._go = (u) => { went = u; };
    home.click();
    assert.equal(went, d.appBase, 'Home on main goes to the deployed app');
  } finally { host.remove(); }
  // Off the default branch (?use=), it shows, open or put away.
  const was = window.location.href;
  window.history.replaceState(null, '', '?use=claude/x');
  const off = await mountFab();
  try {
    assert.equal(off.d.offRef, true, 'the ?use= view is not off the default branch');
    assert.notEqual(head(off.host).querySelector('[data-fab-floor-home]').style.display, 'none', 'Home on main is hidden off the default branch');
  } finally { off.host.remove(); window.history.replaceState(null, '', was); }
});
