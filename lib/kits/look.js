// look.js — look markers: a link that lands on a place in a page, says why, and can ring the control to tap.
//
// The address is the page's own fragment. Any page that boots the web-tools
// loader answers it: lib/gh-boot.js loads land.js and this kit when a fragment
// asks (LOOK_BOOT). Any other page loads both itself, Land first:
//
//   #show=<anchor>[&say=<text>]   land on it, with a message when one is given
//   #tap=<anchor>[&say=<text>]    land, then ring it and point at it until tapped
//   #walkthrough=<name>                  a sequence the page declares, in
//                                 <script type="application/json" id="look-walkthroughs">
//                                 as { "<name>": [steps] }
//   #steps=<base64url JSON>       a sequence carried in the link itself; a
//                                 value opening with '[' is read as plain JSON
//   #intro=<text>                 a greeting: the first card's message when
//                                 that card points at something and says
//                                 nothing of its own, else a card of its own
//                                 ahead of the rest (or alone)
//   #look=<id>                    a walkthrough stored once in the registry
//                                 (web-tools-private looks/<yyyy>/<mm>/<id>.json,
//                                 written by python/look-link.py save), read
//                                 with the reader's token and run as steps=
//                                 would run it, its stored intro included
//
// ONE MESSAGE PER CARD. A step is { at, say?, tap? }, or { say } alone: a
// NOTE step, a message with nothing to point at, drawn as the dock on a page
// left where it is. `tap` may be a string, the label by the hand ("Tap to
// open"); without one the hand reads "Tap here" or "Click here", and a
// control that opens another page says that Back returns here. A walkthrough whose
// name or steps cannot be read still shows its intro, then the miss, so a
// broken walkthrough costs the walkthrough and not the message.
//
// A STOP'S ADDRESS MAY NAME ITS PAGE, the way a spreadsheet names a sheet and
// then a cell: `pages/branch.html!files`, `app/?view=map&tab=showing!map-row`.
// A stop on another page offers Go, a link carrying the walkthrough there, and a tap
// step whose control is a link to the next stop's page carries the walkthrough itself.
// The dock's number and its counter open every step as a list, and a row goes
// to its step (stepList). Its speech bubble takes the reader's notes on a step,
// kept as drafts in this browser and sent on Send to the estate's notes store,
// where a session reads and answers them (composer, send; skills/notes).
//
// A PAGE MAY DRIVE A WALKTHROUGH AS ITS OWN CHOOSER, as a lineup does, one
// step per option: a step's `mark` (up to three characters) replaces its
// number on the dock, the list and the target; `Look.start(steps, { folded:
// true })` opens the dock folded to one row; `Look.go(j)` moves to step j; and
// every step drawn dispatches `look:step` on window with `{ i, n }`, so the
// page follows the reader's arrows and the reader's arrows follow the page.
//
// A page the toss renderer runs top-level is named by the renderer's address,
// `pages/toss-render.html?top&gh=owner/repo@ref:path`, so a walkthrough can cross
// other repositories' pages; a framed toss has no address of its own, and its
// walkthrough stays on the one page.
// The walkthrough's position rides in the address as `stop=<n>`, so Back, a reload
// or a copied link reopens at that stop; nothing is stored, so nothing expires.
// The dock's braces show the walkthrough as JSON in a tooltip, in the shape a link
// would carry.
//
// A tap step is a DO step: its forward arrow is
// locked until the reader taps the ringed control, the tap still reaches the
// page, and the walkthrough stays on the step so the reader sees what the tap did.
// Until then the dock offers a Skip past what the tap would make. Any other
// step is a LOOK step and moves on with the dock's forward arrow. The arrow
// keys do what the dock's arrows do. Other fragment keys are left
// alone, so a page's own routing and a nonce ride beside these, and the keys in
// KEYS, `say` and `stop` are reserved for this kit on any page that loads it.
//
// AN ANCHOR IS A NAME THE PAGE DECLARES. `at` resolves, in order, to
//   data-at="<at>"     the durable kind: a name the page gives an element
//   id="<at>"          the same, for an element that already has one
//   text:<words>       the smallest element whose whole text is those words
//   css:<selector>     the first element the selector matches
// The first two are checked against a page's source by python/look-link.py.
// The last two exist for a page that declares nothing, which is what the toss
// renderer injects this kit into, and they break when the wording or the
// structure changes (docs/locators.md, the Quote and Selector rows).
//
// A HIDDEN TARGET IS REVEALED BY ITS REGION. A hidden ancestor carrying
// data-at-open="<anchor>" names the control that shows it, so a link into a
// closed tab opens the tab first. A region laid out beyond the window's left
// or right edge, such as a closed sidebar, is opened the same way. Regions open outermost first, each opener
// clicked once, since a second click on a toggle closes what the first opened.
// A target that still resolves to nothing visible says so on screen: a miss
// is an answer to "did this land", and silence is not.
//
// EVERY SCROLLER MOVES, THE PAGE INCLUDED. A target in a pane that is itself
// out of view has to be brought to the reader, not merely scrolled to inside a
// pane nobody can see, so the scroll is the browser's own scrollIntoView,
// centred, rather than land.js's climb to the nearest scroller, which rightly leaves
// the page alone when a list beside a reader is the thing in view. Measured
// 2026-10-04 on the Land demo through a toss: Look ran before the page's
// land.js arrived, scrolled only the window, and left the target clipped in
// its pane with the tint drawn over whatever sat below it. The MARK is drawn
// here, as an overlay, because it has to show on a page with no daisyUI theme
// and no Tailwind build, where Land's class would compile to nothing; it is
// clipped to every pane the target sits in, so a target scrolled out of its
// pane takes its mark with it. It is Land's colour function with a fallback,
// so on a themed page the two are one yellow.
//
// THE READER MAY MOVE THE DOCK by dragging its body. Pointer events, so a
// mouse, a pen and a finger all drag, and a finger's drag does not scroll the
// page. A press on a button, a link, the note field or a tooltip acts as
// before and drags nothing. The dock stays inside the window and keeps its
// place from step to step; the ring and the scroll still follow each step.
// Moved off the foot of the screen, it no longer counts as covering it.
//
// The message arrives from a URL, so it is set as text and never as HTML.
//
//   Look.start(steps, o?)  run a sequence now, replacing any running one;
//                          o.wait caps how long an anchor may take to appear
//   Look.stop()            take every marker down
//   Look.fromHash(hash?)   the cleaned sequence a fragment asks for, or null
//   Look.resolveHash(hash?) resolve that sequence asynchronously, including a
//                          stored id, intro and source, without starting it
//   Look.fromLocation()    start whatever location.hash asks for
//   Look.arrive()          a link just brought this address: start what it
//                          asks for unless that walkthrough is running
//   Look.find(at)          resolve one anchor, preferring a visible match
//   Look.encode(steps)     base64url JSON, the value of #steps=
//
// Starts itself: once the page has loaded, and again when the look keys in the
// fragment change, whether by a hashchange, history.pushState or replaceState,
// or Back and Forward. A second copy of the kit on one page defers to the first.
//
// Attaches to window.Look.

(() => {
  if (window.Look && window.Look.start) return;

  // <agent-prompts from lib/kits/agent-prompts-strings.csv>
  const wording = (key, blanks) => ({
    walkthrough_failed: "A walkthrough step failed and needs fixing: the walkthrough could not show its target.",
  })[key].replace(/\{(\w+)\}/g, (_, name) => blanks[name]);
  // </agent-prompts>

  const KEYS = ['show', 'tap', 'walkthrough', 'steps', 'intro', 'look'];
  const MAX_STEPS = 50;
  const MAX_SAY = 500;
  const MAX_ACT = 40;       // the label by the hand: a few words, not a message
  const FIND_WAIT = 2500;   // how long an anchor may take to appear (a late render)
  const BUSY_WAIT = 20000;  // how long while the page says it is still reading (aria-busy)
  const QUIET_FOR = 400;    // how long a page that was busy must have been quiet before a miss
  const START_GRACE = 2000; // how long a page that has just started counts as busy (busy, below)
  const WATCH_FOR = 60000;  // how long a missed anchor is still looked for after the dock has said so
  const WATCH_EVERY = 300;  // how often, while it is
  const OPEN_WAIT = 1500;   // how long a revealed region may take to show
  const SEARCH_FOR = 15000; // how long a miss shows as still searching before it shows as a failure
  const QUIET_EVERY = 500;  // how often a running walkthrough stops another kit's in a frame below
  const WATCH_SETTLE = 150; // how long a burst of changes runs before the missed anchor is looked for again
  const ROUTE_WAIT = 1500;  // how long after a tap a change of address counts as the tap's
  const SETTLE_FROM = 700;  // after a landing's scroll animation has had its time
  const SETTLE_FOR = 4000;  // how long a late layout may push the target away
  const COVER_EVERY = 250;  // how often the target's centre is hit-tested for something drawn over it
  const COVER_AFTER = 1500; // how long after a landing a covered target is said to be covered
  const PAD = 4;
  const GAP = 16;           // the clearance a target keeps above the dock
  // A HIGHLIGHTER YELLOW, FIXED RATHER THAN THE THEME'S. The mark was
  // var(--color-warning), which daisyUI's light theme makes an amber; tinted to
  // 30% over white that read as peach, which the owner took for a skin tone on
  // the app's Map view (2026-10-16). On a page with no theme it fell back to
  // this yellow, so the demo looked right and the app did not. The ring, the
  // step's number and the hand are yellow-400; the tint is yellow-300, which
  // stays yellow when thinned. Land still tints with the theme's warning
  // colour, so on a themed page a landing and a look mark now differ.
  const WARN = '#facc15';
  const tint = (pct) => `color-mix(in oklab, #fde047 ${pct}%, transparent)`;
  const TINT = 30;          // Land.MARK's strength, in the look mark's own yellow

  const reduced = () => {
    try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
  };
  const shown = (el) => !!el && el.isConnected && el.getClientRects().length > 0;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const norm = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  const ours = (el) => !!el.closest('[data-look]');
  // The reader's hands on the page, which end a landing's settling (place).
  const INPUT = ['wheel', 'touchstart', 'pointerdown', 'keydown'];

  // ── the documents searched ──────────────────────────────────────────────
  // A PAGE THAT FRAMES ANOTHER PAGE IS SEARCHED THROUGH THE FRAME. The Web
  // Tools app shows an app view, such as budget-drs, in a toss-render frame,
  // which frames the page itself in turn, and a walkthrough opened at the
  // app's address said "Not on this page: biennium-switch" over the control,
  // since only the app's own document was searched (the owner's iPhone,
  // 2026-12-10). So an anchor is looked for in this document first, then in
  // each same-origin frame drawn on screen, depth first, FRAME_DEPTH deep.
  // A frame drawn small beside the window (a thumbnail's live preview) is
  // not the page the reader is on and is skipped; one with no measured size
  // is taken. The dock, the tint and the ring stay in this window, placed
  // over the frame by the offsets of the frames between (rectOf).
  const FRAME_DEPTH = 3;
  const FRAME_SHARE = 0.25;  // the least of the window's area a searched frame covers
  const winOf = (el) => (el && el.ownerDocument && el.ownerDocument.defaultView) || window;
  function docs() {
    const out = [document];
    const visit = (doc, depth) => {
      if (depth > FRAME_DEPTH) return;
      const w = doc.defaultView;
      const room = (w ? w.innerWidth * w.innerHeight : 0) || 0;
      for (const f of doc.querySelectorAll('iframe')) {
        if (ours(f) || !shown(f)) continue;
        const b = f.getBoundingClientRect(), a = b.width * b.height;
        if (a > 0 && room > 0 && a < FRAME_SHARE * room) continue;
        let d = null;
        try { d = f.contentDocument; } catch { /* another origin */ }
        if (!d || !d.documentElement || out.includes(d)) continue;
        out.push(d);
        visit(d, depth + 1);
      }
    };
    visit(document, 1);
    return out;
  }
  // Where a framed window's viewport begins in this one's, through every
  // frame between; nothing for this window.
  function offsetOf(w) {
    let x = 0, y = 0;
    try {
      for (; w && w !== window && w.frameElement; w = w.parent) {
        const f = w.frameElement, b = f.getBoundingClientRect();
        x += b.left + (f.clientLeft || 0);
        y += b.top + (f.clientTop || 0);
      }
    } catch { /* a parent on another origin */ }
    return { x, y };
  }
  // An element's box in this window's viewport, wherever its document is.
  function rectOf(el) {
    const b = el.getBoundingClientRect(), w = winOf(el);
    if (w === window) return b;
    const o = offsetOf(w);
    return { left: b.left + o.x, top: b.top + o.y, right: b.right + o.x, bottom: b.bottom + o.y, width: b.width, height: b.height };
  }

  // ── the log ─────────────────────────────────────────────────────────────
  // A MISS IS TOLD IN TWO PLACES. The dock says what the reader needs: the
  // anchor is not on this page. How the look for it went (how long, whether
  // the page said it was busy, whether it turned up later) is for whoever is
  // working out why, and goes to the console as lines that open with [look].
  // The FAB's drawer shows the console, so the dock points there with one
  // button rather than carrying the account itself. In a toss the page is a
  // frame and the FAB is the shell's, whose console is the one its drawer
  // reads, so the lines are written to the highest window that has a FAB.
  // Asked every frame while a walkthrough runs (syncFab), so the answer is
  // kept while its launcher stays in the page and positioned; the search up
  // the window chain runs again only once it has not.
  let fabKept = null;
  const fabWindow = () => {
    const k = fabKept;
    try {
      if (k && k.wrap.isConnected && /^(absolute|fixed)$/.test(k.w.getComputedStyle(k.wrap).position)) return k.w;
    } catch { /* fall through to the search */ }
    fabKept = null;
    let hit = null, hitWrap = null;
    try {
      for (let w = window; ; w = w.parent) {
        // Boot can mount before its styles arrive. Keep the exit until the
        // launcher can position itself, including when it is tucked away.
        const wrap = w.document.querySelector('[x-data^="fab"] [data-fab-wrap]');
        if (wrap && /^(absolute|fixed)$/.test(w.getComputedStyle(wrap).position)) { hit = w; hitWrap = wrap; }
        if (w.parent === w) break;
      }
    } catch { /* a parent on another origin: as far as this page can see */ }
    if (hit) fabKept = { w: hit, wrap: hitWrap };
    return hit;
  };
  const log = (text) => {
    try { (fabWindow() || window).console.info('[look] ' + text); } catch { /* no console to write to */ }
  };
  const secs = (t0) => ((Date.now() - t0) / 1000).toFixed(1);
  const openConsole = () => {
    const w = fabWindow();
    if (w) w.dispatchEvent(new w.CustomEvent('web-tools:open-drawer', { detail: { console: true } }));
  };

  async function until(fn, ms, every) {
    for (const t0 = Date.now(); Date.now() - t0 < ms; await sleep(every)) {
      const v = fn();
      if (v) return v;
    }
    return fn();
  }

  // ── resolving an anchor ─────────────────────────────────────────────────

  const prefer = (list) => list.find(shown) || list[0] || null;

  function byText(words, doc = document) {
    if (!words || !doc.body) return null;
    const lower = words.toLowerCase();
    const all = [...doc.body.querySelectorAll('*')].filter(e =>
      !/^(SCRIPT|STYLE|TEMPLATE|NOSCRIPT)$/.test(e.tagName) && !ours(e));
    for (const same of [(t) => t === words, (t) => t.toLowerCase() === lower]) {
      const hits = all.filter(e => same(norm(e.textContent)));
      // The smallest: an element none of whose descendants also matches, so
      // `text:Export` lands on the button, not the toolbar around it.
      const leaves = hits.filter(h => !hits.some(o => o !== h && h.contains(o)));
      if (leaves.length) return prefer(leaves);
    }
    return null;
  }

  // A COMPONENT IS A PLACE TOO: `component:sessionBrief` names the element
  // that mounts that Alpine component, by the name its x-data opens with, and
  // `component:viewer#2` the second such element in the page's order. It is
  // the address half of what the FAB's Inspect list has done by hand since
  // 2026-05-21, and of this kit's first design session, which noted of that
  // list that "no link can reach it" (2026-10-04).
  //
  // WHAT IS RINGED IS WHAT THE COMPONENT DRAWS, which is not always its own
  // element. The FAB's root is a strip 0 px tall under the window and its
  // launcher is a fixed child; a picker's root is 0 by 0 around a dropdown.
  // Such a root is answered with its face: the largest thing it draws that is
  // not a nested component's and that takes the pointer (a layer that takes
  // none is scaffolding: the FAB lays one over the whole window). A component
  // that draws nothing, a closed menu, is found but BLANK, which reveal()
  // treats as hidden: it is opened by the control its data-at-open names, or
  // reported as hidden, and never landed on as an invisible box.
  const blank = new WeakSet();
  const inSight = (el) => shown(el) && !blank.has(el);
  const area = (e) => { const r = e.getBoundingClientRect(); return (r.width || 0) * (r.height || 0); };
  function face(root) {
    if (area(root) > 1) return root;
    let best = null, most = 1;
    for (const d of root.querySelectorAll('*')) {
      if (ours(d) || d.closest('[x-data]') !== root) continue;
      const a = area(d);
      if (a <= most) continue;
      const cs = winOf(d).getComputedStyle(d);
      if (cs.visibility === 'hidden' || cs.pointerEvents === 'none' || +cs.opacity === 0) continue;
      most = a; best = d;
    }
    return best;
  }
  function component(spec, doc = document) {
    const m = /^([A-Za-z_$][\w$]*)(?:#(\d+))?$/.exec(String(spec).trim());
    if (!m) return null;
    const w = doc.defaultView || window;
    const opens = new RegExp('^\\s*' + m[1].replace(/[$]/g, '\\$&') + '(?![\\w$])');
    const roots = [...doc.querySelectorAll('[x-data]')]
      .filter(e => !ours(e) && opens.test(e.getAttribute('x-data') || ''));
    if (!roots.length) return null;
    const faces = roots.map(face);
    // Without a number: the one with the most of itself in sight, else the
    // first that is drawn at all. A strip of cards mounts the component once
    // per card, and the card before the one in view is first in the page's
    // order: a window's width to the left, or overlapping the window and
    // clipped away by the strip that holds it. So what counts is the part of
    // an instance left after the window and every clipping ancestor have cut
    // it, not whether its box touches the window.
    const sight = (e) => {
      const r = e.getBoundingClientRect();
      let x0 = Math.max(r.left, 0), y0 = Math.max(r.top, 0), x1 = Math.min(r.right, w.innerWidth), y1 = Math.min(r.bottom, w.innerHeight);
      for (let p = e.parentElement; p && x1 > x0 && y1 > y0; p = p.parentElement) {
        const cs = w.getComputedStyle(p);
        if (!/auto|scroll|hidden|clip/.test(cs.overflowX + ' ' + cs.overflowY)) continue;
        const q = p.getBoundingClientRect();
        x0 = Math.max(x0, q.left); y0 = Math.max(y0, q.top); x1 = Math.min(x1, q.right); y1 = Math.min(y1, q.bottom);
      }
      return Math.max(0, x1 - x0) * Math.max(0, y1 - y0);
    };
    const seen = faces.map(f => f ? sight(f) : 0);
    const most = Math.max(...seen);
    const i = m[2] ? +m[2] - 1 : most > 0 ? seen.indexOf(most) : Math.max(0, faces.findIndex(Boolean));
    if (!roots[i]) return null;
    if (faces[i]) { blank.delete(roots[i]); return faces[i]; }
    blank.add(roots[i]);
    return roots[i];
  }

  function findIn(at, doc) {
    if (at.startsWith('css:')) {
      try { return prefer([...doc.querySelectorAll(at.slice(4))].filter(e => !ours(e))); }
      catch { return null; }
    }
    if (at.startsWith('text:')) return byText(norm(at.slice(5)), doc);
    if (at.startsWith('component:')) return component(at.slice(10), doc);
    // Compared, not selected: an anchor needs no escaping to be a name.
    const named = [...doc.querySelectorAll('[data-at]')].filter(e => e.getAttribute('data-at') === at);
    const el = prefer(named) || doc.getElementById(at);
    // `id:card` and `at:card` are not anchors, but saved links hold them: read
    // as the name after the prefix, once no element has the whole as its name.
    return el || !/^(?:id|at):./.test(at) ? el : findIn(at.slice(3), doc);
  }
  // This document first, then the frames it shows (docs): the first match
  // drawn on screen, else the first match at all.
  function find(at) {
    at = String(at == null ? '' : at);
    if (!at) return null;
    let first = null;
    for (const doc of docs()) {
      const el = findIn(at, doc);
      if (el && shown(el)) return el;
      first = first || el;
    }
    return first;
  }

  // A PAGE STILL READING ITS CONTENT says so with aria-busy="true" on any
  // element, and an anchor is looked for until that has been gone a moment, up
  // to BUSY_WAIT, rather than for `wait` from the load event: the session page
  // reads a record of several megabytes before its marks exist, which a phone
  // does not finish in 2.5 seconds. A page that never says so gets `wait`.
  // A page Alpine has not started yet says the same without trying: x-cloak
  // holds it hidden until the start lifts it, and the entities page took
  // longer than `wait` to start inside a toss (2026-11-09). Just after the
  // start the page is still drawing its first view, which may not yet say it
  // is busy: the app's Map drew the Icons tab, busy, a beat after the lift,
  // and inside a toss that beat outlasted QUIET_FOR. So a page counts as busy
  // for START_GRACE after its last x-cloak goes.
  let cloakedAt = 0;
  // Asked of every searched document, and a framed document still parsing
  // counts as busy too.
  const busy = () => {
    const all = docs();
    if (all.some(d => d.querySelector('[aria-busy="true"]') || (d !== document && d.readyState === 'loading'))) return true;
    if (all.some(d => d.querySelector('[x-cloak]'))) { cloakedAt = Date.now(); return true; }
    return cloakedAt > 0 && Date.now() - cloakedAt < START_GRACE;
  };
  async function seek(at, wait, every) {
    let was = false, quiet = 0;
    for (const t0 = Date.now(); ; await sleep(every)) {
      const el = find(at);
      if (el) return el;
      const now = Date.now();
      if (busy()) { was = true; quiet = 0; } else if (!quiet) quiet = now;
      if (now - t0 >= BUSY_WAIT) return null;
      if (now - t0 >= wait && (!was || (quiet && now - quiet >= QUIET_FOR))) return null;
    }
  }

  async function reveal(at, wait) {
    const every = at.startsWith('text:') ? 200 : 80;
    const open = Math.min(wait, OPEN_WAIT);
    let el = await seek(at, wait, every);
    if (!el) return null;
    // A REGION SLID OFF THE SIDE OF THE WINDOW IS CLOSED as surely as one that
    // is hidden: the app's sidebar on a phone is laid out in full, a
    // screen's width to the left. So a region that declares an opener is up
    // only when it is shown and not wholly beside the window, and a target
    // that is itself in sight is still not arrived at while a region around
    // it is closed. Asked of declared regions only: a target far along a
    // strip that scrolls sideways is in reach, and bring() scrolls to it.
    const aside = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.right <= 0 || r.left >= winOf(e).innerWidth); };
    const regionsOf = (e) => { const out = []; for (let p = e; p; p = p.parentElement) if (p.hasAttribute('data-at-open')) out.unshift(p); return out; };
    const upOf = (region, target) => (region === target ? inSight(find(at)) : shown(region)) && !aside(region);
    if (inSight(el) && regionsOf(el).every(g => upOf(g, el))) return el;
    // Found under x-cloak, the target is waiting for Alpine to start, not
    // hidden: wait for the start as for a busy page, then look again, since
    // the start may render the target anew.
    if (el.closest('[x-cloak]')) {
      const up = await until(() => { const e = find(at); return e && !e.closest('[x-cloak]') && e; }, BUSY_WAIT, every);
      if (up) { el = up; if (inSight(el) && regionsOf(el).every(g => upOf(g, el))) return el; }
    }
    // The regions to open, outermost first, the target itself among them: a
    // component that draws nothing until it is opened (a menu) declares its
    // opener on its own root.
    // NOT WHILE THE PAGE IS STILL STARTING. An opener is a control, and a page
    // that is busy may yet undo what it does: the app's shell puts its
    // sidebar away when its boot route lands, so a sidebar opened before that
    // was closed again a moment later, and the target ringed off-screen.
    if (regionsOf(el).some(g => !upOf(g, el))) await until(() => !busy(), BUSY_WAIT, 80);
    for (const region of regionsOf(el)) {
      const up = () => upOf(region, el);
      if (up()) continue;
      const opener = find(region.getAttribute('data-at-open'));
      if (!opener) break;
      opener.click();
      await until(up, open, 50);
    }
    el = await until(() => { const e = find(at); return inSight(e) && e; }, open, every);
    return el || null;
  }

  // ── the address ─────────────────────────────────────────────────────────

  // The steps as base64url JSON over UTF-8, through gh-api.js's codec where the
  // page has it. The toss renderer injects this kit into pages that boot
  // nothing, so gh-api.js is never there, and a walkthrough arriving at one read
  // as unreadable (2026-10-22); there the platform's codec reads and writes the
  // same encoding (node/test/base64-one-owner.test.mjs carries the exemption).
  function encode(steps) {
    const text = JSON.stringify(steps);
    if (typeof window.GH?.toBase64url === 'function') return window.GH.toBase64url(text);
    const bytes = new TextEncoder().encode(text);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function decode(value) {
    const v = String(value).trim();
    if (v.startsWith('[')) return JSON.parse(v);
    if (typeof window.GH?.decode === 'function') return JSON.parse(window.GH.decode(v));
    const b = v.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '');
    const bin = atob(b + '='.repeat((4 - b.length % 4) % 4));
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0))));
  }

  // A link is untrusted input: keep the known fields, as strings and a flag.
  // `tap` may be a string, which is the label by the hand ("Tap to open").
  function clean(steps) {
    if (!Array.isArray(steps)) return null;
    if (steps.length > MAX_STEPS) log(`${steps.length - MAX_STEPS} of ${steps.length} steps left out: a walkthrough has at most ${MAX_STEPS}`);
    const out = steps.slice(0, MAX_STEPS).filter(s => s && typeof s === 'object').map(s => {
      // Cleaned twice on the way in, so a page already lifted out of `at` is
      // kept from `page`.
      const { page, at } = address(norm(s.at));
      const o = { at, say: norm(s.say).slice(0, MAX_SAY), tap: !!s.tap };
      if (page || s.page) o.page = page || norm(s.page);
      // Cleaned twice on the way in (fromHash, then start), so a label already
      // lifted out of `tap` is kept from `act`.
      const act = !s.tap ? '' : norm(typeof s.tap === 'string' ? s.tap : s.act).slice(0, MAX_ACT);
      if (act) o.act = act;
      const mark = norm(s.mark).slice(0, 3);
      if (mark) o.mark = mark;
      return o;
    }).filter(s => s.at || s.say).map(s => s.at ? s : { at: '', say: s.say, tap: false,
      ...(s.page ? { page: s.page } : {}), ...(s.mark ? { mark: s.mark } : {}) });
    return out.length ? out : null;
  }

  // The authoring shape of a cleaned sequence, for the dock's JSON view: what
  // a link would carry to ask for exactly this walkthrough.
  const spec = (steps) => steps.map(s => s.miss ? { miss: s.miss } : Object.fromEntries(Object.entries({
    at: s.page ? s.page + '!' + s.at : s.at, say: s.say, tap: s.tap ? (s.act || true) : '', mark: s.mark,
  }).filter(([, v]) => v)));
  // A step's badge: its mark, else its number.
  const badgeOf = (s, i) => (s && s.mark) || String(i + 1);

  // A note step points at nothing; a miss step reports a link that could not
  // be read. Neither has an anchor to find.
  const pointless = (s) => !!s.miss || !s.at;

  // AN ADDRESS NAMES A PAGE, THEN A PLACE ON IT, the way a spreadsheet names a
  // sheet and then a cell: `app/?view=map&tab=showing!text:Toss, data route`.
  // The first '!' splits them, and only when what comes before it reads as a
  // page (a path, a query or a .html name, and not a text: or css: anchor);
  // a '!' inside the page part is written %21. No page part means this page.
  // Checked across the three repos on 2026-10-17: no branch name, route table
  // or written page link held a '!', and one file did (a text file, not a page).
  function address(at) {
    const k = at.indexOf('!');
    if (k > 0) {
      const page = at.slice(0, k).trim();
      if (!/^(text|css):/.test(page) && /[/?]|\.html?(#|$)/.test(page)) return { page, at: at.slice(k + 1).trim() };
    }
    return { page: '', at };
  }

  // A page address is read from the site's root: /<repo>/ on a github.io
  // project site, / anywhere else (a local server). A document with no real
  // address of its own, such as a page framed by the toss renderer and served
  // from a blob: URL, cannot tell where it is, so there every page counts as
  // here and the walkthrough runs as it did before addresses.
  const located = () => /^https?:$/.test(location.protocol);
  function siteRoot(at = location) {
    const seg = at.pathname.split('/')[1];
    return at.hostname.endsWith('.github.io') && seg ? `/${seg}/` : '/';
  }
  // The nearest address with a site in it: this document's, or for a page the
  // toss renderer framed from a blob:, whose own host is empty, a window's above
  // it. Without that, a framed page looked for gh-api.js at the site's origin,
  // and every stored walkthrough on it "could not be loaded" (2026-12-25).
  function siteAt() {
    try {
      for (let w = window; ; w = w.parent) {
        if (/^https?:$/.test(w.location.protocol)) return w.location;
        if (w.parent === w) break;
      }
    } catch { /* a parent on another origin */ }
    return location;
  }
  const resolvePage = (page) =>
    new URL(/^([a-z][a-z0-9+.-]*:|[/?#])/i.test(page) ? page : siteRoot() + page, location.href);
  const bare = (path) => path.replace(/index\.html?$/, '');

  // Whether a URL is the page an address names: the same path, and every
  // query and fragment value the address names agrees. Keys it does not name,
  // such as a ?use= pin or the walkthrough's own, are the URL's business.
  // The query is read as text, not through URLSearchParams: in the toss
  // renderer's top mode a shim hides the renderer's own keys (`top`, `gh`,
  // `data`) from any URLSearchParams holding `top`, so two tossed pages read as
  // one and a stop on the other was walked on this page (2026-10-22).
  function queryPairs(search) {
    const dec = (s) => { try { return decodeURIComponent(s.replace(/\+/g, ' ')); } catch { return s; } };
    const q = new Map();
    for (const p of String(search || '').replace(/^\?/, '').split('&')) {
      if (!p) continue;
      const i = p.indexOf('=');
      const k = dec(i < 0 ? p : p.slice(0, i));
      if (!q.has(k)) q.set(k, i < 0 ? '' : dec(p.slice(i + 1)));
    }
    return q;
  }
  function matches(page, url) {
    let want;
    try { want = resolvePage(page); } catch { return false; }
    if (want.origin !== url.origin) return false;
    // The old file-view page redirects to Toss. Admit that one alias only
    // when the step names just an exact source, with no other view options.
    // Refs remain literal: a short SHA is not guessed to equal a full SHA.
    const legacy = queryPairs(want.search);
    if (want.pathname === siteRoot() + 'pages/data-view.html' && !want.hash
        && legacy.size === 1 && legacy.has('src')
        && url.pathname === siteRoot() + 'pages/toss-render.html') {
      const source = legacy.get('src');
      if (!source || /[?#]/.test(source)) return false;
      let data = String(url.hash || '').replace(/^#data=/, '');
      if (!String(url.hash || '').startsWith('#data=')) return false;
      try { data = decodeURIComponent(data); } catch { return false; }
      return !!source && source === data.split('#')[0];
    }
    if (bare(want.pathname) !== bare(url.pathname)) return false;
    const q = queryPairs(url.search);
    for (const [k, v] of queryPairs(want.search)) if (q.get(k) !== v) return false;
    const h = own(url.hash);
    // The toss renderer rewrites a document's #gh= address to #data=, so the
    // two keys name one page there.
    const toss = bare(want.pathname) === siteRoot() + 'pages/toss-render.html';
    const got = (k) => h.get(k) ?? (toss && (k === 'gh' || k === 'data') ? h.get(k === 'gh' ? 'data' : 'gh') : null);
    for (const [k, v] of own(want.hash)) if (got(k) !== v) return false;
    return true;
  }
  const here = (page) => !page || !located() || matches(page, location);

  // A fragment's own text with the walkthrough's keys taken out and others given in,
  // edited as text rather than through URLSearchParams, which would re-encode
  // a page's own keys (gh=o/r becomes gh=o%2Fr) under it.
  function rekey(raw, add, drop = [...KEYS, 'say', STOP]) {
    const s = String(raw || '').replace(/^#/, '');
    const cut = s.indexOf('#');
    const head = cut < 0 ? s : s.slice(0, cut), tail = cut < 0 ? '' : s.slice(cut);
    const ours = new RegExp(`^(${drop.join('|')})(=|$)`);
    const parts = head.split('&').filter(x => x && !ours.test(x));
    for (const [k, v] of add) parts.push(k + '=' + v);
    const h = parts.join('&') + tail;
    return h ? '#' + h : '';
  }

  // THE WALKTHROUGH TRAVELS IN THE ADDRESS, never in storage, so nothing is left
  // behind to expire. A link to stop i on another page is that page's address
  // with all of the walkthrough added to its fragment, so Back to an earlier stop
  // still works there, and `stop=` naming where to pick it up. The current
  // ?use= pin rides along, so the next page runs the same code.
  // A WALKTHROUGH THAT CAME FROM AN ID TRAVELS AS THE ID, `look=<id>`, while
  // the steps to carry are still the ones stored under it: the next page reads
  // the same record and opens at the stop. Steps changed on the way, as a
  // tapped link stamps the stops before it with this page, no longer match the
  // record, so they travel whole as before.
  function walkthroughUrl(page, steps, i, base) {
    const u = base ? new URL(base.href) : resolvePage(page);
    const pin = new URLSearchParams(location.search).get('use');
    if (pin && !u.searchParams.has('use')) u.searchParams.set('use', pin);
    const id = run && run.look && JSON.stringify(spec(steps)) === run.lookSpec ? run.look : '';
    u.hash = rekey(u.hash, [id ? ['look', encodeURIComponent(id)] : ['steps', encode(spec(steps))], [STOP, String(i + 1)]]);
    return u.href;
  }

  // A LINK TO A PLACE ON THE PAGE THE READER IS ON, for whatever found the
  // place to hand on: the FAB's Inspect list mints one per component. On a
  // page with an address of its own the keys go in its fragment. A tossed page
  // has none: it is a frame, and its fragment rides inside the shell's, after
  // the address, written the way python/showing.py writes it (the separator
  // as %23 and the fragment's own % and & escaped, since a second raw # is
  // not a legal URL character and an iPhone re-encodes a link that holds
  // one). `framed` says the place is in the page this document frames, for a
  // caller that lives in the shell; a caller inside the frame needs no flag.
  function linkTo(at, say, framed) {
    const keys = [['show', encodeURIComponent(at)]].concat(say ? [['say', encodeURIComponent(say)]] : []);
    const nest = (loc) => {
      const cut = loc.hash.search(/%23|.#/);
      const head = cut < 0 ? loc.hash : loc.hash.slice(0, loc.hash[cut] === '%' ? cut : cut + 1);
      const frag = keys.map(([k, v]) => k + '=' + v).join('&').replace(/%/g, '%25').replace(/&/g, '%26');
      return loc.origin + loc.pathname + loc.search + head + '%23' + frag;
    };
    try {
      if (framed) return nest(location);
      if (located()) return location.origin + location.pathname + location.search + rekey(location.hash, keys);
      if (parent !== window && /^https?:$/.test(parent.location.protocol)) return nest(parent.location);
    } catch { /* a parent on another origin: no address to build on */ }
    return '';
  }

  // Where the reader is, less the walkthrough's own keys, so writing stop= is not
  // read as the reader going somewhere.
  const placeNow = () => location.origin + location.pathname + location.search + rekey(location.hash, []);

  // This page as an address a walkthrough can name: its path from the site's root,
  // its query less a ?use= pin, and its own fragment less the walkthrough's keys.
  function pageHere() {
    const root = siteRoot();
    const path = location.pathname.startsWith(root) ? location.pathname.slice(root.length) : location.pathname.replace(/^\//, '');
    // As text, for the reason queryPairs is.
    const qs = location.search.replace(/^\?/, '').split('&').filter(x => x && !/^use(=|$)/.test(x)).join('&');
    return ((path || './') + (qs ? '?' + qs : '') + rekey(location.hash, [])).replace(/!/g, '%21');
  }

  // WHERE THE READER IS, kept in the address as `stop=<n>`, counted from 1, so
  // Back, a reload or a copied link opens at that stop, and the original link,
  // which has none, opens at the first. Written with replaceState, which fires
  // no hashchange, so a page routing on its own fragment is not re-routed. A
  // document with no real address of its own has nowhere to write it.
  const STOP = 'stop';
  function markStop(i) {
    if (!located()) return;
    try {
      const h = rekey(location.hash, i == null ? [] : [[STOP, String(i + 1)]], [STOP]);
      history.replaceState(history.state, '', location.pathname + location.search + h);
    } catch { /* a history that refuses: the walkthrough still runs, it just will not reopen here */ }
  }

  // THIS DOCUMENT'S KEYS: the part of the fragment before a nested '#'. A toss
  // shell's fragment carries the framed page's address and, after a second
  // '#', the page's own fragment; URLSearchParams splits on '&' before it reads
  // a key, so a page fragment with two keys would surface as the shell's own
  // and run a second marker on the shell (lib/gh-boot.js says the same).
  const own = (hash) => new URLSearchParams(
    String(hash == null ? location.hash : hash).replace(/^#/, '').split('#')[0]);

  function fromHash(hash) {
    const p = own(hash);
    return introduce(sequence(p), p.get('intro'));
  }

  function introduce(seq, text) {
    const intro = norm(text).slice(0, MAX_SAY);
    if (!intro) return seq;
    // One message per card. The intro is the first card's message when that
    // card points at something and has none of its own, so the first card
    // shows a place and says one thing (the owner, 2026-10-16); otherwise it
    // is a card of its own, ahead of the rest.
    if (seq && seq[0] && seq[0].at && !seq[0].miss && !seq[0].say) return [{ ...seq[0], say: intro }, ...seq.slice(1)];
    return [{ at: '', say: intro, tap: false }, ...(seq || [])];
  }

  function sequence(p) {
    if (p.has('steps')) {
      try { return clean(decode(p.get('steps'))) || [{ miss: 'This link carries no steps.' }]; }
      catch { return [{ miss: 'This link’s steps could not be read.' }]; }
    }
    if (p.has('walkthrough')) {
      const name = p.get('walkthrough');
      let walkthroughs;
      try { walkthroughs = JSON.parse(document.getElementById('look-walkthroughs')?.textContent || '{}'); }
      catch (e) {
        log(`the page's look-walkthroughs block is not JSON: ${e.message}`);
        return [{ miss: 'This page’s walkthroughs could not be read.' }];
      }
      return clean(walkthroughs[name]) || [{ miss: `This page declares no walkthrough named “${name}”.` }];
    }
    const tap = p.has('tap');
    if (tap || p.has('show')) return clean([{ at: p.get(tap ? 'tap' : 'show'), say: p.get('say'), tap }]);
    return null;
  }

  // The look keys alone, so a page rewriting its own keys is not a new ask.
  const signature = (hash) => {
    const p = own(hash);
    return [...KEYS, 'say'].map(k => p.get(k)).join('\u0000');
  };

  // ── drawing ─────────────────────────────────────────────────────────────

  const css = (el, s) => { el.style.cssText += s; return el; };
  const box = (el, o) => {
    for (const k in o) {
      const v = Math.round(o[k]) + 'px';
      if (el.style[k] !== v) el.style[k] = v;
    }
  };
  const node = (tag, look, style) => {
    const el = document.createElement(tag);
    if (look) el.setAttribute('data-look', look);
    return css(el, style || '');
  };

  const BTN = 'font:inherit;font-size:14px;font-weight:600;line-height:1;padding:8px 12px;' +
    'border-radius:8px;border:1px solid transparent;cursor:pointer;margin:0;';
  const PRIMARY = BTN + 'background:var(--color-primary,#4f46e5);color:var(--color-primary-content,#fff);';
  const GHOST = BTN + 'background:transparent;color:inherit;';
  const OUTLINE = 'border-color:var(--color-base-300,#d4d4d8);';
  // daisyUI's error colour, with its default for a page without a theme.
  const ERR = 'var(--color-error,#dc2626)';
  const QUIET = 'font:12px/1.2 ui-monospace,SFMono-Regular,Menlo,monospace;opacity:.6;white-space:nowrap;';
  // The step's number, on the target and in the dock: dark on yellow in both
  // themes, since the yellow does not change with the theme. Shown with its
  // display named, since clearing an inline display drops this one with it.
  const BADGE = 'display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;' +
    `min-width:22px;height:22px;padding:0 6px;border-radius:11px;border:0;margin:0;background:${WARN};` +
    'color:#1f2937;font:700 13px/1 ui-sans-serif,system-ui,-apple-system,sans-serif;';
  const FLEX = 'inline-flex';

  // ICONS ARE PHOSPHOR'S, as classes, like every page here. A page that does
  // not load Phosphor, which is what the toss renderer injects this kit into,
  // gets the two weights the marker uses from the CDN the pages use, since a
  // Phosphor class with no stylesheet behind it draws nothing at all. A page
  // that loads them already, by link or inlined, is left as it is.
  const PH = 'https://cdn.jsdelivr.net/npm/@phosphor-icons/web@2.1.2/src/';
  function drawn(weight) {
    const i = document.createElement('i');
    i.className = `${weight} ph-x`;
    css(i, 'position:absolute;visibility:hidden;');
    document.documentElement.append(i);
    const glyph = getComputedStyle(i, '::before').content;
    i.remove();
    return !!glyph && !/^(none|normal|""|'')$/.test(glyph);
  }
  function icons() {
    for (const w of ['bold', 'fill']) {
      if (document.querySelector(`link[href*="@phosphor-icons/web"][href*="/${w}/"]`) || drawn(`ph-${w}`)) continue;
      const l = document.createElement('link');
      l.rel = 'stylesheet';
      l.href = `${PH}${w}/style.css`;
      (document.head || document.documentElement).append(l);
    }
  }
  const icon = (name, weight = 'ph-bold') => {
    const i = document.createElement('i');
    i.className = `${weight} ${name}`;
    i.setAttribute('aria-hidden', 'true');
    return css(i, 'display:block;line-height:1;');
  };

  // THE HAND SAYS WHAT TO DO. A ringed control with a hand bobbing under it
  // was read as "tap this" and never said so (the owner, 2026-10-16), so the
  // hand carries a short label: the step's own (`"tap": "Tap to open"`), else
  // one chosen from the reader's pointer and from where the control leads.
  // Only the hand bobs; a label that moved would be harder to read.
  function pointer(layer) {
    const p = node('div', 'pointer', 'position:absolute;display:none;align-items:flex-start;gap:2px;');
    const hand = node('i', '', 'font-size:36px;line-height:1;flex:none;' +
      `color:${WARN};filter:drop-shadow(0 1px 1px rgba(0,0,0,.35));`);
    hand.className = 'ph-fill ph-hand-pointing';
    const label = node('span', '', 'margin-top:12px;padding:3px 8px;border-radius:6px;white-space:nowrap;' +
      'background:var(--color-neutral,#1f2937);color:var(--color-neutral-content,#fff);' +
      'font:600 13px/1.3 ui-sans-serif,system-ui,-apple-system,sans-serif;box-shadow:0 2px 8px rgba(0,0,0,.25);');
    label.dataset.act = '';
    p.append(hand, label);
    p.hand = hand;
    p.label = label;
    layer.append(p);
    return p;
  }

  // Where a tap on a control takes the reader: '' for this page, 'tab' for a
  // new tab, 'page' for another document. Read from a link's href, so a
  // control that navigates by script is not caught, and a link that only
  // changes the query is taken to stay, since an app routes those in place.
  // A link in a framed document moves the frame, not this page.
  function leaves(el) {
    const a = el && el.closest('a[href]');
    if (!a) return '';
    if ((a.getAttribute('target') || '').toLowerCase() === '_blank') return 'tab';
    if (winOf(a) !== window) return '';
    try {
      const u = new URL(a.getAttribute('href'), location.href);
      return u.origin !== location.origin || u.pathname !== location.pathname ? 'page' : '';
    } catch { return ''; }
  }

  const coarse = () => { try { return matchMedia('(pointer: coarse)').matches; } catch { return false; } };
  // A control that opens another page says how to come back in the label,
  // the one place the reader is already looking, unless the walkthrough goes along
  // with it (carry), when there is nothing to come back for.
  const actOf = (s, leave, carried) => s.act || (carried ? (coarse() ? 'Tap to open' : 'Click to open')
    : leave === 'page' ? (coarse() ? 'Tap; Back returns here' : 'Click; Back returns here')
    : leave === 'tab' ? 'Opens a new tab' : coarse() ? 'Tap here' : 'Click here');

  // THE TAP CARRIES THE WALKTHROUGH when the control is a link to another page and
  // the next stop belongs there: it names that page, or names none and so is
  // taken to be on the page the tap opens. The walkthrough's keys go onto the link
  // just before the browser follows it, so the next page opens at the next
  // stop with nothing stored (the owner, 2026-10-17: tap as directed and the
  // panel just updates). The stops up to the tap are stamped with this page,
  // so Back on the next page comes back here. A link to a page the next stop
  // does not name is left alone, and so is a control that navigates by
  // script, which the walkthrough cannot see in advance; Back still finds the stop,
  // since the address keeps it. carryTo answers whether a link would carry.
  function carryTo(target, r, i) {
    const a = target && target.closest && target.closest('a[href]');
    const next = r.steps[i + 1];
    if (!a || !next || !located() || winOf(a) !== window) return null;
    let u;
    try { u = new URL(a.getAttribute('href'), location.href); } catch { return null; }
    if (u.origin === location.origin && bare(u.pathname) === bare(location.pathname)) return null;
    return !next.page || matches(next.page, u) ? { a, u } : null;
  }
  function carry(target, r, i) {
    const c = carryTo(target, r, i);
    if (!c) return;
    const here_ = pageHere();
    const steps = r.steps.map((s, j) => j <= i && !s.page ? { ...s, page: here_ } : s);
    const before = c.a.getAttribute('href');
    c.a.setAttribute('href', walkthroughUrl('', steps, i + 1, c.u));
    setTimeout(() => { if (c.a.isConnected) c.a.setAttribute('href', before); }, 0);
  }


  const button = (go, label, content, style) => {
    const b = node('button', '', style);
    b.type = 'button';
    b.dataset.go = go;
    b.setAttribute('aria-label', label);
    b.append(content);
    return b;
  };

  // THE WORDS SIT IN A DOCK, the same place on every step: a card beside the
  // target had to find room near it on every step and every frame, covered
  // what sat there, and left the reader hunting for it after a scroll. The
  // dock is tied to its target by the step's number instead of by nearness,
  // and the page under it scrolls freely. A walkthrough gets a counter and arrows; a
  // lone landing gets its message and a close.
  // A LOOK STEP AND A DO STEP ARE DIFFERENT ASKS, and the dock says which. A
  // look step (here is the thing) tints its target and moves on with the
  // filled forward arrow. A do step (tap: true) rings its target and puts the
  // same yellow hand in the forward arrow's place until the reader's tap on
  // the page unlocks it: tapping the hand meanwhile says what to tap (tip()),
  // and the tap turns the hand into the arrow (complete()). A quiet Skip below
  // the message jumps to the first later step whose target exists now, past
  // whatever the skipped tap would have made, so leaving a do step undone
  // never lands on a step that cannot be shown; Back likewise passes over
  // steps whose targets are gone. Where those land is navOf()'s to say.
  // WHAT A MISSED STEP WAS LOOKING FOR, in the reader's words: the step's
  // message up to its first colon, where the walkthrough's messages name
  // their target ("Biennium switch: now the rail size"), else the anchor
  // made readable (biennium-switch reads "biennium switch", text:Files reads
  // "Files" in quotes).
  function nameOf(s) {
    const head = norm(s.say).split(':')[0];
    if (s.say && head !== norm(s.say) && head.length >= 2 && head.length <= 60)
      return /^[A-Z][a-z]/.test(head) ? head[0].toLowerCase() + head.slice(1) : head;
    const at = String(s.at || '');
    if (at.startsWith('text:')) return `\u201c${norm(at.slice(5))}\u201d`;
    if (at.startsWith('css:')) return `the element ${at.slice(4)}`;
    if (at.startsWith('component:')) return `the ${at.slice(10)} component`;
    return `the ${at.replace(/[-_]+/g, ' ')}`;
  }
  // The session the report's mark opens: the one that saved the walkthrough
  // (sourceOf, its claude.ai id resolved by enrichSource where the record
  // holds only the local one), or none.
  const sessionUrl = (r) => (r && r.source && r.source.agent ? CLAUDE + r.source.agent : '');

  // THE BRANCH A WALKTHROUGH SHOWS, WHEN THIS PAGE IS NOT RUNNING IT. A record
  // names the branch it was saved for, and a link without that ?use= pin runs
  // main, where the branch's elements may not exist yet (2026-12-25: a tap
  // step on a draft page failed that way and the dock did not say so).
  // `running` is the ref the page's library came from. Nothing is claimed for
  // another repository's branch, which ?use= does not pin; for a page pinned
  // to a commit, which may be on the branch; or for a tossed page, whose ref is
  // in its address. The two refs are facts, and the wording leaves it there: a
  // merged branch's walkthrough also runs on main, and may fail otherwise.
  const TOOLS = 'mehrlander/web-tools';
  function offBranch(r) {
    const src = r.source;
    if (!src || !src.branch || src.branch === 'main' || src.repo !== TOOLS || !located()) return null;
    if (location.pathname === siteRoot() + 'pages/toss-render.html') return null;
    const running = (window.__refFor && window.__refFor(TOOLS)) || new URLSearchParams(location.search).get('use') || 'main';
    if (running === src.branch || /^[0-9a-f]{7,40}$/i.test(running)) return null;
    const u = new URL(location.href);
    u.searchParams.set('use', src.branch);
    return { branch: src.branch, running, href: walkthroughUrl('', r.steps, r.i, u) };
  }

  // What failed, and why where the kit can tell: the dock's sentence, and the
  // report's.
  function missOf(r) {
    const what = nameOf(r.steps[r.i]), off = offBranch(r);
    return (r.hidden ? `the walkthrough found ${what}, but it is hidden` : `the walkthrough couldn't find ${what}`)
      + (off ? `; it was made on the branch ${off.branch}, and this page is running ${off.running}.` : '.');
  }

  // THE FAILURE REPORT (the owner, 2026-12-10: a button "to copy a message
  // and then go back to the session ... to paste the fail message so it can
  // fix it"). Plain text a session can act on: which walkthrough and step,
  // why it failed, what it looked for, where, in which documents, for how
  // long, on what screen. Read when Copy is pressed, so it says what is true
  // then.
  function reportOf(r) {
    const s = r.steps[r.i], n = r.steps.length;
    const where = docs().map((d, k) => {
      if (d === document) return 'the top window';
      let f = null;
      try { f = d.defaultView.frameElement; } catch { /* another origin */ }
      return `frame ${k} (${clip((f && f.getAttribute('src')) || d.URL, 160)})`;
    });
    const waited = r.sought ? (((r.missed || Date.now()) - r.sought) / 1000).toFixed(1) : '?';
    const since = r.missed ? ((Date.now() - r.missed) / 1000).toFixed(1) : '0';
    return [
      wording('walkthrough_failed'),
      `Why: ${missOf(r)}`,
      `Walkthrough: ${r.look ? 'look=' + r.look : 'steps carried in the link'}`,
      `Step: ${r.i + 1} of ${n}`,
      `Anchor: ${s.at}`,
      `Says: ${s.say ? clip(s.say, 300) : '(nothing)'}`,
      `Result: ${r.hidden ? 'found, but hidden' : 'not found'}`,
      `Address: ${siteAt().href}`,
      `Branch it was made on: ${(r.source && r.source.branch) || 'none named'}`,
      `Step's page: ${s.page || 'none named (the page the walkthrough runs on)'}`,
      `Searched: ${where.join('; ')}`,
      `Waited: ${waited} s before the miss, then ${since} s more`,
      `Screen: ${innerWidth} x ${innerHeight} px; ${navigator.userAgent}`,
      `Session that made it: ${sessionUrl(r) || 'unknown'}`,
    ].join('\n');
  }
  // THE DETAILS SHOW AT ONCE (the owner, 2026-12-25: "once there's an error,
  // that's kind of what you're ready to see is why ... I just want to take a
  // screenshot of it anyway"). They stood behind a Report button before. The
  // area holds what the rest of the dock does not already say, unscrolled, so
  // one screenshot takes it all: the step's number is in the row above, the
  // cause in the sentence, and the address is without the walkthrough's own
  // keys, which can carry every step. Copy takes the whole of reportOf. Copy
  // and the Claude mark beside it are the owner's of 2026-12-10, the mark
  // where the session that made the walkthrough is known: claude-mark.js's
  // (gh-boot's BOOT carries it), or an open-in-new arrow on a page that runs
  // look.js without it (the kit's demo, a bare script tag).
  function reportArea(r) {
    const s = r.steps[r.i], at = siteAt();
    const area = node('div', '', 'display:flex;align-items:flex-start;gap:4px;margin-top:8px;padding:8px 4px 8px 10px;' +
      'border-radius:8px;background:var(--color-base-200,#f4f4f5);color:var(--color-base-content,#1f2937);');
    area.dataset.lookReport = '';
    const list = node('dl', '', 'flex:1;min-width:0;margin:0;display:grid;grid-template-columns:auto minmax(0,1fr);gap:4px 10px;' +
      'font-size:13px;line-height:1.4;user-select:text;-webkit-user-select:text;');
    const row = (name, value) => {
      const dt = node('dt', '', 'margin:0;opacity:.7;'), dd = node('dd', '', 'margin:0;overflow-wrap:anywhere;');
      dt.textContent = name;
      dd.textContent = value;
      list.append(dt, dd);
      return dd;
    };
    row('Walkthrough', r.look || 'carried in the link');
    row('Anchor', s.at).dataset.lookAnchor = '';
    row('Says', s.say ? clip(s.say, 300) : '(nothing)');
    row('Page', clip(at.origin + at.pathname + at.search + rekey(at.hash, []), 300));
    const acts = node('div', '', 'display:flex;flex-direction:column;align-items:center;gap:2px;flex:none;');
    const copy = node('button', '', GHOST + 'font-size:16px;padding:6px;opacity:.8;');
    copy.type = 'button';
    copy.dataset.copy = '';
    copy.setAttribute('aria-label', 'Copy the report');
    copy.append(icon('ph-copy'));
    acts.append(copy);
    const url = sessionUrl(r);
    if (url) {
      const go = node('a', '', GHOST + 'display:block;padding:5px;text-decoration:none;');
      go.href = url;
      go.target = '_blank';
      go.rel = 'noopener';
      go.dataset.lookSession = '';
      go.setAttribute('aria-label', 'Open the session that made this walkthrough');
      const mark = window.claudeMark ? css(window.claudeMark.el({ cls: '' }), 'display:block;width:18px;height:18px;')
        : css(icon('ph-arrow-square-out'), 'font-size:16px;');
      go.append(mark);
      acts.append(go);
    }
    area.append(list, acts);
    return area;
  }

  function dockBody(dock, s, i, n, el, hidden, nav, r) {
    dock.textContent = '';
    if (r) { r.fabSlot = null; r.walkClose = null; }
    const head = node('div', '', '');
    const row = node('div', '', 'display:flex;align-items:center;gap:8px;');
    const mark = node('button', '', BADGE + 'cursor:pointer;flex:none;');
    mark.type = 'button';
    mark.dataset.mark = '';
    mark.dataset.away = '';
    mark.textContent = badgeOf(s, i);
    mark.setAttribute('aria-label', `Step ${badgeOf(s, i)}: show every step`);
    mark.style.display = n > 1 ? FLEX : 'none';
    row.append(mark);
    const say = node('p', '', 'margin:0;');
    say.dataset.say = '';
    const note = !s.miss && !s.at;
    const go = r && r.go;
    let lost = false;
    if (s.miss) say.textContent = s.miss;
    else if (go) say.textContent = s.say || 'This stop is on another page.';
    else if (note) say.textContent = s.say;
    else if (el) say.textContent = s.say || (s.tap ? 'Tap the ringed control.' : '');
    else if (nav.need >= 0) say.textContent = `This step needs step ${nav.need + 1} first.`;
    else {
      // A MISS READS AS A FAILURE (the owner, 2026-12-10: "it still looks
      // basically normal but you read it and it's like oh this doesn't exist
      // la di da"). While the watch is still searching (r.searching,
      // SEARCH_FOR) it says so, so the failure is not a false alarm; then the
      // dock turns the error colour, says the step did not work and why
      // (missOf), and shows the details under it (reportArea).
      say.textContent = r && !r.searching ? `This step didn't work: ${missOf(r)}` : `Looking for ${nameOf(s)}\u2026`;
      lost = true;
    }
    let hand = null, skip = null;
    if (n > 1) {
      // The counter opens the list as the number does, and goes on opening it
      // while the number is the way back to a target out of sight.
      const count = node('button', '', QUIET + 'background:transparent;border:0;margin:0;padding:4px 2px;color:inherit;cursor:pointer;');
      count.type = 'button';
      count.dataset.list = '';
      count.setAttribute('aria-label', 'Show every step');
      count.textContent = `${i + 1} of ${n}`;
      row.append(count, node('span', '', 'flex:1'));
      // One navigation row, whether the FAB has arrived yet or not.
      // 28px tall, the glyph's height: the row is only as tall as the step's
      // number and count beside it, so it does not push the message down.
      const CHEV = GHOST + 'font-size:24px;padding:2px 4px;border:0;color:var(--color-primary,#4f46e5);';
      const back = button(String(nav.back - i), 'Back', icon('ph-caret-left'), CHEV);
      if (nav.back < 0) { back.disabled = true; css(back, 'color:var(--color-base-content,#1f2937);opacity:.25;cursor:default;'); }
      row.append(back);
      // The slot and exit are kept in place: a delayed FAB must not replace
      // the note field, its focus or its selection. syncFab reveals the slot
      // only after a launcher has mounted in this window or its host.
      const slot = node('div', '', 'display:none;flex:none;width:28px;height:28px;margin:0 -2px;');
      slot.dataset.lookFabSlot = '';
      row.append(slot);
      if (r) r.fabSlot = slot;
      if (nav.fwd < 0) {
        hand = node('button', '', BADGE + 'height:40px;min-width:48px;padding:0 12px;border-radius:8px;font-size:22px;cursor:pointer;');
        hand.type = 'button';
        hand.dataset.where = '';
        hand.setAttribute('aria-label', 'Your tap on the ringed control is the next step');
        hand.append(icon('ph-hand-pointing', 'ph-fill'));
        row.append(hand);
        skip = button(String(nav.skip - i), nav.skip < n ? `Skip to step ${nav.skip + 1}` : 'Skip and finish',
          nav.skip < n ? `Skip to step ${nav.skip + 1}` : 'Skip and finish',
          GHOST + 'font-size:14px;font-weight:500;padding:6px 2px;opacity:.7;display:inline-flex;align-items:center;gap:4px;');
        skip.append(css(icon('ph-caret-right'), 'font-size:13px;'));
      } else if (go) {
        row.append(goLink(go));
      } else {
        const ahead = !!el || note;
        row.append(nav.fwd < n
          ? button(String(nav.fwd - i), ahead ? 'Next' : 'Skip', icon('ph-caret-right'), CHEV)
          : button(String(nav.fwd - i), 'Done', 'Done', ahead ? PRIMARY : GHOST + OUTLINE));
      }
    }
    // A SINGLE CARD ENDS ON DONE, in place of the corner ✕ (the owner,
    // 2026-10-23): one way out, named as the end of something. The ✕ stays on
    // a walkthrough, which a reader may leave midway, on a Go card, whose stop
    // is elsewhere, and on a tap card not yet tapped, where Done would read as
    // finished.
    let finish = false;
    if (n <= 1) {
      say.style.flex = '1';
      row.append(say);
      if (go) row.append(goLink(go));
      else if (nav.done) row.append(button(String(nav.fwd - i), 'Done', 'Done', PRIMARY));
      else finish = !s.tap;
    }
    if (finish) {
      const done = node('button', '', PRIMARY + 'flex:none;');
      done.type = 'button';
      done.dataset.stop = '';
      done.setAttribute('aria-label', 'Done');
      done.append('Done');
      row.append(done);
    } else if (!(n <= 1 && nav.done)) {
      const close = node('button', '', GHOST + 'font-size:18px;padding:2px 4px;opacity:.6;');
      close.type = 'button';
      close.dataset.stop = '';
      close.setAttribute('aria-label', 'Close');
      close.append(icon('ph-x'));
      row.append(close);
      if (n > 1 && r) r.walkClose = close;
    }
    head.append(row);
    if (nav.need >= 0) {
      const wrap = node('div', '', 'display:flex;align-items:center;gap:10px;margin-top:8px;');
      say.style.flex = '1';
      wrap.append(say, button(String(nav.need - i), `Go to step ${nav.need + 1}`, `Step ${nav.need + 1}`, PRIMARY));
      head.append(wrap);
    } else if (n > 1) {
      say.style.marginTop = '2px';
      head.append(say);
    }
    // The miss's details, then its actions: the branch the walkthrough was
    // made on, where the page is not running it, then Look again, and the
    // console where a page has a FAB. Skip stays the forward arrow in the row
    // above. While still searching, the anchor alone.
    const failed = lost && !!r && !r.searching;
    if (lost && !failed) {
      const anchor = node('code', '', QUIET + 'display:block;white-space:normal;overflow-wrap:anywhere;margin-top:4px;');
      anchor.dataset.lookAnchor = '';
      anchor.textContent = s.at;
      head.append(anchor);
    }
    if (failed) {
      head.append(reportArea(r));
      const acts = node('div', '', 'display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:8px;');
      const off = offBranch(r);
      if (off) {
        const open = node('a', '', PRIMARY + 'text-decoration:none;display:inline-flex;align-items:center;gap:6px;');
        open.href = off.href;
        open.dataset.lookBranch = '';
        open.append(css(icon('ph-git-branch'), 'font-size:16px;'), 'Open on the branch');
        acts.append(open);
      }
      const again = node('button', '', GHOST + OUTLINE + 'display:inline-flex;align-items:center;gap:6px;');
      again.type = 'button';
      again.dataset.again = '';
      again.setAttribute('aria-label', 'Look again');
      again.append(css(icon('ph-arrows-clockwise'), 'font-size:15px;'), 'Look again');
      acts.append(again);
      if (fabWindow()) {
        const con = node('button', '', GHOST + 'font-size:18px;padding:6px;opacity:.6;');
        con.type = 'button';
        con.dataset.console = '';
        con.setAttribute('aria-label', 'Open the console, which says how the look went');
        con.append(icon('ph-terminal-window'));
        acts.append(con);
      }
      head.append(acts);
    }
    if (r) {
      // The line place() fills when something covers the target (coverOf).
      const cover = node('div', '', `margin:4px 0 0;font-size:14px;color:${ERR};display:none;`);
      cover.dataset.lookCovered = '';
      r.coverLine = cover;
      r.coverSaid = null;
      head.append(cover);
      const mine = drafts(r).filter(d => d.step === i);
      if (mine.length) head.append(noteList(mine, true));
    }
    dock.append(head);
    // THE FOOTER: the walkthrough's JSON behind braces and the note input on
    // the left; Send, once there are notes, and a do step's Skip on the right.
    // ONE MESSAGE PER CARD is the rule above it: a bold lead
    // over the message, and a line on how to come back from another page,
    // were each a second thing to read (the owner, 2026-10-16), so the intro
    // is a card's message or a card of its own, and the way back is the
    // hand's label.
    const end = node('div', '', 'display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:4px;');
    const json = node('button', '', GHOST + 'font-size:15px;padding:4px 2px;opacity:.5;');
    json.type = 'button';
    json.dataset.json = '';
    json.setAttribute('aria-label', 'Show this walkthrough as JSON');
    json.append(icon('ph-brackets-curly'));
    const left = node('span', '', 'display:flex;align-items:center;gap:6px;flex:1;min-width:0;');
    const right = node('span', '', 'display:inline-flex;align-items:center;gap:6px;flex:none;');
    left.append(r ? json : node('span'));
    if (r) {
      const all = drafts(r);
      left.append(...noteInput(r));
      if (all.length) {
        const out = node('button', '', GHOST + OUTLINE + 'font-size:13px;padding:6px 10px;display:inline-flex;align-items:center;gap:5px;');
        out.type = 'button';
        out.dataset.send = '';
        out.disabled = !!r.sending;
        out.setAttribute('aria-label', `Send ${all.length} note${all.length === 1 ? '' : 's'}`);
        out.append(css(icon('ph-paper-plane-tilt'), 'font-size:14px;'), `Send ${all.length}`);
        right.append(out);
      }
    }
    if (skip) right.append(skip);
    end.append(left, right);
    dock.append(end);
    if (r && r.source) dock.append(sourceLine(r.source));
    if (r && r.status) {
      const said = node('div', '', QUIET + 'opacity:.75;white-space:normal;margin-top:4px;');
      said.dataset.status = '';
      said.textContent = r.status;
      dock.append(said);
    }
    css(dock, `background:${el || note || go ? 'var(--look-dock-face,var(--color-base-100,#fff))'
      : failed ? `color-mix(in oklab, ${ERR} 12%, var(--color-base-100,#fff))`
      : `color-mix(in oklab, ${WARN} 14%, var(--color-base-100,#fff))`};`);
    // The edge in the error colour, over the FAB's or the marker's yellow.
    if (failed) dock.style.setProperty('--look-dock-edge', ERR); else dock.style.removeProperty('--look-dock-edge');
    dock.toggleAttribute('data-look-failed', failed);
    if (r) {
      r.fold = { head, row, mark, left, json, end, skip, field: left.querySelector('[data-draft]'), say: s.say || '',
                 can: n > 1 && (!!el || note) && !go && !s.miss && nav.need < 0 };
      fit(r);
      syncFab(r);
    }
    return hand;
  }

  function tellFab(...hosts) {
    for (const host of new Set(hosts.filter(Boolean))) {
      try { host.dispatchEvent(new host.CustomEvent('look:slot')); } catch { /* a host that has left */ }
    }
  }

  // Called by the placement loop as well as a new step: boot, frame arrival
  // and removal can all change which launcher serves an already open panel.
  function syncFab(r) {
    const host = r.fabSlot && !r.dock.hasAttribute('data-folded') ? fabWindow() : null;
    const attached = !!host;
    const slotDisplay = attached ? '' : 'none', closeDisplay = attached ? 'none' : '';
    if (r.fabSlot && r.fabSlot.style.display !== slotDisplay) r.fabSlot.style.display = slotDisplay;
    if (r.walkClose && r.walkClose.style.display !== closeDisplay) r.walkClose.style.display = closeDisplay;
    if (r.fabHost === host && r.slotted === attached) return;
    const prior = r.fabHost;
    r.fabHost = host;
    r.slotted = attached;
    document.documentElement.toggleAttribute('data-look-open', attached);
    tellFab(prior, host);
  }

  // ONE ROW OR THE WHOLE PANEL, the reader's choice, made in the number's list
  // and kept from step to step (the owner, 2026-10-23). Folded, the dock is the
  // number, the note field with the step's message as its placeholder, and
  // the check, so the page stays in view and a note is still one line away.
  // Typing opens it, since a note is written against the message, and it
  // folds again once the field is left empty. The dock is built whole and
  // folded by hiding, never redrawn, so the field being typed in keeps its
  // focus and a phone keeps its keyboard. A note step folds too, its message
  // in the field, which is what a lineup's options are: the page itself is
  // the content, and no mark is drawn on it. A step the reader must read
  // before anything else opens whatever the choice: a target not found, a
  // stop on another page, a step that needs an earlier one.
  function fit(r) {
    const f = r.fold;
    if (!f) return;
    const small = !!(r.compact && f.can && !r.open);
    r.dock.toggleAttribute('data-folded', small);
    (small ? f.left : f.row).prepend(f.mark);
    f.head.style.display = small ? 'none' : '';
    f.json.style.display = small ? 'none' : '';
    if (f.skip) f.skip.style.display = small ? 'none' : 'inline-flex';
    f.end.style.marginTop = small ? '0' : '4px';
    css(r.dock, small ? 'padding:5px 6px 5px 5px;border-radius:22px;' : 'padding:10px 10px 12px 14px;border-radius:14px;');
    if (f.field) {
      f.field.placeholder = small && f.say ? clip(f.say, 90) : 'Add a note';
      f.field.style.borderColor = small ? 'transparent' : 'var(--color-base-300,#d4d4d8)';
    }
  }
  // Folded again once the field is neither focused nor holding words.
  function refold(r) {
    if (run !== r || !r.open) return;
    const f = r.dock.querySelector('[data-draft]');
    if (f && (document.activeElement === f || f.value.trim())) return;
    r.open = false;
    fit(r);
  }

  // THE ARROWS CROSS PAGES THE WAY THEY CROSS STOPS. Pressing Next or Back
  // toward a stop on another page goes there, carrying the walkthrough and the stop
  // in the address, so an arrow takes one tap wherever its stop is (the owner,
  // 2026-10-17). Decided at the press, not when the dock is drawn: the dock
  // redraws the moment a tap lands, before an app has routed in place, and
  // an arrow fixed then as a link reloaded the app instead of moving on
  // (measured on the Map the same day). A Go card is left for a stop reached
  // any other way, such as a link that opens at a stop on another page.
  // A STOP ON THIS PAGE'S PATH IS OFFERED TO THE PAGE FIRST. Steps that differ
  // only in query, such as one call after another in the app's Calls view,
  // would otherwise each reload the page. The offer is a cancelable `look:route`
  // event carrying the address; a page that routes in place takes it by calling
  // preventDefault and moving to that address itself. A page that does not
  // listen is left the usual way.
  const routed = (href) => {
    const u = new URL(href);
    if (u.origin !== location.origin || bare(u.pathname) !== bare(location.pathname)) return false;
    const e = new CustomEvent('look:route', { detail: { href }, cancelable: true });
    dispatchEvent(e);
    return e.defaultPrevented;
  };
  const elsewhere = (r, j) => r && j >= 0 && j < r.steps.length && r.steps[j].page && !here(r.steps[j].page)
    ? walkthroughUrl(r.steps[j].page, r.steps, j) : '';
  // BACK OVER A TAP THAT WENT SOMEWHERE GOES BACK THERE. When this stop was
  // reached by a tap that moved the page in place, Back to the tap's stop
  // undoes the move: the browser's own Back when the tap added an entry to
  // history, else the address the tap left from. The walkthrough follows the page
  // back (popstate, in start), so the reader lands on the tap's stop again.
  function move(r, j) {
    const v = r.via[r.i];
    if (v && j === v.i) {
      if (history.length > v.len) return history.back();
      const u = new URL(v.href);
      if (u.origin + u.pathname + u.search === location.origin + location.pathname + location.search) {
        location.hash = u.hash;
        return step(j);
      }
      return window.Look.leave(v.href);
    }
    const away = elsewhere(r, j);
    if (away && !routed(away)) window.Look.leave(away); else step(j);
  }

  // Go: a real link, so it opens the way any link does (a long press offers a
  // new tab), carrying the walkthrough to the stop's page in its address.
  function goLink(href) {
    const a = node('a', '', PRIMARY + 'text-decoration:none;display:inline-flex;align-items:center;gap:6px;flex:none;');
    a.href = href;
    a.dataset.goPage = '';
    a.append('Go', css(icon('ph-arrow-right'), 'font-size:15px;'));
    return a;
  }

  // THE WALKTHROUGH AS JSON, a tooltip over the dock rather than a section inside
  // it: an expanding card pushed the message around and was not liked
  // (2026-10-16). The braces toggle it; a new step closes it, since the dock
  // is redrawn. The steps are shown as the kit runs them, in the shape a link
  // would carry, with a copy control in its corner.
  function specTip(r) {
    const old = r.dock.querySelector('[data-look="spec"]');
    if (old) return old.remove();
    hideTip(r);
    const t = node('div', 'spec', 'position:absolute;left:0;bottom:calc(100% + 10px);box-sizing:border-box;' +
      'width:min(24rem, calc(100vw - 24px));max-height:min(50vh, 26rem);overflow:auto;padding:10px 36px 10px 12px;' +
      'border-radius:10px;background:var(--color-neutral,#1f2937);color:var(--color-neutral-content,#fff);' +
      'box-shadow:0 6px 20px rgba(0,0,0,.25);cursor:auto;');
    t.setAttribute('role', 'tooltip');
    const pre = node('pre', '', 'margin:0;font:12px/1.45 ui-monospace,SFMono-Regular,Menlo,monospace;' +
      'white-space:pre-wrap;word-break:break-word;user-select:text;-webkit-user-select:text;');
    pre.dataset.spec = '';
    pre.textContent = JSON.stringify(spec(r.steps), null, 2);
    const copy = node('button', '', GHOST + 'position:absolute;top:6px;right:6px;font-size:15px;padding:6px;opacity:.75;');
    copy.type = 'button';
    copy.dataset.copy = '';
    copy.setAttribute('aria-label', 'Copy the JSON');
    copy.append(icon('ph-copy'));
    t.append(pre, copy);
    r.dock.append(t);
    perch(r, t);
  }

  // EVERY STEP, ONE TAP AWAY. The dock's number opens the walkthrough as a list,
  // the way the swipe deck's header mark opens its set, current step marked,
  // and a row goes to its step, on this page or another (the owner,
  // 2026-10-22). While the target is out of sight the number is the way back
  // to it instead (paintMark), and says so with an arrow.
  function stepList(r) {
    const old = r.dock.querySelector('[data-look="steps"]');
    if (old) return old.remove();
    hideTip(r);
    const t = node('div', 'steps', 'position:absolute;left:0;bottom:calc(100% + 10px);box-sizing:border-box;' +
      'width:min(26rem, calc(100vw - 24px));max-height:min(60vh, 30rem);overflow:auto;padding:6px;border-radius:12px;' +
      'background:var(--color-base-100,#fff);color:var(--color-base-content,#1f2937);' +
      'border:1px solid var(--color-base-300,#d4d4d8);box-shadow:0 10px 30px rgba(0,0,0,.18);cursor:auto;');
    t.setAttribute('role', 'menu');
    const noted = {};
    for (const d of drafts(r)) (noted[d.step] = noted[d.step] || []).push(d);
    let page = null;
    r.steps.forEach((s, j) => {
      const at = s.page || '';
      if (at && at !== page) {
        const head = node('div', '', QUIET + 'padding:6px 8px 2px;overflow:hidden;text-overflow:ellipsis;');
        head.textContent = (aboutOf(at) || at).replace(/^[^/]+\//, '');
        t.append(head);
      }
      page = at || page;
      const row = node('button', '', 'display:flex;align-items:flex-start;gap:8px;width:100%;box-sizing:border-box;' +
        'text-align:left;font:inherit;font-size:14px;line-height:1.35;padding:7px 8px;margin:0;border:0;border-radius:8px;' +
        `cursor:pointer;color:inherit;background:${j === r.i ? tint(35) : 'transparent'};`);
      row.type = 'button';
      row.dataset.jump = String(j);
      row.setAttribute('role', 'menuitem');
      if (j === r.i) row.setAttribute('aria-current', 'step');
      const num = node('span', '', BADGE + 'flex:none;');
      num.textContent = badgeOf(s, j);
      const words = node('span', '', 'flex:1;min-width:0;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;');
      words.textContent = s.say || s.miss || s.at;
      row.append(num, words);
      t.append(row);
      if (noted[j]) t.append(css(noteList(noted[j], false), 'margin:0 8px 4px 38px;'));
    });
    const fold = node('button', '', 'display:flex;align-items:center;gap:8px;width:100%;box-sizing:border-box;' +
      'text-align:left;font:inherit;font-size:14px;line-height:1.35;padding:8px 8px 6px;margin:4px 0 0;border:0;' +
      'border-top:1px solid var(--color-base-200,#e4e4e7);border-radius:0;cursor:pointer;color:inherit;background:transparent;opacity:.75;');
    fold.type = 'button';
    fold.dataset.fold = '';
    fold.setAttribute('role', 'menuitem');
    fold.append(css(icon(r.compact ? 'ph-arrows-out-line-vertical' : 'ph-arrows-in-line-vertical'), 'font-size:15px;width:22px;text-align:center;'),
      r.compact ? 'Open the panel' : 'Fold to one row');
    t.append(fold);
    r.dock.append(t);
    perch(r, t);
    const cur = t.querySelector('[aria-current]');
    if (cur) t.scrollTop = Math.max(0, cur.offsetTop - t.clientHeight / 2 + cur.offsetHeight / 2);
  }

  // ── a reader's notes ────────────────────────────────────────────────────

  // A NOTE ON ANY STEP, SENT WHEN THE READER SAYS. Each card takes notes, held
  // as drafts in this browser until Send appends them to the estate's notes
  // store (kits/notes.js; skills/notes reads and answers them), each about
  // the file its step shows, quoting the marked words when they are short
  // enough to quote, and naming the step it was written on (the owner,
  // 2026-10-22). Drafts are the one thing this kit stores, since they are the
  // reader's own words and no address should carry them. They are kept per
  // walkthrough under a key read from its anchors and messages, which a page
  // stamped into a stop (carry) does not change, so they follow the
  // walkthrough from page to page on one site.
  const DRAFTS = 'look:notes:';
  function draftKey(steps) {
    let h = 0x811c9dc5;
    for (const ch of JSON.stringify(steps.map(s => [s.at || '', s.say || '', s.miss || ''])))
      h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
    return DRAFTS + h.toString(36);
  }
  function drafts(r) {
    try { const v = JSON.parse(localStorage.getItem(r.key) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
  }
  function keepDrafts(r, list) {
    try {
      if (list.length) localStorage.setItem(r.key, JSON.stringify(list)); else localStorage.removeItem(r.key);
      return true;
    } catch { return false; }
  }

  // A note's subject: the file a page shows, read from the address that shows
  // it (the toss renderer's gh= or a route's key, a viewer's src=, in the query
  // or the fragment), else the page itself on its github.io site. A framed page
  // has no address of its own and is read from the window that shows it. A space
  // is written %20, as in a range note (kits/range-notes.js).
  function aboutOf(page) {
    let u;
    try { u = page ? resolvePage(page) : new URL(siteAt().href); } catch { return ''; }
    const keys = ['gh', 'src', 'data', 'pdf'];
    for (const part of [u.search, String(u.hash).replace(/^#/, '').split('#')[0]]) {
      for (const [k, v] of queryPairs(part)) {
        const m = keys.includes(k) && String(v).match(/^([\w.-]+\/[\w.-]+)(?:@[^:\s]+)?:([^?#]+)/);
        if (m) return m[1] + ':' + m[2].replace(/[\s%]/g, encodeURIComponent);
      }
    }
    const owner = u.hostname.endsWith('.github.io') ? u.hostname.split('.')[0] : '';
    const [, repo, ...rest] = u.pathname.split('/');
    const path = rest.join('/') || 'index.html';
    return owner && repo ? `${owner}/${repo}:${path}` : '';
  }

  const clip = (s, n) => { s = norm(s); return s.length > n ? s.slice(0, n - 1) + '…' : s; };

  // A step's drafted notes as text: on its card, each with a remove, and under
  // its row in the step list, where they are read rather than hovered (rule 10
  // of the house style, and a page the toss shows has no tip kit to lend).
  function noteList(list, removable) {
    const wrap = node('div', 'notes', 'display:flex;flex-direction:column;gap:4px;margin-top:6px;');
    for (const d of list) {
      const row = node('div', '', 'display:flex;align-items:flex-start;gap:6px;font-size:13px;line-height:1.4;' +
        `padding:4px 4px 4px 8px;border-radius:8px;background:${tint(18)};`);
      const words = node('span', '', 'flex:1;min-width:0;white-space:pre-wrap;word-break:break-word;' +
        (removable ? '' : 'display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;'));
      words.textContent = d.text;
      row.append(css(icon('ph-chat-circle-text'), 'font-size:13px;margin-top:3px;opacity:.6;flex:none;'), words);
      if (removable) {
        const x = node('button', '', GHOST + 'font-size:12px;padding:3px;opacity:.55;flex:none;');
        x.type = 'button';
        x.dataset.drop = d.id;
        x.setAttribute('aria-label', 'Remove this note');
        x.append(icon('ph-x'));
        row.append(x);
      }
      wrap.append(row);
    }
    return wrap;
  }

  // THE NOTE IS ONE LINE, READY TO TYPE, beside the braces, with a green check
  // that adds it (the owner, 2026-10-22: a box that opened was more than the
  // job needed). Enter adds it too. The page under the dock may answer keys of
  // its own (Budget bills binds the arrows and letters), so a key typed here
  // stops here, and Escape leaves the field rather than the walkthrough.
  function noteInput(r) {
    const field = node('input', '', 'font:inherit;font-size:14px;line-height:1.3;flex:1;min-width:0;width:0;box-sizing:border-box;' +
      'margin:0;padding:6px 8px;border-radius:8px;border:1px solid var(--color-base-300,#d4d4d8);' +
      'background:var(--color-base-100,#fff);color:inherit;text-overflow:ellipsis;' +
      'cursor:text;user-select:text;-webkit-user-select:text;');
    field.type = 'text';
    field.dataset.draft = '';
    field.placeholder = 'Add a note';
    field.setAttribute('aria-label', 'A note on this step, or on anything');
    field.value = r.typing || '';
    field.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') field.blur();
      else if (e.key === 'Enter') { e.preventDefault(); addDraft(r); }
    });
    const add = node('button', '', BTN + 'font-size:15px;padding:6px 8px;flex:none;');
    add.type = 'button';
    add.dataset.add = '';
    add.setAttribute('aria-label', 'Add the note');
    add.append(icon('ph-check'));
    // GREEN ONLY WITH SOMETHING TO ADD (the owner, 2026-10-23): an empty field
    // leaves the check grey, so the colour says the press will act. Grey, not
    // disabled: a press on it finds nothing to add and puts the cursor in the
    // field (addDraft), and a value set without typing still adds.
    const paint = () => {
      const has = !!field.value.trim();
      add.setAttribute('aria-disabled', String(!has));
      css(add, has
        ? 'background:var(--color-success,#16a34a);color:var(--color-success-content,#fff);border-color:transparent;opacity:1;cursor:pointer;'
        : 'background:transparent;color:inherit;border-color:var(--color-base-300,#d4d4d8);opacity:.35;cursor:default;');
    };
    field.addEventListener('input', () => { r.typing = field.value; paint(); });
    paint();
    return [field, add];
  }

  function addDraft(r) {
    const area = r.dock.querySelector('[data-draft]');
    const text = String(area ? area.value : r.typing || '').trim();
    if (!text) { if (area) area.focus(); return; }
    const s = r.steps[r.i], n = r.steps.length;
    const words = r.el ? norm(r.el.innerText || r.el.textContent) : '';
    const list = drafts(r);
    list.push({
      id: 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      step: r.i,
      about: aboutOf(r.go ? s.page : '') || 'mehrlander/web-tools',
      // Only words short enough to be the marked words: a container's whole
      // text (a footer of labels, 190 characters) quoted nothing.
      quote: words && words.length <= 80 ? words : '',
      where: `Written on walkthrough step ${r.i + 1} of ${n}` + (s.say ? `: "${clip(s.say, 160)}"` : '.'),
      text,
      at: new Date().toISOString(),
    });
    const kept = keepDrafts(r, list);
    r.status = kept ? '' : 'This browser would not keep the note.';
    if (kept) r.typing = '';
    redraw(r);
    const again = r.dock.querySelector('[data-draft]');
    if (again) again.focus();
  }

  function dropDraft(r, id) {
    keepDrafts(r, drafts(r).filter(d => d.id !== id));
    redraw(r);
  }

  // SENDING TAKES THE ANNOTATION KIT'S PATH (kits/annotate.js, saveNotes): the
  // reader's token, the registry repository, kits/notes.js's compare-and-swap
  // append, one note per draft, all of them in one write, since each write
  // carries the whole store (seven sent one by one took seven, 2026-10-22). A
  // page the toss renderer showed boots none of that, so gh-api.js and the
  // kits are fetched from this site on the press. The drafts are let go only
  // once their notes are on main, so a failure keeps them for another Send.
  const REGISTRY = () => (window.__app && window.__app.REGISTRY_REPO) || 'mehrlander/web-tools-private';
  async function registryToken() {
    if (!window.GH) {
      const at = siteAt();
      // A copy of its own (?look). gh-api.js boots the page only for the import
      // lib/entry.js makes, and a module runs once: loaded here first, under the
      // address entry.js names, it left a page still starting with no `gh`.
      const m = await import(at.origin + siteRoot(at) + 'lib/gh-api.js?look');
      if (!window.GH) window.GH = m.default;
    }
    const loader = window.gh && typeof window.gh.load === 'function' ? window.gh
      : new window.GH({ repo: 'mehrlander/web-tools', ref: 'main', loadBase: 'lib/' });
    // The saved token has one reader, gh-auth.js (node/test/token-one-owner.test.mjs),
    // which a page that boots nothing has not loaded either.
    const token = window.TOKEN || (window.ghAuth || (await loader.load('gh-auth.js'), window.ghAuth))?.resolve?.() || '';
    if (!token) throw new Error('no GitHub token is saved in this browser');
    return { loader, token };
  }
  async function notesApi() {
    const { loader, token } = await registryToken();
    if (!window.RepoAddress) await loader.load('kits/repo-address.js');
    if (!window.Notes) await loader.load('kits/notes.js');
    if (!window.Notes) throw new Error('kits/notes.js did not load');
    return { Notes: window.Notes, token };
  }
  // A STORED WALKTHROUGH IS READ THE WAY A NOTE IS SENT: the reader's token,
  // the registry repository on main, and the contents API rather than raw,
  // which lags a push by minutes, and no-store, so a walkthrough saved a
  // moment ago opens. The id names its folder: <yymmdd>-<six>, under
  // looks/<yyyy>/<mm>/. A failure is a sentence the dock can show.
  const job = (name, fn) => (window.__job ? window.__job(name, { cause: 'tap' }, fn) : fn());
  const LOOK_ID = /^(\d{2})(\d{2})\d{2}-[a-z0-9]{6}$/;
  const lookPath = (id) => {
    const m = LOOK_ID.exec(id);
    return m ? `looks/20${m[1]}/${m[2]}/${id}.json` : '';
  };
  let asking = 0;
  // The record as stored (intro, steps, page, session, repo, branch, pr),
  // for a surface that describes a walkthrough without running it: the
  // FAB's reception card (kits/link-referent.js). Throws as stored does.
  async function record(id) {
    const path = lookPath(id);
    if (!path) throw new Error(`“${id}” is not a walkthrough id`);
    return job('Read a walkthrough', async () => {
      const { token } = await registryToken();
      const reg = new window.GH({ token, repo: REGISTRY(), ref: 'main' });
      let text;
      try { text = (await reg.get(path, { cache: 'no-store' })).text; }
      catch (e) {
        throw e?.status === 404 ? new Error(`nothing is stored under ${id} in ${REGISTRY()}, or this token cannot read it`) : e;
      }
      try { return JSON.parse(text); } catch { throw new Error(`${path} is not JSON`); }
    });
  }
  async function stored(id) {
    const rec = await record(id);
    const steps = clean(rec && rec.steps);
    if (!steps) throw new Error(`${lookPath(id)} holds no steps`);
    return { steps, intro: rec.intro || '', source: sourceOf(rec) };
  }

  // The id a fragment asks for. A link that also carries steps of its own is
  // answered by those, as the plainer ask.
  const storedId = (p) => p.has('look') && !['steps', 'walkthrough', 'show', 'tap'].some(k => p.has(k)) ? norm(p.get('look')) : '';

  // Resolve a fragment without starting a run or taking ownership of its
  // address. File viewers own their nested fragment and use the same stored
  // lookup, introduction and source metadata as a normal page arrival.
  async function resolveHash(hash = location.hash) {
    const p = own(hash);
    const id = storedId(p);
    if (id) {
      try {
        const rec = await stored(id);
        return { steps: introduce(rec.steps, p.get('intro') || rec.intro), look: id, source: rec.source,
                 stored: introduce(rec.steps, rec.intro) };
      } catch (e) {
        log(`look=${id} could not be loaded: ${(e && e.message) || e}`);
        return { steps: introduce([{ miss: `This walkthrough could not be loaded: ${(e && e.message) || e}.` }], p.get('intro')) };
      }
    }
    return { steps: fromHash(hash) };
  }

  // WHERE A STORED WALKTHROUGH CAME FROM (the owner, 2026-12-08: "the panel
  // should specify the source session and link back to it"). The record names
  // the session that saved it, when (`made`, which pages/turn.html takes as
  // at= to find the turn), and the work it shows (`repo`, `branch`, `pr`,
  // python/look-link.py save). The dock draws it as one quiet line under the
  // footer; a record without a session draws nothing.
  //
  // THE SESSION IS NAMED TWO WAYS. Its local id (a UUID) gives the record
  // short, its first eight characters, which pages/session.html opens as
  // #id=. Its claude.ai id (`session_01…`, also stored bare or as `cse_01…`)
  // shares its first eight characters with many sessions, so no short is
  // read from it: a record holding only that id is matched to its short
  // through the registry's sessions cache rows (state/session-menu.json, the
  // phone's copy, then state/sessions.json), whose `agent` carries the
  // claude.ai id and whose `id` is the short. A record look-link.py saved
  // since 2026-12-10 carries both (`session`, `agent`). With no short, the
  // line links the session on claude.ai and offers no turn.
  //
  // THE LINE SHOWS THE SESSION AS A MARK, never its id or title (the owner,
  // 2026-12-10: "just icon, the standing session emoji or whatever emoji we
  // found for non-standing sessions"): a standing session shows its own emoji,
  // from the `programs` and `standing` lists the registry's .web-tools.json
  // declares; any other session shows ⛺, as the floor panel and the Inquiries view do
  // (Lists.sessionEmoji, not loaded for one character). The
  // mark's tooltip carries the session's title or else its id, its seat, the
  // topic it was on at `made`, from its topics companion on web-tools-private's
  // background branch (sessions/topics/<yyyy>/<mm>/<day>-<short>.json), and
  // the date saved; a part that cannot be read is left out.
  const SITE = 'https://mehrlander.github.io/web-tools/';
  const CLAUDE = 'https://claude.ai/code/';
  const cloudOf = (s) => {
    const m = /^(?:https:\/\/claude\.ai\/code\/)?(?:session_|cse_)?(01[A-Za-z0-9]{18,})$/.exec(String(s || '').trim());
    return m ? 'session_' + m[1] : '';
  };
  const keyOf = (u) => { const m = /session_([A-Za-z0-9]+)/.exec(String(u || '')); return m ? 'session_' + m[1] : ''; };
  function sourceOf(rec) {
    const said = String((rec && rec.session) || '').trim();
    const agent = cloudOf(rec && rec.agent) || cloudOf(said);
    const short = cloudOf(said) ? '' : said.slice(0, 8);
    const ok = /^[A-Za-z0-9-]{8}$/.test(short);
    if (!ok && !agent) return null;
    const made = /^\d{4}-\d{2}-\d{2}T[\d:]+Z$/.test(rec.made || '') ? rec.made : '';
    const repo = /^[\w.-]+\/[\w.-]+$/.test(rec.repo || '') ? rec.repo : '';
    const pr = repo && Number(rec.pr) > 0 ? Math.floor(Number(rec.pr)) : 0;
    const branch = repo && typeof rec.branch === 'string' ? rec.branch : '';
    return { short: ok ? short : '', agent, made, repo, branch, pr, title: '', topic: '', seat: '', emoji: '' };
  }
  function sourceLinks(src) {
    const id = encodeURIComponent(src.short);
    return {
      session: src.short ? `${SITE}pages/session.html#id=${id}` : CLAUDE + src.agent,
      turn: src.short && src.made ? `${SITE}pages/turn.html#id=${id}&at=${encodeURIComponent(src.made)}` : '',
      work: !src.repo ? '' : src.pr ? `${SITE}pages/branch.html#gh=${src.repo}&pr=${src.pr}`
        : src.branch ? `${SITE}pages/branch.html#gh=${src.repo}@${encodeURIComponent(src.branch)}` : '',
    };
  }
  // The registry reads below are made once per page and shared by every
  // walkthrough the page opens. One that fails is asked for again next time.
  const once = {};
  const readJson = (reg, path) => (once[path] ||= reg.get(path).then(j => JSON.parse(j.text)).catch(e => {
    delete once[path];
    window.__note?.(e, { where: 'kits/look.js', why: path + ' was not read, so the walkthrough may not name its session' });
    return null;
  }));
  // The short for a claude.ai id, or the claude.ai id for a short, from the
  // sessions cache rows: the phone's copy first, which is small and holds
  // every session that worked a branch, then the page's copy of the whole cache
  // (kits/state-files.js), asked for only when the link itself needs the short.
  // That kit fetches the one under it through window.gh, which a page the toss
  // renderer showed does not have, so both are loaded here.
  async function sourcePair(loader, reg, src) {
    const hit = (pairs) => pairs.find(([id, k]) => id && k && (src.agent ? k === src.agent : id === src.short));
    const menu = await readJson(reg, 'state/session-menu.json');
    let m = menu && hit([...(menu.recent || []), ...Object.values(menu.branches || {})].map(e => [e[0], keyOf(e[3])]));
    if (!m && !src.short) {
      try {
        if (!window.KeptFiles) await loader.load('kits/kept-files.js');
        if (!window.StateFiles) await loader.load('kits/state-files.js');
        m = hit(((await window.StateFiles.read(reg, 'state/sessions.json')).doc?.rows || []).map(r => [r.id, keyOf(r.agent)]));
      } catch (e) { window.__note?.(e, { where: 'kits/look.js', why: 'The walkthrough may not name its session' }); }
    }
    if (m) { src.short ||= m[0]; src.agent ||= m[1]; }
  }
  async function sourceSession(src) {
    const { loader, token } = await registryToken();
    const reg = new window.GH({ token, repo: REGISTRY(), ref: 'main' });
    if (!src.short || !src.agent) await sourcePair(loader, reg, src);
    const conf = src.agent ? await readJson(reg, '.web-tools.json') : null;
    const held = (list) => (Array.isArray(list) ? list : []).find(x => x && keyOf(x.session) === src.agent);
    const program = held(conf && conf.programs), p = program || held(conf && conf.standing);
    if (p) {
      const name = p.label || p.name || '';
      src.seat = name && (program ? `Standing session of the ${name} program` : `${name} standing session`);
      src.emoji = typeof p.emoji === 'string' ? p.emoji : '';
      return;
    }
    src.emoji = '⛺';
  }
  async function sourceTopics(src) {
    if (!src || !src.made || !src.short) return;
    const { token } = await registryToken();
    const reg = new window.GH({ token, repo: REGISTRY(), ref: 'background' });
    const at = new Date(src.made);
    // The companion is filed under the session's first day, which may be the
    // month before the walkthrough was saved.
    for (const back of [0, 1]) {
      const d = new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth() - back, 1));
      const dir = `sessions/topics/${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
      let list;
      try { list = await reg.req(`contents/${dir}?ref=background`); } catch { continue; }
      const hit = Array.isArray(list) && list.find(f => f && typeof f.name === 'string' && f.name.endsWith(`-${src.short}.json`));
      if (!hit) continue;
      const rec = JSON.parse((await reg.get(`${dir}/${hit.name}`, { ref: 'background' })).text);
      src.title = typeof rec.title === 'string' ? rec.title : '';
      const before = (Array.isArray(rec.agenda) ? rec.agenda : []).filter(a => a && a.topic && (!a.at || a.at <= src.made));
      src.topic = before.length ? String(before[before.length - 1].topic) : '';
      return;
    }
  }
  // The title of a session the topics companion does not name, from the titles
  // the crawl has seen (kits/repo-sessions-cache.js, SEEN_PATH). Only a hover
  // shows it, so a screen that cannot hover does not read the file.
  async function sourceTitle(src) {
    if (!src || src.title || src.seat || !src.agent) return;
    if (window.matchMedia && !window.matchMedia('(hover: hover)').matches) return;
    const { token } = await registryToken();
    const seen = await readJson(new window.GH({ token, repo: REGISTRY(), ref: 'main' }), 'state/session-titles.json');
    src.title = String(seen?.titles?.[src.agent]?.[0] || '').trim();
  }
  // The session mark's tooltip, one part a line.
  function sourceTip(src) {
    const when = src.made ? new Date(src.made).toLocaleString('en-US',
      { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
    return [src.title.trim() || (src.seat ? '' : 'Session ' + (src.short || src.agent.replace(/^session_/, '').slice(0, 8))),
      src.seat,
      src.topic ? 'Topic: ' + src.topic : '',
      when ? 'Saved ' + when : ''].filter(Boolean).join('\n');
  }
  function sourceLine(src) {
    const L = sourceLinks(src);
    const line = node('div', '', QUIET + 'display:flex;align-items:center;gap:10px;margin-top:6px;min-width:0;overflow:hidden;opacity:.55;');
    line.dataset.lookSource = '';
    const link = (href, glyph, label, text, key) => {
      const a = node('a', '', 'display:inline-flex;align-items:center;gap:3px;color:inherit;text-decoration:none;min-width:0;');
      a.href = href; a.target = '_blank'; a.rel = 'noopener';
      a.dataset[key] = '';
      a.setAttribute('aria-label', label);
      a.title = label;
      a.append(css(icon(glyph), 'font-size:13px;flex:none;'));
      if (text) {
        const t = node('span', '', 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;');
        t.textContent = text;
        a.append(t);
      }
      return a;
    };
    const tip = sourceTip(src);
    const who = link(L.session, src.seat ? 'ph-armchair' : 'ph-terminal-window', tip, '', 'sourceSession');
    if (src.emoji) {
      const e = node('span', '', 'font-size:13px;line-height:1;flex:none;');
      e.textContent = src.emoji;
      who.replaceChildren(e);
    }
    if (window.TitleTip) { who.removeAttribute('title'); who.dataset.titleTip = tip; }
    line.append(who);
    if (src.topic) {
      const t = node('span', '', 'display:inline-flex;align-items:center;gap:3px;min-width:0;');
      t.dataset.sourceTopic = '';
      t.title = 'Its topic: ' + src.topic;
      const words = node('span', '', 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;');
      words.textContent = src.topic;
      t.append(css(icon('ph-hash'), 'font-size:13px;flex:none;'), words);
      line.append(t);
    }
    if (L.turn) line.append(link(L.turn, 'ph-chat-circle-text', 'The turn that saved it', '', 'sourceTurn'));
    if (L.work) line.append(link(L.work, src.pr ? 'ph-git-pull-request' : 'ph-git-branch',
      src.pr ? `The pull request it shows, #${src.pr}` : `The branch it shows, ${src.branch}`, '', 'sourceWork'));
    return line;
  }
  // The mark, the title and the topic arrive after the dock is drawn; the
  // line is swapped in place, so a note being typed keeps its focus.
  function enrichSource(r) {
    const src = r.source;
    const swap = () => {
      if (run !== r) return;
      const was = r.dock.querySelector('[data-look-source]');
      if (was) was.replaceWith(sourceLine(src));
      // A report shown before the session was known links it now.
      const area = r.dock.querySelector('[data-look-report]');
      if (area) area.replaceWith(reportArea(r));
    };
    job('Name the session of a walkthrough', () => sourceSession(src).catch((e) => log(`look=${r.look}: no mark for its session: ${(e && e.message) || e}`))
      .then(() => sourceTopics(src).catch((e) => log(`look=${r.look}: no topics for its session: ${(e && e.message) || e}`)))
      .then(() => sourceTitle(src).catch((e) => log(`look=${r.look}: no title for its session: ${(e && e.message) || e}`))))
      .then(swap);
  }

  async function send(r) {
    if (r.sending || !drafts(r).length) return;
    r.sending = true;
    r.status = 'Sending…';
    redraw(r);
    try {
      const list = drafts(r);
      await job('Send the notes', async () => {
        const { Notes, token } = await notesApi();
        const reg = new window.GH({ token, repo: REGISTRY(), ref: 'main' });
        const author = await Notes.author(reg);
        await Notes.append(reg, list.map(d => Notes.make({ about: d.about, author, text: d.text + '\n\n' + d.where,
          anchor: d.quote ? { exact: d.quote } : null })));
      });
      keepDrafts(r, drafts(r).filter(x => !list.some(d => d.id === x.id)));
      r.status = `Sent ${list.length} note${list.length === 1 ? '' : 's'}.`;
    } catch (e) {
      r.status = 'Not sent: ' + ((e && e.message) || String(e));
    }
    r.sending = false;
    if (run === r) redraw(r);
  }

  // The dock drawn again in place, for a change that is not a new step: a note
  // opened, added, removed or sent.
  function redraw(r) {
    if (run !== r) return;
    const was = r.dock.querySelector('[data-draft]');
    const typing = was && document.activeElement === was ? [was.selectionStart, was.selectionEnd] : null;
    const hand = dockBody(r.dock, r.steps[r.i], r.i, r.steps.length, r.el, !!r.hidden, r.nav, r);
    // A redraw the reader did not ask for leaves the cursor in the note.
    const field = typing && r.dock.querySelector('[data-draft]');
    if (field) { field.focus({ preventScroll: true }); field.setSelectionRange(...typing); }
    if (hand && !reduced()) r.anims.push(hand.firstChild.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(6px)' }],
      { duration: 550, iterations: Infinity, direction: 'alternate', easing: 'ease-in-out' }));
    paintMark(r);
  }

  // The dock's number turns into the way back when its target is out of
  // sight: an arrow toward it, or an eye when it is no longer shown at all, as
  // when the reader switched away from its tab.
  const AWAY = { up: 'ph-arrow-up', down: 'ph-arrow-down', left: 'ph-arrow-left', right: 'ph-arrow-right', hidden: 'ph-eye' };
  function paintMark(r) {
    const m = r.dock.querySelector('[data-mark]');
    if (!m) return;
    m.dataset.away = r.away;
    m.textContent = '';
    m.append(r.away ? css(icon(AWAY[r.away]), 'font-size:14px;') : r.done ? css(icon('ph-check'), 'font-size:13px;') : badgeOf(r.steps[r.i], r.i));
    m.style.display = r.away || r.steps.length > 1 ? FLEX : 'none';
    m.style.boxShadow = r.away ? `0 0 0 3px ${tint(45)}` : '';
    m.setAttribute('aria-label', r.away ? 'Bring the marked place back into view' : `Step ${badgeOf(r.steps[r.i], r.i)}: show every step`);
  }

  function whither(el, clips, floor) {
    if (!shown(el)) return 'hidden';
    const b = rectOf(el);
    let l = 0, t = 0, rt = innerWidth, bt = floor;
    for (const c of clips || []) {
      const k = rectOf(c);
      l = Math.max(l, k.left); t = Math.max(t, k.top); rt = Math.min(rt, k.right); bt = Math.min(bt, k.bottom);
    }
    return b.bottom <= t ? 'up' : b.right <= l ? 'left' : b.left >= rt ? 'right' : 'down';
  }

  // ── moving the dock ─────────────────────────────────────────────────────

  // IT WAS SOMETIMES IN THE WAY (the owner, 2026-11-19), so its body drags
  // it; the header has the contract. A drag starts past a few pixels, so a
  // press that does not move is only a press. Let go, the dock keeps the
  // edge nearer it: left low, it grows upward from its foot as the docked one
  // does; left high, downward. seat() holds it inside the window every frame,
  // whatever a step's height or the window's size.
  // The dock's foot: clear of a phone's home bar, and above the FAB's floor
  // panel while it is open (the owner, 2026-12-08: the panel was covering the
  // card). The FAB writes --look-dock-floor on this document's root, the
  // height of the panel's overlap with this viewport plus a gap; in a toss
  // frame the panel lives in the outer document, where no z-index from in
  // here can reach it, so the dock rises above its top edge instead.
  const DOCK_BOTTOM = 'bottom:max(12px, env(safe-area-inset-bottom), var(--look-dock-floor, 0px));';
  const EDGE = 8;
  const FOOT = 48;          // a dock this near the screen's foot covers it (dockTop)
  const NOT_HANDLE = 'button,a,input,textarea,select,label,[contenteditable],[data-look-report],' +
    '[data-look="steps"],[data-look="spec"],[data-look="tip"]';
  const viewW = () => document.documentElement.clientWidth || innerWidth;
  function seat(r) {
    const m = r.moved, d = r.dock;
    if (!m || r.raised || d.style.display === 'none') return;
    const b = d.getBoundingClientRect();
    const x = Math.max(EDGE, Math.min(m.x, viewW() - b.width - EDGE));
    const y = Math.max(EDGE, Math.min(m.top != null ? m.top : innerHeight - m.bottom - b.height, innerHeight - b.height - EDGE));
    const L = Math.round(x) + 'px', T = Math.round(y) + 'px';
    if (d.style.left !== L || d.style.top !== T) css(d, `left:${L};top:${T};bottom:auto;`);
  }
  function draggable(r) {
    const d = r.dock;
    let at = null;
    const down = (e) => {
      if (at || !e.isPrimary || e.button !== 0 || e.target.closest(NOT_HANDLE)) return;
      const b = d.getBoundingClientRect();
      at = { id: e.pointerId, x: e.clientX, y: e.clientY, left: b.left, top: b.top, on: false };
      try { d.setPointerCapture(e.pointerId); } catch { /* a realm without capture */ }
    };
    const move = (e) => {
      if (!at || e.pointerId !== at.id) return;
      const dx = e.clientX - at.x, dy = e.clientY - at.y;
      if (!at.on) {
        if (Math.hypot(dx, dy) < 4) return;
        at.on = true;
        hideTip(r);
        const list = d.querySelector('[data-look="steps"]');
        if (list) list.remove();
        r.raised = false;
        d.style.cursor = 'grabbing';
      }
      r.moved = { x: at.left + dx, top: at.top + dy };
      seat(r);
    };
    const end = (e) => {
      if (!at || e.pointerId !== at.id) return;
      const was = at.on;
      at = null;
      if (!was) return;
      d.style.cursor = 'grab';
      const b = d.getBoundingClientRect();
      r.moved = b.top + b.height / 2 > innerHeight / 2 ? { x: b.left, bottom: innerHeight - b.bottom } : { x: b.left, top: b.top };
    };
    const on = [['pointerdown', down], ['pointermove', move], ['pointerup', end], ['pointercancel', end], ['lostpointercapture', end]];
    for (const [t, f] of on) d.addEventListener(t, f);
    return () => { for (const [t, f] of on) d.removeEventListener(t, f); };
  }

  // A tooltip opens above the dock, or below it when the reader has moved the
  // dock nearer the top, and is kept inside the window sideways. Answers
  // whether it opened below.
  function perch(r, t) {
    const d = r.dock.getBoundingClientRect(), below = d.top < innerHeight - d.bottom;
    if (below) css(t, 'bottom:auto;top:calc(100% + 10px);');
    const b = t.getBoundingClientRect(), over = b.right - (viewW() - EDGE);
    if (over > 0) t.style.left = `${Math.round((parseFloat(t.style.left) || 0) - over)}px`;
    return below;
  }

  // ── a run ───────────────────────────────────────────────────────────────

  let run = null;

  function clearStep(r) {
    (r.anims || []).forEach(a => { try { a.cancel(); } catch { /* gone */ } });
    r.anims = [];
    clearTimeout(r.timer);
    if (r.unbind) r.unbind();
    r.unbind = null;
    r.el = null;
    r.away = '';
    r.done = false;
    clearTimeout(r.nudgeTimer);
    clearTimeout(r.watch);
    if (r.unwatch) r.unwatch();
    clearTimeout(r.searchTimer);
    r.searching = false;
    if (!r.sending) r.status = '';
    if (r.untouch) r.untouch();
    r.untouch = null;
    if (r.raised) { css(r.dock, 'top:auto;' + DOCK_BOTTOM); r.raised = false; }
    hideTip(r);
    for (const el of [r.halo, r.pointer, r.num, r.dock]) el.style.display = 'none';
  }

  // Where Back, forward and a do step's Skip lead from step i, read now.
  function navOf(r, i, el) {
    const s = r.steps[i], n = r.steps.length;
    const exists = (j) => pointless(r.steps[j]) || !here(r.steps[j].page) || !!find(r.steps[j].at);
    const nav = { back: -1, fwd: i + 1, skip: -1, need: -1, done: !!(s.tap && r.done) };
    for (let j = i - 1; j >= 0; j--) if (exists(j)) { nav.back = j; break; }
    if (el && s.tap && !r.done) {
      nav.fwd = -1;
      nav.skip = n;
      for (let j = i + 1; j < n; j++) if (exists(j)) { nav.skip = j; break; }
    }
    // A missing target sends the reader back to the nearest tap NOT yet done.
    // It named the nearest tap of any kind, so a target missing for another
    // reason said "This step needs step 2 first" after step 2 was done
    // (2026-10-16, a Map row the screenshot's ref did not have).
    if (!el && !pointless(s) && !r.go) for (let j = i - 1; j >= 0; j--) if (r.steps[j].tap && !r.did.has(j)) { nav.need = j; break; }
    return nav;
  }

  // DOING A DO STEP UNLOCKS IT; IT DOES NOT MOVE ON. The tap reaches the page
  // and the walkthrough stays put, so the reader sees what the tap did: the glow and
  // the hand stop, the step's number becomes a check, and the dock's hand
  // becomes the forward arrow. Moving on is the reader's next tap, as on any
  // other step. A bare tap link with no message has no dock to unlock, so it
  // simply ends.
  function complete(r, i) {
    if (run !== r || r.i !== i || r.done) return;
    r.done = true;
    r.did.add(i);
    // A TAP THAT GOES SOMEWHERE MOVES THE WALKTHROUGH ON. An app routes in place a
    // moment after the tap reaches it, so the walkthrough watches for the address
    // to change (place(), each frame) and, if it does within ROUTE_WAIT, goes
    // to the next stop. A tap that changes nothing, such as a toggle, stays
    // on its step so the reader sees what it did. The address keeps this
    // stop, so the browser's Back returns to it.
    r.tapped = { i, from: placeNow(), href: location.href, len: history.length, at: Date.now() };
    hideTip(r);
    r.anims.forEach(a => { try { a.cancel(); } catch { /* gone */ } });
    r.anims = [];
    r.pulse.style.display = 'none';
    r.pointer.style.display = 'none';
    if (r.dock.style.display === 'none') return stop();
    r.nav = navOf(r, i, r.el);
    dockBody(r.dock, r.steps[i], i, r.steps.length, r.el, false, r.nav, r);
    r.num.textContent = '';
    r.num.append(css(icon('ph-check'), 'font-size:13px;'));
    paintMark(r);
    const fwd = r.dock.querySelector('[aria-label="Next"],[aria-label="Done"]');
    if (fwd && !reduced()) fwd.animate([{ transform: 'scale(.8)' }, { transform: 'scale(1)' }], { duration: 220, easing: 'ease-out' });
  }

  // A TRY TO MOVE ON IS ANSWERED IN TWO PLACES. Before the do step is done,
  // the dock's hand stands where the forward arrow will be, and a tap on it,
  // or the right arrow key, gets a short tip there and an answer on the page
  // (nudge()), where the action is. The tip says only what is wanted; the
  // ping from the ring says where. The kit draws the tip itself: a page the
  // toss renderer injects this kit into has no title-tip kit to lend one.
  function attempt(r) {
    if (!r.dock.querySelector('[data-where]')) return;
    tip(r);
    const moved = r.el && shown(r.el) && bring(r.el, false, r.clips);
    clearTimeout(r.nudgeTimer);
    r.nudgeTimer = setTimeout(() => { if (run === r && !r.done) nudge(r); }, moved ? 450 : 0);
  }

  // The target's answer: one sonar ping. A thin copy of the ring peels off
  // its edge and spreads about 18px outward as it fades, once per try; the
  // resting glow keeps breathing underneath. Picked on 2026-10-06 from six
  // options on a demo page (a flood of colour, a soft ripple, a colour
  // shift, a spotlight, a hop, and this), the last two proposed by an
  // independent agent. It is an outline, which paints outside the ring
  // without widening the page, and it is a single burst rather than the
  // endless one that read as stacked borders. A ping still running when the
  // reader tries again is left to finish rather than restarted.
  function nudge(r) {
    if (reduced() || (r.ping && r.ping.playState === 'running')) return;
    try {
      r.ping = r.halo.animate([
        { outlineStyle: 'solid', outlineWidth: '3px', outlineColor: tint(100), outlineOffset: '0px' },
        { outlineStyle: 'solid', outlineWidth: '3px', outlineColor: tint(70), outlineOffset: '13px', offset: 0.45 },
        { outlineStyle: 'solid', outlineWidth: '3px', outlineColor: tint(0), outlineOffset: '22px' },
      ], { duration: 750, easing: 'cubic-bezier(.25,.6,.4,1)' });
    } catch { /* a realm without Web Animations */ }
  }

  // Calls fn once el has stopped moving, so a ping goes off where the eye
  // lands rather than partway through a smooth scroll; a long one on a phone
  // outlasted the fixed delay this replaced, and iOS has no scrollend.
  function settled(r, el, fn) {
    clearTimeout(r.nudgeTimer);
    let last = null, still = 0;
    const t0 = Date.now();
    const tick = () => {
      if (run !== r || !el.isConnected) return;
      const y = rectOf(el).top;
      still = last !== null && Math.abs(y - last) < 1 ? still + 1 : 0;
      last = y;
      if (still >= 2 || Date.now() - t0 > 1500) fn();
      else r.nudgeTimer = setTimeout(tick, 60);
    };
    r.nudgeTimer = setTimeout(tick, 120);
  }

  function tip(r) {
    const hand = r.dock.querySelector('[data-where]');
    if (!hand) return;
    hideTip(r);
    const t = node('div', 'tip', 'position:absolute;bottom:calc(100% + 10px);box-sizing:border-box;' +
      'width:max-content;max-width:min(15rem, calc(100vw - 40px));padding:8px 11px;border-radius:8px;' +
      'background:var(--color-neutral,#1f2937);color:var(--color-neutral-content,#fff);' +
      'font:500 14px/1.35 ui-sans-serif,system-ui,-apple-system,sans-serif;box-shadow:0 6px 20px rgba(0,0,0,.25);');
    t.setAttribute('role', 'status');
    t.textContent = 'Complete the action first.';
    const point = node('div', '', 'position:absolute;bottom:-5px;width:10px;height:10px;transform:rotate(45deg);' +
      'background:var(--color-neutral,#1f2937);');
    t.append(point);
    r.dock.append(t);
    const right = r.dock.clientWidth - hand.offsetLeft - hand.offsetWidth;
    t.style.right = Math.max(0, right - 4) + 'px';
    point.style.right = Math.max(8, hand.offsetWidth / 2 - 5 + (right - Math.max(0, right - 4))) + 'px';
    if (perch(r, t)) css(point, 'bottom:auto;top:-5px;');
    if (!reduced()) t.animate([{ opacity: 0, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }], { duration: 160, easing: 'ease-out' });
    r.tipTimer = setTimeout(() => hideTip(r), 2500);
  }
  function hideTip(r) {
    clearTimeout(r.tipTimer);
    // The JSON tooltip shares the spot above the dock, so it goes too.
    r.dock && r.dock.querySelectorAll('[data-look="tip"],[data-look="spec"]').forEach(t => t.remove());
  }

  // `keep` is for a walkthrough being replaced rather than ended, so the step a
  // reader reached is forgotten only when the reader ends the walkthrough.
  function stop(o = {}) {
    // One still being read is not started when its record arrives.
    ++asking;
    wanted = '';
    const r = run;
    if (!r) return;
    run = null;
    try { document.documentElement.removeAttribute('data-look-open'); } catch { /* never set */ }
    tellFab(r.fabHost);
    if (r.link && !o.keep) markStop(null);
    clearStep(r);
    cancelAnimationFrame(r.raf);
    r.off();
    r.layer.remove();
    for (const [pane, w] of r.roomed || []) pane.style.paddingBottom = w.inline;
    // For whoever started a look from code and shows that it is running (the
    // FAB's Inspect list marks the component it is pointing at).
    dispatchEvent(new CustomEvent('look:stop'));
  }

  // ONE DOCK PER WALKTHROUGH. A kit can run in several windows of one page:
  // the Web Tools app, the toss-render shell it frames, and the framed page
  // itself, each reading look keys from its own address. On the owner's
  // iPhone a budget-drs walkthrough opened at the app's address drew three
  // docks, one per window, each "1 of 4" (2026-12-10). Now that a kit searches
  // the frames below it (docs), the outermost kit that runs a walkthrough runs
  // it alone: a kit in a frame does not start while a same-origin ancestor's
  // kit is running or fetching one (or shows a dock, for a kit older than
  // active()), and a kit that starts stops any kit running one in a frame
  // below it. A page opened on its own has no ancestor and runs as before.
  function ancestorRunning() {
    try {
      for (let w = window; w.parent && w.parent !== w;) {
        w = w.parent;
        const L = w.Look;
        if (L && (typeof L.active === 'function' ? L.active() : !!w.document.querySelector('[data-look="dock"]'))) return true;
      }
    } catch { /* a parent on another origin: as far as this page can see */ }
    return false;
  }
  function quietFrames() {
    const visit = (w, depth) => {
      if (depth > FRAME_DEPTH + 1) return;
      for (let k = 0; k < w.frames.length; k++) {
        let f;
        try {
          f = w.frames[k];
          if (f.Look && f.Look !== window.Look && (typeof f.Look.active === 'function' ? f.Look.active() : !!f.document.querySelector('[data-look="dock"]'))) {
            f.Look.stop({ keep: true });
          }
        } catch { continue; }
        visit(f, depth + 1);
      }
    };
    try { visit(window, 1); } catch { /* no frames to reach */ }
  }

  function start(steps, o = {}) {
    if (ancestorRunning()) {
      log('a kit in a window above this one is running a walkthrough; this one stands down');
      return false;
    }
    stop({ keep: true });
    quietFrames();
    // A miss from fromHash is shown as itself, after the intro it may follow;
    // anything else is cleaned here, since a page may hand over steps of its own.
    const miss = Array.isArray(steps) ? steps.findIndex(s => s && s.miss) : -1;
    const list = miss >= 0 ? steps.slice(0, miss + 1) : clean(steps);
    if (!list) return false;
    icons();
    // One layer on the root, appended to <html> so a positioned <body> cannot
    // move its origin. It must clip nothing: an iPhone draws nothing inside a
    // clipped box of no height. place() clamps every mark to the page's width,
    // and the pulse is a box-shadow, which paints without widening the page.
    const layer = node('div', 'layer', 'position:absolute;left:0;top:0;width:100%;height:0;' +
      'pointer-events:none;z-index:2147483000;');
    const halo = node('div', 'halo', 'position:absolute;display:none;box-sizing:border-box;');
    // One ring and a glow that breathes around it. Only the glow's opacity
    // animates: a second line growing outwards read as two and three borders.
    const pulse = node('div', 'pulse', 'position:absolute;inset:-2px;border-radius:inherit;opacity:.6;' +
      `box-shadow:0 0 0 4px ${tint(35)},0 0 14px 6px ${tint(30)};`);
    const num = node('div', 'num', BADGE + 'position:absolute;display:none;box-shadow:0 1px 3px rgba(0,0,0,.35);');
    // Inset by the safe area, clear of a phone's home bar, and at the bottom
    // left, short of the corner where a toss shell's FAB launcher sits: that
    // launcher is outside this document, so the dock keeps clear of it.
    // Above the hand and the step's number, which come after it in the layer,
    // so the JSON tooltip it carries is not drawn under the hand's label.
    // The reader may drag it elsewhere (draggable): a grab cursor, no text
    // selection on its body, and no page scroll from a finger on it.
    const dock = node('div', 'dock', 'position:fixed;z-index:1;display:none;pointer-events:auto;box-sizing:border-box;' +
      'left:max(12px, env(safe-area-inset-left));' + DOCK_BOTTOM +
      'width:min(28rem, calc(100vw - 100px));padding:10px 10px 12px 14px;border-radius:14px;' +
      // The FAB's edge while the FAB stands in this dock (--look-dock-edge
      // and its width, set on the root by lib/alpineComponents/fab.js), so
      // the dock reads as the FAB grown; the kit's own yellow otherwise.
      `color:var(--color-base-content,#1f2937);border:var(--look-dock-edge-w,2px) solid var(--look-dock-edge,${WARN});` +
      'box-shadow:0 10px 30px rgba(0,0,0,.18);font:16px/1.5 ui-sans-serif,system-ui,-apple-system,sans-serif;text-align:left;' +
      'cursor:grab;touch-action:none;user-select:none;-webkit-user-select:none;');
    dock.setAttribute('role', 'region');
    dock.setAttribute('aria-live', 'polite');
    dock.setAttribute('aria-label', 'Look marker');
    halo.append(pulse);
    layer.append(halo, num, dock);
    document.documentElement.append(layer);
    // A FAB whose floor panel is open lifts this dock above the panel
    // (--look-dock-floor, DOCK_BOTTOM); it listens for this in its own window,
    // which may be any window up the frame chain.
    try {
      for (let w = window; ; w = w.parent) {
        w.dispatchEvent(new w.CustomEvent('look:start'));
        if (w.parent === w) break;
      }
    } catch { /* a parent on another origin */ }
    const r = run = { steps: list, i: 0, layer, halo, pulse, num, dock, pointer: pointer(layer), anims: [], away: '',
                      wait: o.wait >= 0 ? o.wait : FIND_WAIT, search: o.search >= 0 ? o.search : SEARCH_FOR, link: !!o.link, leave: '', did: new Set(),
                      via: [], places: [], key: draftKey(list), typing: '', status: '', compact: !!o.folded, open: false,
                      look: o.look || '', lookSpec: o.look ? JSON.stringify(spec(o.stored || list)) : '',
                      source: o.source || null };
    // A walkthrough resumed after the reader left the page counts the taps before
    // the resumed step as done, since leaving was the tap.
    const from = o.from > 0 && o.from < list.length ? o.from : 0;
    for (let j = 0; j < from; j++) if (list[j].tap) r.did.add(j);
    if (r.source) enrichSource(r);
    // Escape closes; the arrow keys do what the dock's arrows do, so the right
    // arrow does nothing on a do step, and neither key acts where the reader
    // is typing.
    const keys = (e) => {
      if (e.key === 'Escape') {
        if (e.defaultPrevented) return;   // something on the page closed with it
        const open = r.dock.querySelector('[data-look="steps"],[data-look="spec"]');
        return open ? open.remove() : stop();
      }
      if (r.steps.length < 2 || !r.nav || !/^Arrow(Left|Right)$/.test(e.key) || e.altKey || e.ctrlKey || e.metaKey) return;
      const t = e.target;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || ''))) return;
      const to = e.key === 'ArrowRight' ? r.nav.fwd : r.nav.back;
      if (e.key === 'ArrowRight' && to < 0) attempt(r);
      else if (to >= 0 && to < r.steps.length) move(r, to);
    };
    const press = (e) => {
      const go = e.target.closest('[data-go]');
      const jump = e.target.closest('[data-jump]');
      const drop = e.target.closest('[data-drop]');
      if (go) move(r, r.i + Number(go.dataset.go));
      else if (e.target.closest('[data-fold]')) {
        e.target.closest('[data-look="steps"]').remove();
        r.compact = !r.compact;
        r.open = false;
        fit(r);
      } else if (jump) {
        const j = Number(jump.dataset.jump);
        jump.closest('[data-look="steps"]').remove();
        if (j !== r.i) move(r, j);
      } else if (e.target.closest('[data-where]')) {
        attempt(r);
      } else if (e.target.closest('[data-mark]')) {
        if (!r.away && r.steps.length > 1) stepList(r);
        else if (r.el && shown(r.el)) {
          // Brought back, it pings once it arrives, so the eye lands with it.
          bring(r.el, true, r.clips);
          settled(r, r.el, () => nudge(r));
        } else step(r.i);                                  // re-open what hid it
      } else if (e.target.closest('[data-list]')) stepList(r);
      else if (e.target.closest('[data-add]')) addDraft(r);
      else if (drop) dropDraft(r, drop.dataset.drop);
      else if (e.target.closest('[data-send]')) send(r);
      else if (e.target.closest('[data-again]')) {
        log(`step ${r.i + 1}: asked to look again`);
        step(r.i);
      } else if (e.target.closest('[data-console]')) {
        // The console is the foot of the FAB's drawer and the dock sits over
        // the foot of the page, so on a phone the one would cover the other.
        // The dock goes to the top until the step is next drawn.
        openConsole();
        css(r.dock, 'bottom:auto;top:max(12px, env(safe-area-inset-top));');
        r.raised = true;
      }
      else if (e.target.closest('[data-stop]')) stop();
      else if (e.target.closest('[data-json]')) specTip(r);
      else if (e.target.closest('[data-copy]')) copySpec(r, e.target.closest('[data-copy]'));
    };
    // The page going back (the browser's Back, or the dock undoing a tap's
    // move) to where an earlier stop was shown takes the walkthrough back to it.
    const pop = () => {
      const now = placeNow();
      if (r.places[r.i] === now) return;
      for (let k = r.i - 1; k >= 0; k--) if (r.places[k] === now) return step(k);
    };
    // A folded dock opens when its field takes focus, and folds when the field
    // is left empty. A press inside the dock blurs the field before its click
    // lands, so folding waits for the press to finish: folding at the blur
    // would move the number out from under the reader's finger.
    let held = false;
    const opening = (e) => {
      if (!r.compact || r.open || !e.target.matches('[data-draft]')) return;
      r.open = true;
      fit(r);
    };
    const leaving = () => setTimeout(() => { if (!held) refold(r); }, 0);
    const holding = () => { held = true; };
    const letGo = () => { if (held) setTimeout(() => { held = false; refold(r); }, 250); };
    addEventListener('popstate', pop);
    addEventListener('keydown', keys);
    dock.addEventListener('click', press);
    dock.addEventListener('focusin', opening);
    dock.addEventListener('focusout', leaving);
    dock.addEventListener('pointerdown', holding);
    addEventListener('pointerup', letGo, true);
    addEventListener('pointercancel', letGo, true);
    // Any sign of the reader taking the page over ends the settling above.
    const touch = () => { r.touched = true; };
    for (const t of INPUT) addEventListener(t, touch, { capture: true, passive: true });
    const undrag = draggable(r);
    r.off = () => {
      undrag();
      removeEventListener('keydown', keys);
      removeEventListener('popstate', pop);
      dock.removeEventListener('click', press);
      dock.removeEventListener('focusin', opening);
      dock.removeEventListener('focusout', leaving);
      dock.removeEventListener('pointerdown', holding);
      removeEventListener('pointerup', letGo, true);
      removeEventListener('pointercancel', letGo, true);
      for (const t of INPUT) removeEventListener(t, touch, { capture: true });
      clearTimeout(r.rebring);
    };
    place();
    step(from);
    return true;
  }

  // A page the toss renderer showed has this kit and no window.copy.
  const copied = async (text) => {
    if (window.copy) return window.copy.text(text);
    try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
  };

  // Copy the walkthrough's JSON or the failure report, whichever box holds
  // the button. Where the clipboard is refused, the text is selected
  // instead, so the reader's own Copy still works; the report's whole text
  // takes the place of its details for that.
  async function copySpec(r, btn) {
    const area = btn.closest('[data-look-report]');
    let pre = area ? null : btn.closest('[data-look="spec"]')?.querySelector('pre');
    if (!area && !pre) return;
    const text = area ? reportOf(r) : pre.textContent;
    if (await copied(text)) {
      btn.replaceChildren(icon('ph-check'));
      setTimeout(() => { if (btn.isConnected) btn.replaceChildren(icon('ph-copy')); }, 1500);
    } else {
      if (area) {
        pre = node('pre', '', 'flex:1;min-width:0;margin:0;font:12px/1.45 ui-monospace,SFMono-Regular,Menlo,monospace;' +
          'white-space:pre-wrap;overflow-wrap:anywhere;user-select:text;-webkit-user-select:text;');
        pre.textContent = text;
        area.querySelector('dl,pre')?.replaceWith(pre);
      }
      const range = document.createRange();
      range.selectNodeContents(pre);
      const sel = getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    }
  }

  // A MISS IS NOT THE END OF LOOKING. seek() gives up when the page has been
  // quiet for a moment, and a page can be quiet while it is still starting:
  // the app shell awaited its first reads over LTE, declaring nothing, and a
  // walkthrough's first card said "Not on this page" over a control that drew
  // seconds later (the owner's phone, 2026-11-12; reloaded, it landed). So
  // after the dock has said so the anchor is still looked for, quietly, and
  // when it shows the step is taken again, which lands on it and takes the
  // message away. The step's token ends the watch as it ends any wait: a
  // reader who has moved on is not pulled back.
  //
  // A CHANGE TO THE PAGE IS A CUE TO LOOK AGAIN AT ONCE, rather than at the
  // next check: the searched documents are observed (MutationObserver), a
  // frame finishing its load and the address moving are heard, and each
  // burst of them is followed, WATCH_SETTLE later, by a look. The checks
  // every WATCH_EVERY stay, for a change no observer reports (a stylesheet
  // arriving). A frame that appears during the watch is observed from the
  // next look. Changes inside the walkthrough's own layer are not cues.
  function watch(r, token, i) {
    const s = r.steps[i], t0 = Date.now();
    let n = 0, soon = 0;
    const seen = new Set(), observers = [];
    const cue = () => { if (!soon) soon = setTimeout(() => { soon = 0; check(); }, WATCH_SETTLE); };
    const outside = (list) => list.some(m => {
      const el = m.target && (m.target.nodeType === 1 ? m.target : m.target.parentElement);
      return !el || !ours(el);
    });
    const observe = () => {
      for (const d of docs()) {
        if (seen.has(d)) continue;
        seen.add(d);
        d.addEventListener('load', cue, true);
        const MO = (d.defaultView && d.defaultView.MutationObserver) || window.MutationObserver;
        if (!MO) continue;
        const o = new MO((list) => { if (outside(list)) cue(); });
        o.observe(d, { subtree: true, childList: true, characterData: true, attributes: true,
                       attributeFilter: ['class', 'hidden', 'style', 'open', 'aria-busy', 'aria-hidden', 'x-cloak', 'data-at'] });
        observers.push(o);
      }
    };
    const end = () => {
      clearTimeout(r.watch);
      clearTimeout(soon);
      for (const o of observers) o.disconnect();
      for (const d of seen) { try { d.removeEventListener('load', cue, true); } catch { /* a document gone */ } }
      removeEventListener('popstate', cue);
      removeEventListener('hashchange', cue);
      if (r.unwatch === end) r.unwatch = r.cue = null;
    };
    const check = () => {
      if (run !== r || r.token !== token) return end();
      n++;
      if (inSight(find(s.at))) {
        log(`step ${i + 1}: found ${secs(t0)} s after the miss, on check ${n}; the page drew it late`);
        end();
        step(i);
        return;
      }
      if (Date.now() - t0 >= WATCH_FOR) {
        log(`step ${i + 1}: still not found ${secs(t0)} s after the miss; stopped looking`);
        end();
        if (r.searching) { r.searching = false; redraw(r); }
        return;
      }
      observe();
    };
    const tick = () => {
      check();
      if (r.unwatch === end) r.watch = setTimeout(tick, WATCH_EVERY);
    };
    if (r.unwatch) r.unwatch();
    r.unwatch = end;
    r.cue = cue;
    observe();
    addEventListener('popstate', cue);
    addEventListener('hashchange', cue);
    r.watch = setTimeout(tick, WATCH_EVERY);
  }

  async function step(i) {
    const r = run;
    if (!r) return;
    if (i >= r.steps.length) return stop();
    i = Math.max(0, i);
    const token = r.token = {};
    r.i = i;
    r.open = false;
    r.onNext = !!document.activeElement?.closest?.('[data-look="dock"] [data-go]');
    clearStep(r);
    const s = r.steps[i];
    // A STOP ON ANOTHER PAGE. Right after a tap, give the page a moment, since
    // the tap may have set an app routing there in place; still elsewhere, the
    // dock offers Go, a link carrying the walkthrough there. After a look step there
    // is nothing in motion to wait for.
    const routing = i > 0 && r.steps[i - 1].tap;
    if (s.page && !s.miss && routing && !here(s.page)) await until(() => here(s.page), Math.min(r.wait, 1500), 100);
    if (run !== r || r.token !== token) return;
    r.go = s.page && !s.miss && !here(s.page) ? walkthroughUrl(s.page, r.steps, i) : '';
    const sought = Date.now();
    const el = pointless(s) || r.go ? null : await reveal(s.at, r.wait);
    if (run !== r || r.token !== token) return;          // superseded while waiting
    r.el = el;
    r.clips = el ? clipsOf(el) : [];
    r.leave = el && s.tap ? leaves(el) : '';
    r.carries = !!(el && s.tap && carryTo(el, r, i));
    // A stop on another page is not written here, so browser Back returns to
    // the last stop the reader saw on this page.
    if (r.link && !r.go) markStop(i);
    if (!r.go) r.places[i] = placeNow();
    // A WALKTHROUGH IS ONE PAGE, but not one moment of it. A target an earlier tap
    // makes, such as a Save button that exists only while a row is being
    // edited, is missing once that tap is skipped, or undone by going on and
    // coming back, not because the page lacks it. Measured 2026-10-04 on an
    // iPhone: back from step 5 to the demo's step 4 said "Not on this page:
    // save-licenses" over the Summary tab. So Back and a do step's Skip pass
    // over steps whose targets do not exist now, read when the step is drawn,
    // and Next from a look step goes one on, since a target there may still be
    // rendering. Should that one turn out missing with a tap before it, the
    // dock names the nearest such step and offers to go there; missing with
    // none is a wrong name, and found but never shown is a third answer.
    const n = r.steps.length, nav = r.nav = navOf(r, i, el);
    r.hidden = !el && !pointless(s) && !!find(s.at);
    // The account of a miss, and of a find that was slow enough to have been
    // one: see the log, above. A miss is then watched for.
    r.sought = sought;
    if (!el && !pointless(s) && !r.go) {
      r.missed = Date.now();
      // Still searching for r.search, then a failure (dockBody).
      r.searching = r.search > 0;
      if (r.searching) r.searchTimer = setTimeout(() => {
        if (run !== r || r.token !== token) return;
        r.searching = false;
        log(`step ${i + 1}: still not found after ${secs(r.missed)} s more; shown as failed`);
        redraw(r);
      }, r.search);
      log(`step ${i + 1} of ${n}: ${r.hidden ? 'found but not shown' : 'not found'} after ${secs(sought)} s, ${s.at}`
        + `; the page ${busy() ? 'still says it is busy' : 'did not say it was busy'}; looking for ${WATCH_FOR / 1000} s more`);
      watch(r, token, i);
    } else if (el && Date.now() - sought >= 1000) {
      log(`step ${i + 1} of ${n}: found after ${secs(sought)} s, ${s.at}`);
    }
    const hand = dockBody(r.dock, s, i, n, el, r.hidden, nav, r);
    if (r.onNext) r.dock.querySelector('[data-go="1"]')?.focus({ preventScroll: true });
    dispatchEvent(new CustomEvent('look:step', { detail: { i, n } }));
    const lone = r.steps.length === 1 && !s.say && !s.miss;
    r.dock.style.display = lone && el ? 'none' : '';
    seat(r);
    if (!r.entered && r.dock.style.display !== 'none' && !reduced()) {
      r.entered = true;
      r.dock.animate([{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }],
        { duration: 260, easing: 'cubic-bezier(.2,.8,.3,1)' });
    }
    if (!el) return;
    bring(el, i === 0, r.clips);
    r.settle = Date.now();
    r.cover = ''; r.coverAt = 0;
    r.touched = false;
    const still = reduced();
    const round = winOf(el).getComputedStyle(el).borderRadius;
    // A framed target's document hears the reader's hands, as this one does
    // (touch, in start), so a scroll there ends the settling too.
    if (winOf(el) !== window) {
      const fw = winOf(el), touch = () => { r.touched = true; };
      for (const t of INPUT) fw.addEventListener(t, touch, { capture: true, passive: true });
      r.untouch = () => { for (const t of INPUT) fw.removeEventListener(t, touch, { capture: true }); };
    }
    css(r.halo, `display:block;border-radius:${parseFloat(round) ? round : '6px'};`);
    r.num.textContent = badgeOf(s, i);
    r.num.style.display = r.steps.length > 1 ? FLEX : 'none';
    if (s.tap) {
      // A control to tap is marked by its ring, not by a tint, which would
      // wash out a filled button's label.
      css(r.halo, `background-color:transparent;border:2px solid ${WARN};opacity:1;`);
      r.pulse.style.display = '';
      r.pointer.label.textContent = actOf(s, r.leave, r.carries);
      r.pointer.style.display = 'flex';
      if (!still) {
        r.anims.push(
          r.pulse.animate([{ opacity: 0.15 }, { opacity: 1 }],
            { duration: 1100, iterations: Infinity, direction: 'alternate', easing: 'ease-in-out' }),
          ...[r.pointer.hand, hand && hand.firstChild].filter(Boolean).map(h =>
            h.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(6px)' }],
              { duration: 550, iterations: Infinity, direction: 'alternate', easing: 'ease-in-out' })));
      }
      // The tap goes through to the page; the walkthrough follows it. Matched on the
      // anchor as well as the element, since a framework may re-render it.
      // An ancestor that captured the pointer receives the click in the control's
      // place, as the FAB's wrapper does for its button, so a click there counts
      // when it falls inside the control.
      const hit = (t, e) => {
        if (!t || !t.isConnected) return false;
        if (t.contains(e.target)) return true;
        if (!e.detail || !e.target.contains?.(t)) return false;
        const b = t.getBoundingClientRect();
        return e.clientX >= b.left && e.clientX <= b.right && e.clientY >= b.top && e.clientY <= b.bottom;
      };
      const onTap = (e) => {
        if (hit(el, e) || hit(find(s.at), e)) {
          if (r.unbind) r.unbind();
          r.unbind = null;
          carry(e.target, r, i);
          complete(r, i);
        }
      };
      // In the target's own document, which for a framed target is not this one.
      const doc = el.ownerDocument;
      doc.addEventListener('click', onTap, true);
      // A control that cancels its touches gets no click: the launcher does, to
      // hold a drag. Its tap is read from the touch, short and still.
      let press = null;
      const onTouch = (e) => {
        const t = e.changedTouches?.[0];
        press = t && e.touches.length < 2 ? { e, at: e.timeStamp, detail: 1, target: e.target, clientX: t.clientX, clientY: t.clientY } : null;
      };
      const onLift = (e) => {
        const t = e.changedTouches?.[0], p = press;
        press = null;
        if (p && t && p.e.defaultPrevented && e.timeStamp - p.at < 700
          && Math.hypot(t.clientX - p.clientX, t.clientY - p.clientY) < 10) onTap(p);
      };
      doc.addEventListener('touchstart', onTouch, { capture: true, passive: true });
      doc.addEventListener('touchend', onLift, { capture: true, passive: true });
      r.unbind = () => {
        doc.removeEventListener('click', onTap, true);
        doc.removeEventListener('touchstart', onTouch, true);
        doc.removeEventListener('touchend', onLift, true);
      };
    } else {
      // A tint laid over the element, unblended: the layer is a stacking context,
      // so a blend would have no page beneath it.
      // It stays while the dock is up, since the reader may scroll away and
      // back; a lone landing with nothing to say has no dock, so it fades and
      // goes, the way every other landing does. A brighter first moment
      // catches the eye where the scroll left it.
      //
      // A LOOK LINK IS A POINTER, NOT A LANDING. Land's tint alone is right for
      // the app's own landings, which happen all day; a link someone sent is a
      // request to look here, and the tint alone was easy to miss beside a
      // dock the reader had not yet found (owner, 2026-10-16). So the target
      // also wears the ring a do step wears, and sends out one sonar ping once
      // the scroll has brought it in, the answer an early try already gets.
      css(r.halo, `background-color:${tint(TINT)};border:3px solid ${WARN};opacity:1;`);
      r.pulse.style.display = 'none';
      if (!still) {
        r.anims.push(r.halo.animate([{ backgroundColor: tint(2 * TINT) }, { backgroundColor: tint(TINT) }],
          { duration: 900, easing: 'ease-out' }));
        settled(r, el, () => { if (r.i === i) nudge(r); });
      }
      if (lone) {
        const dwell = (window.Land && window.Land.DWELL) || 4000;
        r.anims.push(r.halo.animate([{ opacity: 1 }, { opacity: 0 }],
          { duration: 1000, delay: dwell, fill: 'forwards', easing: 'ease-out' }));
        r.timer = setTimeout(() => { if (run === r) stop(); }, dwell + 1100);
      }
    }
  }

  // The browser's own scroll, since it moves every pane between the target and
  // the page. Centred, which keeps an ordinary target clear of a sticky header;
  // a target taller than most of the screen goes to the top instead, where a
  // sticky header can cover its first line. A step after the first moves only
  // when its target is out of view, under the dock included, so a tap does not
  // make the page jump under the finger.
  function bring(el, arriving, clips) {
    const b = rectOf(el), v = seen_(el, clips);
    if (!arriving && v && v.top <= b.top && v.bottom >= b.bottom && b.bottom <= dockTop()) return false;
    room(el, clips);
    const tall = b.height > winOf(el).innerHeight * 0.6;
    try { el.scrollIntoView({ block: tall ? 'start' : 'center', inline: 'nearest', behavior: reduced() ? 'instant' : 'smooth' }); }
    catch { /* a realm that cannot scroll */ }
    return true;
  }

  // Where the dock begins on the screen, or the screen's foot with no dock up
  // or with the dock moved up off the foot, where it covers no band of it.
  function dockTop() {
    const d = run && run.dock.style.display !== 'none' ? run.dock.getBoundingClientRect() : null;
    return d && d.height && innerHeight - d.bottom <= FOOT ? d.top : innerHeight;
  }

  // ROOM BELOW THE DOCK. The dock covers the foot of the screen, and a target
  // near the end of its pane could not be scrolled clear of it, since the pane
  // was already at its end: the step opened with the target under the dock
  // and a down arrow for its number (the Map's Overview > Icons, its last
  // family, 2026-10-23). So before the scroll, the innermost pane the target
  // scrolls in, or the page where nothing inside it scrolls, gets padding at
  // its end, enough to centre the target, and only when the target could not
  // otherwise clear the dock. stop() takes the padding back.
  // A framed target is padded in its own document, against the dock's top
  // read in that frame's viewport.
  function room(el, clips) {
    const r = run, win = winOf(el), doc = el.ownerDocument, floor = dockTop() - offsetOf(win).y;
    if (!r || floor >= win.innerHeight) return;
    const cs = (clips || []).filter(c => c.ownerDocument === doc).map(c => [c, win.getComputedStyle(c).overflowY]);
    const inner = cs.find(([c, y]) => /auto|scroll/.test(y) && c.scrollHeight > c.clientHeight);
    // A pane that clips without scrolling holds the target still; padding the
    // page around it would scroll the whole shell instead.
    if (!inner && cs.some(([, y]) => /hidden|clip/.test(y))) return;
    const pane = inner ? inner[0] : doc.scrollingElement || doc.documentElement;
    const page = !inner, b = el.getBoundingClientRect();
    const top = page ? 0 : pane.getBoundingClientRect().top, view = page ? win.innerHeight : pane.clientHeight;
    const left = pane.scrollHeight - pane.clientHeight - pane.scrollTop;
    if (b.bottom - left <= floor - GAP) return;
    const need = Math.ceil(Math.max(b.top + b.height / 2 - (top + view / 2), b.bottom - floor + GAP) - left);
    if (need <= 0) return;
    r.roomed = r.roomed || new Map();
    if (!r.roomed.has(pane)) r.roomed.set(pane, { inline: pane.style.paddingBottom, base: parseFloat(win.getComputedStyle(pane).paddingBottom) || 0, added: 0 });
    const w = r.roomed.get(pane);
    w.added += need;
    pane.style.paddingBottom = `${w.base + w.added}px`;
  }

  // The panes that clip an element: every ancestor whose overflow is not
  // visible. Read once per step, since reading computed styles every frame is
  // what the per-frame placement cannot afford.
  // A framed element's list goes on past its document: the frame, which
  // clips what it shows to its box, then the panes around the frame.
  function clipsOf(el) {
    const out = [];
    for (let e = el; e;) {
      const doc = e.ownerDocument, w = doc.defaultView;
      for (let p = e.parentElement; p && p !== doc.documentElement; p = p.parentElement) {
        const cs = w.getComputedStyle(p);
        if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') out.push(p);
      }
      let f = null;
      try { f = w !== window && w.frameElement; } catch { /* a parent on another origin */ }
      if (!f) break;
      out.push(f);
      e = f;
    }
    return out;
  }

  // The part of an element the reader can actually see: its box cut by every
  // clipping pane and by the viewport, or null when nothing of it shows.
  function seen_(el, clips) {
    const b = rectOf(el);
    let l = b.left, t = b.top, r = b.right, bt = b.bottom;
    for (const c of [...(clips || []), null]) {
      const k = c ? rectOf(c) : { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
      l = Math.max(l, k.left); t = Math.max(t, k.top); r = Math.min(r, k.right); bt = Math.min(bt, k.bottom);
    }
    return r > l && bt > t ? { left: l, top: t, right: r, bottom: bt, width: r - l, height: bt - t } : null;
  }

  // A TARGET SOMETHING IS DRAWN OVER (the owner, 2026-12-22, on a step that
  // rings the FAB's own button while the FAB stands in this dock: "you might
  // think we would see that not working and it would give the error
  // message"). The mark sits in the layer under the dock, so a target drawn
  // over the dock, as the docked FAB is, had its ring, number and label drawn
  // beneath the dock, and the kit, which reports only a target it cannot find,
  // said nothing. The hit test at the target's visible centre says which case
  // holds:
  //   'over'   the target is drawn over the dock: its mark is lifted above
  //            the dock, the label dropped, and it counts as in view;
  //   'dock'   the dock covers the target: the dock says so and that it can
  //            be dragged aside;
  //   a name   something else covers it: the dock names what.
  // Read at most every COVER_EVERY ms, since a hit test can force layout.
  // Only a target in this document: a framed one would need its own frame's
  // coordinates, and nothing reported one covered yet.
  function coverOf(r, b) {
    if (r.el.ownerDocument !== document || typeof document.elementFromPoint !== 'function') return '';
    // A target the pointer passes through is hit-tested as whatever lies behind it.
    if (getComputedStyle(r.el).pointerEvents === 'none') return '';
    const x = (b.left + b.right) / 2, y = (b.top + b.bottom) / 2;
    const top = document.elementFromPoint(x, y);
    if (!top || r.layer.contains(top) && !r.dock.contains(top)) return '';
    const dock = r.dock.style.display !== 'none' ? r.dock.getBoundingClientRect() : null;
    const onDock = !!dock && x >= dock.left && x <= dock.right && y >= dock.top && y <= dock.bottom;
    if (top === r.el || r.el.contains(top)) return onDock ? 'over' : '';
    if (r.dock.contains(top)) return 'dock';
    return describe(top);
  }
  // What covers a target, in the words a reader can match to the screen.
  function describe(el) {
    const label = norm(el.getAttribute('aria-label') || el.getAttribute('title') || '');
    if (label) return `\u201c${label.slice(0, 60)}\u201d`;
    const text = norm(el.textContent || '');
    if (text && text.length <= 40) return `\u201c${text}\u201d`;
    return `the ${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}`;
  }
  // The dock's line for a covered target, shown once the landing has had
  // COVER_AFTER ms to scroll the target clear, and only on a tap step: a look
  // step's region may sit partly under the dock and still be seen.
  function coverSay(r, cover, since) {
    if (!cover || cover === 'over' || since < COVER_AFTER || !r.steps[r.i].tap) return '';
    return cover === 'dock' ? 'The control is behind this panel. Drag the panel aside to reach it.'
      : `The control is covered by ${cover}, so it cannot be tapped here.`;
  }

  // Every frame: the halo on the target, the pointer under it, the number at
  // its corner, and whether the dock's number should be the way back. In the
  // layer's own coordinates, so the page scrolling, an inner pane scrolling,
  // or the layout reflowing all come out right without a listener. The dock
  // is fixed, and placed only once the reader has moved it (seat).
  function place() {
    const r = run;
    if (!r) return;
    syncFab(r);
    // A kit below that started after this one, and is too old to stand down
    // (start), is stopped here: the toss-render shell boots main's kit
    // whatever ?use= says, and main's app passed it the look keys, so it drew
    // a second dock on the owner's iPhone (2026-12-10).
    if (Date.now() - (r.quieted || 0) >= QUIET_EVERY) { r.quieted = Date.now(); quietFrames(); }
    seat(r);
    const t = r.tapped;
    if (t) {
      if (Date.now() - t.at > ROUTE_WAIT || r.i !== t.i) r.tapped = null;
      else if (placeNow() !== t.from) {
        r.tapped = null;
        if (t.i + 1 < r.steps.length) { r.via[t.i + 1] = t; step(t.i + 1); }
      }
    }
    if (r.el && !r.el.isConnected && !r.done && Date.now() - (r.lookedAt || 0) >= COVER_EVERY) {
      r.lookedAt = Date.now();
      const again = find(r.steps[r.i].at);
      if (again) { r.el = again; r.clips = clipsOf(again); }
    }
    // READ phase: gather every geometry and hit-test read before mutating
    // styles on the overlay nodes, avoiding forced synchronous layouts.
    const L = r.layer.getBoundingClientRect();
    const b = shown(r.el) && seen_(r.el, r.clips);
    const now = Date.now();
    if (!b) r.cover = '';
    else if (now - (r.coverAt || 0) >= COVER_EVERY) { r.coverAt = now; r.cover = coverOf(r, b); }
    const over = r.cover === 'over';
    const vw = b ? (document.documentElement.clientWidth || innerWidth) : 0;
    const pointerShown = !!b && r.pointer.style.display !== 'none';
    const hw = pointerShown ? r.pointer.hand.offsetWidth : 0;
    const pw = pointerShown ? r.pointer.offsetWidth : 0;
    // Under the dock counts as out of sight: the reader sees the dock there.
    const floor = dockTop();
    // A done step's target may be gone, as a Save button is once tapped; that
    // is the step working, so its number stays rather than becoming a way back.
    const away = !r.el || r.done || over ? '' : !b ? whither(r.el, r.clips, floor) : b.top >= floor ? 'down' : '';
    const coverText = coverSay(r, r.cover, now - (r.settle || 0));

    // WRITE phase: mutate DOM properties only when their values actually changed.
    // A target scrolled out of its pane, or off the screen, takes its mark
    // with it; the dock stays, and offers the way back.
    const baseVis = b || !r.el ? '' : 'hidden';
    for (const el of [r.halo, r.pointer, r.num]) {
      const want = (over && el === r.pointer) ? 'hidden' : baseVis;
      if (el.style.visibility !== want) el.style.visibility = want;
    }
    const wantZ = over ? '2' : '';
    if (r.halo.style.zIndex !== wantZ) {
      r.halo.style.zIndex = r.num.style.zIndex = wantZ;
      log(`step ${r.i + 1}: ${over ? 'the target is drawn over the dock, so its mark is lifted above it' : 'the mark is back under the dock'}`);
    }
    if (r.coverLine && coverText !== r.coverSaid) {
      r.coverSaid = coverText;
      r.coverLine.textContent = coverText;
      r.coverLine.style.display = coverText ? '' : 'none';
      if (coverText) log(`step ${r.i + 1}: ${coverText}`);
    }
    if (b) {
      // Clamped to the page's width, since nothing clips the layer: a mark
      // past the right edge would widen the page and scroll it sideways.
      const left = b.left - PAD, right = Math.min(b.right + PAD, vw);
      box(r.halo, { left: left - L.left, top: b.top - L.top - PAD, width: right - left, height: b.height + 2 * PAD });
      // The hand points where it always did; its label sits to its right, or
      // to its left when the right edge would cut it off.
      if (pointerShown) {
        const at = b.left + Math.min(b.width / 2, 120);
        const flip = at - hw / 2 + pw > vw;
        const dir = flip ? 'row-reverse' : 'row';
        if (r.pointer.style.flexDirection !== dir) r.pointer.style.flexDirection = dir;
        const x = flip ? at + hw / 2 - pw : at - hw / 2;
        box(r.pointer, { left: Math.max(0, Math.min(x, vw - pw)) - L.left, top: b.bottom - L.top + 2 });
      }
      box(r.num, { left: Math.min(Math.max(2, b.left - PAD - 11), vw - 24) - L.left, top: b.top - PAD - 11 - L.top });
    }
    if (away !== r.away) { r.away = away; paintMark(r); }
    // A PAGE STILL LOADING MOVES THE TARGET AFTER THE SCROLL. On the app's Map
    // the contents above the Showing entry arrived after the walkthrough had centred
    // it, and the first card opened with the target below the fold and a down
    // arrow for a number (2026-10-16). So for a few seconds after a step
    // lands, past the scroll's own animation, a target pushed out of view is
    // brought back, until the reader scrolls or touches anything.
    const since = now - (r.settle || 0);
    if (away && r.el && !r.touched && since > SETTLE_FROM && since < SETTLE_FOR && !r.rebring) {
      r.rebring = setTimeout(() => {
        r.rebring = 0;
        if (run === r && !r.touched && r.el && shown(r.el)) bring(r.el, true, r.clips);
      }, 150);
    }
    r.raf = requestAnimationFrame(place);
  }

  // ── starting itself ─────────────────────────────────────────────────────

  let seen = signature(location.hash);

  function fromLocation(hash = location.hash) {
    seen = signature(location.hash);
    const p = own(hash);
    const at = Number(p.get(STOP));
    const from = at >= 1 ? Math.floor(at) - 1 : 0;
    const id = storedId(p);
    if (id) {
      if (ancestorRunning()) { log('a kit in a window above this one is running a walkthrough; this one stands down'); return false; }
      const ask = ++asking;
      wanted = id;
      resolveHash(hash).then(rec => {
        if (ask !== asking) return;   // another address was asked for meanwhile
        wanted = '';
        start(rec.steps, { link: true, from, look: rec.look, source: rec.source, stored: rec.stored });
      });
      return true;
    }
    ++asking;
    wanted = '';
    const steps = fromHash(hash);
    if (!steps) return false;
    return start(steps, { link: true, from });
  }

  // A PAGE MAY REWRITE ITS FRAGMENT AS IT BOOTS, keeping only its own keys:
  // Budget bills writes tab, sec and bill with replaceState before the load
  // event, and a walkthrough arriving there lost steps= and stop= (2026-10-22).
  // The first start reads the fragment as it stood when this kit ran, when the
  // look keys have gone from it since.
  const bootHash = location.hash;
  const asks = (hash) => signature(hash) !== signature('');
  const fromBoot = () => fromLocation(asks(location.hash) || !asks(bootHash) ? location.hash : bootHash);

  // A stop on another page that differs only in its fragment (another
  // session's #id= on the session page) arrives as a hashchange with the same
  // steps, so a changed stop= restarts the walkthrough there too (2026-11-27).
  const stopMoved = () => run && Number(own(location.hash).get(STOP)) - 1 !== run.i;
  addEventListener('hashchange', () => {
    if (signature(location.hash) !== seen || stopMoved()) fromLocation();
  });

  // AN ADDRESS ALSO CHANGES WITHOUT A HASHCHANGE. history.pushState and
  // replaceState fire no event, and Back or Forward between entries whose
  // path or query differ fires popstate alone. The app routes a dropped or
  // pasted link with pushState (kits/shell-intake.js, openLinkRoute), so a
  // walkthrough link dropped on it kept #look= and never started
  // (2026-12-08). So the kit follows those too, once the call or event has
  // run and the page has finished rewriting its address, and only when the
  // look keys changed: the app carries its fragment through every move, so a
  // finished walkthrough's keys stay in the address and must not restart it.
  // An ask for the walkthrough already running, or already being fetched, is
  // not a second start: a route to a stop that carries the walkthrough
  // (walkthroughUrl) is the running one moving on.
  let booted = false, wanted = '', later = 0;
  const running = (hash) => {
    const p = own(hash);
    const id = storedId(p);
    if (id) return wanted === id || !!(run && run.look === id);
    const steps = run && fromHash(hash);
    return !!steps && JSON.stringify(spec(steps)) === JSON.stringify(spec(run.steps));
  };
  function follow(o = {}) {
    if (!booted) return false;   // before the load, fromBoot reads the address
    const changed = signature(location.hash) !== seen;
    if (!asks(location.hash)) { seen = signature(location.hash); return false; }
    if (!changed && !o.arrived) return false;
    if (running(location.hash)) { seen = signature(location.hash); return false; }
    return fromLocation();
  }
  const soon = () => { clearTimeout(later); later = setTimeout(follow, 0); };
  for (const m of ['pushState', 'replaceState']) {
    const was = history[m];
    if (typeof was !== 'function') continue;
    history[m] = function () { const out = was.apply(this, arguments); soon(); if (run && run.cue) run.cue(); return out; };
  }
  addEventListener('popstate', soon);
  const boot = () => { booted = true; fromBoot(); };
  if (document.readyState === 'complete') setTimeout(boot, 0);
  else addEventListener('load', boot, { once: true });

  // `leave` is how the walkthrough goes to another page; a test replaces it.
  const go = (j) => { if (run && j >= 0 && j < run.steps.length && j !== run.i) move(run, j); };
  // Whether this kit is running a walkthrough or fetching one to run.
  const active = () => !!run || !!wanted;
  window.Look = { start, stop, go, active, fromHash, resolveHash, fromLocation, record, arrive: () => follow({ arrived: true }), find, encode, linkTo, KEYS, leave: (href) => location.assign(href) };
})();
