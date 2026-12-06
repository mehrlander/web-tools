// probe.js — the page shows its own conditions, so a screenshot carries them.
//
// ── The gap this closes ────────────────────────────────────────────────────
//
// A pointer bug reproduces on the reader's machine and nowhere else. The
// reader can send a screenshot, which shows the symptom and none of the
// reasons, or a console dump, which needs devtools open and throws away the
// geometry that IS the bug. Six rounds of "it is still broken" were spent in
// that gap on budget-drs's submittal page, where three popup mechanisms with
// three different close contracts all present as "the tooltip will not go
// away" and a still frame cannot tell them apart.
//
// So the page draws its own conditions in the FAB's Probe tab, and the
// screenshot the reader was going to send anyway carries them. (A corner
// overlay over the page did this until 2026-12-03; the owner moved every
// probe reading into the FAB's floor panel, and the kit draws nothing
// without a host.) That is the whole idea. The
// filing half below is a convenience on top of it, not the point.
//
// ── Why the trace is in the picture and not only in the log ────────────────
//
// A live state readout answers "what is true now" and loses the sequence. A
// handler that declines to act leaves no trace in the state at all: a card
// that stayed open because its guard bailed looks exactly like a card whose
// guard never ran. So the overlay carries a ROLLING TRACE of decisions beside
// the state, newest last, and every refusal is a line. One screenshot then
// shows what is true, what happened, and which door was tried and refused.
//
// ── What it must never do ──────────────────────────────────────────────────
//
// **It must never be the pointer's target.** The overlay is
// `pointer-events: none` at its root with no exception anywhere inside it,
// because the class of bug it exists to watch is decided by hit-testing. An
// instrument that can be hovered changes the behaviour it is measuring, and
// the session is then spent chasing the instrument. This is the one rule here
// that is not a preference.
//
// It must not throw into the page it watches, so every read is guarded and
// every listener is passive. It must not be reachable by accident: nothing
// renders unless the address asks for it.
//
// ── Using it ───────────────────────────────────────────────────────────────
//
//   gh.load('kits/probe.js')            // self-starts when ?probe= is set
//   Probe.arm() / Probe.stop()          // the other way in, and back out
//
//   Probe.watch('obs', () => `open=${d.obs.open}`)   // a live line
//   Probe.log('call:hideObs', 'timer=set')           // a trace line
//   Probe.file()                                     // commit the capture
//
// It picks up `PanelTip.wire`'s guard decisions on its own (panel-tip.js reports to
// `window.__panelTipProbe`), so a page using the panel-tip kit gets its popups traced
// with no taps at all. `watch` and `log` are for what only the page knows: its
// own component state and its own handlers.
//
// A PAGE DECLARES WHAT IT KNOWS, IT DOES NOT REGISTER IT. Set
// `window.__probeWatch` unconditionally, as a function called with the Probe
// or as a map of name to reader, and it is taken up whenever a probe starts,
// including one armed from the fab's launcher menu minutes later. A page that
// registered watchers itself inside an `if (Probe.on)` at boot has nothing to
// give that probe, which is the whole reason the contract exists.
//
// A page adopts it in one line and pays nothing when nobody asks: unarmed, the
// kit defines `Probe` as a set of no-ops plus `arm`, and draws nothing.
(() => {
  const KEY_FILE = 'KeyP';    // alt+shift+P — file the capture
  const KEY_CLEAR = 'KeyC';   // alt+shift+C — clear the trace
  const KEY_HOLD = 'KeyH';    // alt+shift+H — freeze / unfreeze the trace
  const KEY_WIN = 'KeyW';     // alt+shift+W — pop out into a real window
  const KEY_OFF = 'KeyX';     // alt+shift+X — take the instrument off
  const MAX_TRACE = 400;      // retained
  const SHOW_HOSTED = 80;     // drawn in the host, which clips the oldest
  const ID = Math.random().toString(36).slice(2, 6);

  const param = (k) => {
    try { return new URLSearchParams(location.search).get(k); } catch (e) { return null; }
  };
  // ── Two ways in, and one implementation ──────────────────────────────────
  //
  // The address is the first: `?probe=` arms the kit before anything else on
  // the page has run, which is what a load-order defect needs, since the boot
  // is where that kind of defect lives.
  //
  // A CALL IS THE SECOND, and it is why nothing below returns early any more.
  // alpineComponents/fab.js offers the probe from its launcher menu, on the
  // one control floating over every view, so a reader already looking at the
  // fault can instrument it without retyping the address on a phone. That
  // arrives here as `Probe.arm()`, mid-session, long after this file loaded.
  // Everything the instrument needs is therefore DEFINED at load and ARMED in
  // start(), at the foot of this file, which is also what lets stop() take it
  // off again: one place adds the listeners, one place removes them.
  //
  // What a later start cannot recover is what already happened: the wiring
  // lines panel-tip.js reported as each panel was armed, and the boot. Everything
  // from the moment of arming is identical either way, because it is the same
  // code path and not a second one to keep in step.
  // ?probe=on or ?probe=1. Other values are other pages' own parameters of
  // the same name (text-lab's selected probe, toss-top-probe's errand id),
  // so they arm nothing.
  const addressed = (() => {
    const v = param('probe');
    return v === 'on' || v === '1';
  })();

  // ── THE NAVIGATION RECORDER: what a tap cost on the reader's device ──────
  //
  // A link handed to the owner can pass through pages that only forward it
  // (session.html leaving for the app's Docs view, show-repo.html for app/),
  // and on a phone nothing says how many loads a tap cost or where each came
  // from. With the recorder on, every page load in the tab adds one entry to
  // a chain kept in sessionStorage: its address, the address it came from,
  // its request count, its load and settle times, the taps it saw, and how
  // it left. The Probe tab draws the chain and copies it as text.
  //
  // Separate from the trace above, and not switched by it: the trace is for
  // one page and comes off when its tab is left; the chain is for a sequence
  // of pages, so its switch is a localStorage flag that outlives each load.
  // `?navrec=1` sets the flag and `?navrec=0` clears it, for a browser (the
  // Claude app's in-app one) whose storage the Probe tab of another browser
  // cannot reach. gh-boot.js reads the same flag to decide whether this file
  // loads at all, so OFF COSTS NOTHING: no load, no listener, no write.
  //
  // It never reads a token and never writes one. Addresses are scrubbed
  // before they are stored: a parameter named like a credential loses its
  // value, a token-shaped string anywhere is replaced, and a long value
  // (a #gz= payload) is cut to its head and length.
  //
  // A page that leaves by script calls `Probe.nav.leaving(href)` just before
  // it does (lib/kits/probe.js is the one helper; the callers use optional
  // chaining, so with the recorder off and this file absent the call is a
  // property read). A page that leaves before this file has loaded (the
  // inline redirects in data-view.html, show-repo.html, shortcut-run.html)
  // still appears: the next page finds it in document.referrer and records
  // it as an inferred load, without its own counts.
  const NAV_FLAG = 'wt-navrec';
  const NAV_CHAIN = 'wt-navrec-chain';
  const NAV_MAX = 40;
  const NAV_QUIET = 2000;      // ms with no new request that counts as settled
  const NAV_CAP = 20000;       // ms after load at which settling stops being watched
  const nav = (() => {
    const store = (k) => { try { return window[k] || null; } catch (e) { return null; } };
    const flagged = () => { try { return store('localStorage')?.getItem(NAV_FLAG) === '1'; } catch (e) { return false; } };
    const read = () => {
      try { const a = JSON.parse(store('sessionStorage')?.getItem(NAV_CHAIN) || '[]'); return Array.isArray(a) ? a : []; }
      catch (e) { return []; }
    };
    const write = (a) => { try { store('sessionStorage')?.setItem(NAV_CHAIN, JSON.stringify(a.slice(-NAV_MAX))); } catch (e) {} };

    // Scrubbing, applied to every address before it is stored.
    const SECRET = /^(token|access_token|gh_?token|auth|authorization|password|secret|key|api_?key|pat|sig|signature|code)$/i;
    const TOKENISH = /\b(gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})/g;
    const cut = (v) => (v.length > 60 ? v.slice(0, 40) + '…(' + v.length + ')' : v);
    const tidy = (s) => s.split('&').map((kv) => {
      const i = kv.indexOf('=');
      if (i < 0) return cut(kv);
      const k = kv.slice(0, i);
      return SECRET.test(k) ? k + '=‹redacted›' : k + '=' + cut(kv.slice(i + 1));
    }).join('&');
    function scrub(href) {
      let u = null;
      try { u = new URL(href, location.href); } catch (e) { return ''; }
      const base = u.origin === location.origin ? u.pathname : u.origin + u.pathname;
      const q = u.search ? '?' + tidy(u.search.slice(1)) : '';
      const h = u.hash ? '#' + tidy(u.hash.slice(1)) : '';
      return (base + q + h).replace(TOKENISH, '‹token›');
    }
    const bare = (s) => String(s || '').split('#')[0];

    // Requests, read off the Resource Timing buffer. This file's own load is
    // left out, so the recorder does not count itself.
    const resources = () => {
      try { return performance.getEntriesByType('resource').filter((r) => !/kits(\/|%2F)probe\.js/.test(r.name)); }
      catch (e) { return []; }
    };
    const navEntry = () => { try { return performance.getEntriesByType('navigation')[0] || null; } catch (e) { return null; } };
    const ms = (v) => (typeof v === 'number' && v > 0 ? Math.round(v) : null);

    let mine = null, taps = 0, quiet = null, bound = [];
    const on = (t, fn, o) => { addEventListener(t, fn, o); bound.push([t, fn, o]); };
    const update = (fields) => {
      if (!mine) return;
      const chain = read();
      const e = chain.find((x) => x.id === mine);
      if (!e) { mine = null; return; }      // cleared from another surface
      Object.assign(e, fields);
      write(chain);
    };
    const counts = () => {
      const rs = resources();
      let end = 0;
      for (const r of rs) if (r.responseEnd > end) end = r.responseEnd;
      return { reqs: rs.length, lastMs: ms(end) };
    };

    // Settled is the end of the last request once NAV_QUIET has passed with
    // no new one, watched from the load event up to NAV_CAP.
    function watchSettle() {
      let n = -1, since = performance.now();
      const t0 = performance.now();
      quiet = setInterval(() => {
        const c = counts();
        if (c.reqs !== n) { n = c.reqs; since = performance.now(); return; }
        const done = performance.now() - since >= NAV_QUIET;
        if (done || performance.now() - t0 > NAV_CAP) {
          clearInterval(quiet); quiet = null;
          update({ reqs: c.reqs, settleMs: c.lastMs, settled: done });
        }
      }, 250);
    }
    const onLoad = () => {
      const nt = navEntry();
      update({ ...counts(), loadMs: ms(nt && nt.loadEventEnd) || ms(performance.now()) });
      watchSettle();
    };
    const onTap = () => { taps++; };
    const onHide = () => update({ ...counts(), taps, goneMs: ms(performance.now()) });

    // One entry per top-level load. A framed page (a toss's subject) is part
    // of the load around it, not a hop, so it records nothing.
    function record() {
      if (mine) return true;
      try { if (window !== window.top) return false; } catch (e) { return false; }
      const chain = read();
      const prev = chain[chain.length - 1] || null;
      const nt = navEntry();
      const ref = document.referrer || '';
      let refOrigin = '';
      try { refOrigin = ref ? new URL(ref).origin : ''; } catch (e) {}
      const e = {
        id: Math.random().toString(36).slice(2, 8),
        at: new Date().toISOString(),
        url: scrub(location.href),
        ref: ref ? scrub(ref) : '',
        type: (nt && nt.type) || '',
      };
      if (!ref) e.start = 'no referrer';
      else if (refOrigin !== location.origin) e.start = 'from ' + refOrigin.replace(/^https?:\/\//, '');
      else if (prev && bare(prev.url) === bare(e.ref)) e.via = prev.exit || 'navigation';
      else if (e.type !== 'reload' && e.type !== 'back_forward') {
        // The page before this one never recorded itself: it left before
        // this file could load there.
        chain.push({ id: Math.random().toString(36).slice(2, 8), at: e.at, url: e.ref, inferred: true });
        e.via = 'redirect before boot';
      } else e.via = e.type;
      mine = e.id;
      taps = 0;
      chain.push(e);
      write(chain);
      try { performance.setResourceTimingBufferSize(1000); } catch (x) {}
      on('pointerdown', onTap, { passive: true, capture: true });
      on('keydown', onTap, { passive: true, capture: true });
      on('pagehide', onHide);
      if (document.readyState === 'complete') onLoad();
      else on('load', onLoad, { once: true });
      return true;
    }
    function quit() {
      for (const [t, fn, o] of bound) { try { removeEventListener(t, fn, o); } catch (e) {} }
      bound = [];
      if (quiet) { clearInterval(quiet); quiet = null; }
      mine = null;
    }

    // ── The chain as text, for the Copy button ─────────────────────────────
    const sec = (v) => (v == null ? '?' : (v / 1000).toFixed(2) + 's');
    const groups = (chain) => {
      const out = [];
      for (const e of chain) {
        if (e.start || !out.length) out.push([]);
        out[out.length - 1].push(e);
      }
      return out;
    };
    function line(e, i) {
      if (e.inferred) return [(i + 1) + '  ' + e.url, '   inferred from the next page\'s referrer: it left before the recorder loaded'];
      const bits = [e.start || ('via ' + (e.via || '?')), e.type || '?',
        (e.reqs == null ? '?' : e.reqs) + ' req', 'load ' + sec(e.loadMs),
        'settled ' + sec(e.settleMs) + (e.settled === false ? ' (still busy)' : ''), (e.taps || 0) + ' taps'];
      if (e.exit) bits.push('left by ' + e.exit + ' at ' + sec(e.goneMs) + (e.to ? ' → ' + e.to : ''));
      else if (e.goneMs != null) bits.push('left at ' + sec(e.goneMs));
      return [(i + 1) + '  ' + e.url, '   ' + bits.join(' · ')];
    }
    function summary(g) {
      const loads = g.length, reqs = g.reduce((s, e) => s + (e.reqs || 0), 0);
      return loads + ' load' + (loads === 1 ? '' : 's') + ' · ' + reqs + ' req';
    }
    function text() {
      const chain = read();
      if (!chain.length) return '';
      const out = ['nav chain · ' + chain.length + ' entries in this tab · copied ' + new Date().toISOString()];
      for (const g of groups(chain)) {
        out.push('', 'tap at ' + g[0].at + ' · ' + summary(g));
        g.forEach((e, i) => out.push(...line(e, i)));
      }
      return out.join('\n');
    }

    return {
      get on() { return flagged(); },
      enable() { try { store('localStorage')?.setItem(NAV_FLAG, '1'); } catch (e) {} return record(); },
      disable() { try { store('localStorage')?.removeItem(NAV_FLAG); } catch (e) {} quit(); return false; },
      clear() { try { store('sessionStorage')?.removeItem(NAV_CHAIN); } catch (e) {} mine = null; if (flagged()) { quit(); record(); } },
      // The hop stamp: a page that is about to leave by script says where.
      leaving(href, how) {
        if (!mine) return;
        update({ ...counts(), taps, exit: how || 'replace', to: scrub(href), goneMs: ms(performance.now()) });
      },
      chain: read,
      groups() { return groups(read()); },
      summary,
      text,
      scrub,
      record,
      // At load: the address may turn the flag on or off, then a flagged
      // browser records this page.
      boot() {
        const v = param('navrec');
        try {
          if (v === '1' || v === 'on') store('localStorage')?.setItem(NAV_FLAG, '1');
          else if (v === '0' || v === 'off') store('localStorage')?.removeItem(NAV_FLAG);
        } catch (e) {}
        if (flagged()) record();
      },
    };
  })();

  // ── The idle shape, so an adopting page never branches ───────────────────
  // A page that calls Probe.log in a hot handler must not pay for a string it
  // will not show, so log takes its detail lazily where it matters and the
  // idle object returns immediately either way. `arm` is the one method that
  // does something: it is how a caller with no say over the address turns the
  // instrument on.
  const idle = () => ({
    on: false, id: ID, nav,
    log() {}, watch() {}, unwatch() {}, file() { return Promise.resolve({ ok: false, why: 'probe off' }); },
    state() { return {}; }, trace() { return []; }, stop() { return false; }, host() { return false; }, unhost() { return false; },
    arm(opts) { return start(opts); },
  });
  let live = false;

  // ── The overlay's own CSS ────────────────────────────────────────────────
  //
  // Carried as a string rather than as Tailwind classes, the way panel-tip.js
  // carries its ✕. This has to draw on any page that loads it, including one
  // with no Tailwind and one whose own utilities are layered in a way this
  // cannot know, so it brings everything it needs and inherits nothing.
  //
  // `pointer-events:none` appears on the root and is not overridden anywhere
  // below it. Read the top of this file before changing that.
  const CSS = `
/* exempt-all(kit): the reading draws inside whatever element hosts it, on a page with or without Tailwind, so it brings everything it needs; stated above */
#wt-probe{position:static;pointer-events:none;flex:1 1 auto;min-height:0;display:flex;flex-direction:column;
  font:11px/1.45 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
  color:inherit;background:transparent;padding:7px 9px;white-space:pre;overflow:hidden}
#wt-probe b{font-weight:600;color:inherit}
#wt-probe .wt-p-head{color:#1d4ed8}
#wt-probe .wt-p-rule{color:inherit;opacity:.3}
#wt-probe .wt-p-yes{color:#15803d}
#wt-probe .wt-p-no{color:#b91c1c}
#wt-probe .wt-p-dim{color:inherit;opacity:.55}
#wt-probe .wt-p-hot{color:#b45309}
/* The key legend is the one row with no columns to hold, so it is the one row
   allowed to wrap. (No backticks in this block: it is a JS template literal,
   and one ends the string.) */
#wt-probe .wt-p-wrap{white-space:normal}
/* The trace sits under the header and drops its oldest lines when the host is
   too short (see draw), which keeps the newest in view with no scroll, so the
   root stays pointer-events:none. */
#wt-probe .wt-p-tail{flex:1 1 auto;min-height:0;overflow:hidden}
#wt-probe .wt-p-hr{border-top:1px solid rgba(0,0,0,.15);margin:6px 0}
`;

  // ── Drawn as NODES, never as a string of markup ──────────────────────────
  //
  // Two reasons, and the second is the one that decided it. The estate keeps
  // exactly one HTML-escape helper, window.esc in lib/vanilla-bundle.js
  // (one-escape-helper.test.mjs holds the shelf at one), and a kit that must
  // draw on any page cannot assume the bundle is loaded there, so a local copy
  // was the only way to interpolate safely and a local copy is what the rule
  // forbids. Building the overlay out of text nodes needs neither.
  //
  // And it is the right shape on its own terms. EVERY string on this overlay
  // comes from the page being watched: a class name, a note id, an error
  // message, a watcher's own output. A diagnostic that interpolates the DOM it
  // is observing into innerHTML aims the hazard at the person holding it, and
  // this one is meant to be handed to a reader whose page is already
  // misbehaving.
  const span = (cls, text) => {
    const el = document.createElement('span');
    if (cls) el.className = cls;
    el.textContent = text == null ? '' : String(text);
    return el;
  };
  const row = (...kids) => {
    const el = document.createElement('div');
    for (const k of kids) el.appendChild(k);
    return el;
  };

  // ── What is true, asked of the page rather than remembered ───────────────
  //
  // Everything here is read at draw time. A cached answer is how a readout
  // starts lying, which is the one failure an instrument cannot afford: a
  // wrong line here sends the reading of the whole capture off.
  const watchers = new Map();
  const t0 = performance.now();
  const stamp = () => (performance.now() - t0) / 1000;

  const trace = [];
  let held = false;
  let lastUnder = '';

  // A tag says which door and which verdict, so the trace reads as a sequence
  // of decisions rather than a list of events. Kept short: the value of the
  // overlay is that sixteen of these fit in a screenshot and stay legible.
  function log(tag, detail) {
    // `live` as well as `held`, because a page's wrappers hold a reference to
    // this api object and keep calling after stop(). Off has to mean nothing
    // is recorded, or a probe armed a second time opens onto a trace that has
    // been filling invisibly since the first one was taken off.
    if (!live || held) return;
    const t = stamp();
    const last = trace.length ? trace[trace.length - 1] : null;
    const tg = String(tag), dt = detail == null ? '' : String(detail);
    // RUN-LENGTH, because a repeat is one fact and sixteen lines are the whole
    // budget. A guard firing on every frame of a scroll is worth one line
    // saying so with a count, and worth losing the fifteen lines above it for
    // nothing. The retained trace collapses the same way, so the filed capture
    // and the drawn tail cannot tell different stories.
    if (last && last.tag === tg && last.detail === dt) {
      last.n = (last.n || 1) + 1;
      last.t = t;
      draw();
      return;
    }
    const prev = last ? last.t : t;
    trace.push({ t, d: t - prev, tag: tg, detail: dt, n: 1 });
    if (trace.length > MAX_TRACE) trace.shift();
    draw();
  }

  // ── The element under the pointer, which is what a hit-test bug is about ──
  //
  // Logged on CHANGE rather than on every move: the pointer guard in panel-tip.js
  // keys on the element the pointer arrives over, so the arrivals are the
  // events and the moves between them are noise. Passive and rAF-coalesced, so
  // watching costs the page nothing it would notice.
  let px = -1, py = -1, pending = false;
  function describe(el) {
    if (!el) return '(none)';
    const bits = [el.tagName.toLowerCase()];
    if (el.id) bits.push('#' + el.id);
    const cls = String(el.className || '').split(/\s+/).filter(Boolean).slice(0, 2);
    if (cls.length) bits.push('.' + cls.join('.'));
    for (const a of ['data-obs', 'data-title-tip', 'data-guide']) {
      if (el.closest && el.closest('[' + a + ']')) bits.push('[' + a + ']');
    }
    return bits.join('');
  }
  function onMove(ev) {
    px = ev.clientX; py = ev.clientY;
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      let el = null;
      try { el = document.elementFromPoint(px, py); } catch (e) {}
      const d = describe(el);
      if (d !== lastUnder) { lastUnder = d; log('under', d); }
      draw();
    });
  }

  // ── panel-tip.js reports here ─────────────────────────────────────────────────
  //
  // The whole reason the hook exists: a guard's refusal is invisible from
  // outside and is the answer more often than its firing is. Chained rather
  // than assigned, so a page that already had a listener keeps it.
  // Chained rather than assigned, so a page that already had a listener keeps
  // it. Read at ARM time, not at load: a stop() and a second arm must chain
  // onto whatever is there then, not onto whatever was there when this file
  // was fetched.
  let prevHook = null;
  const cardHook = (tag, el, detail) => {
    sawCard = true;
    const name = (detail && detail.name) || (el && el.id) || '?';
    const rest = detail ? Object.keys(detail).filter((k) => k !== 'name')
      .map((k) => k + '=' + detail[k]).join(' ') : '';
    log('card:' + tag, (name + (rest ? ' ' + rest : '')).trim());
    if (typeof prevHook === 'function') { try { prevHook(tag, el, detail); } catch (e) {} }
  };

  // Whether the loaded panel-tip.js can report at all. A capture taken against a
  // build without the hook is still worth having, and saying so on its face is
  // what stops it being read as "no guard ever fired".
  //
  // Asked twice, and the second answer is the one that settles it. The source
  // test looks for the CALL inside `wire`, not for the hook's name, which
  // lives in the kit's closure and never appears in `wire.toString()`: reading
  // for `__panelTipProbe` there reported "no hook" on a build that was reporting
  // fine, which is an instrument lying about its own reach. Once anything has
  // actually arrived, `sawCard` is proof and no source test is needed.
  let sawCard = false;
  const hookable = () => {
    if (sawCard) return true;
    try { return !!(window.PanelTip && String(window.PanelTip.wire).indexOf('tell(') >= 0); }
    catch (e) { return false; }
  };

  // ── Drawing ──────────────────────────────────────────────────────────────
  // `hostEl` is an element a caller handed to host(): the FAB's floor panel,
  // which may be in another same-origin document (a toss shell over the
  // subject frame this realm watches). The box and its stylesheet then live in
  // the host's document; the listeners stay in this realm, which is the one
  // being watched.
  let el = null, drawPending = false, hostEl = null;
  // With no host there is nothing to draw: the kit keeps its trace, and the
  // next host() draws it.
  function ensure() {
    if (!hostEl) { if (el) { try { el.remove(); } catch (e) {} el = null; } return null; }
    const d = hostEl.ownerDocument;
    if (el && el.ownerDocument === d && el.parentNode === hostEl) return el;
    if (el) { try { el.remove(); } catch (e) {} el = null; }
    if (!d || !d.body) return null;
    if (!d.getElementById('wt-probe-css')) {
      const st = d.createElement('style');
      st.id = 'wt-probe-css';
      st.textContent = CSS;
      d.head.appendChild(st);
    }
    el = d.createElement('div');
    el.id = 'wt-probe';
    el.setAttribute('aria-hidden', 'true');
    el.setAttribute('data-host', '');
    hostEl.appendChild(el);
    return el;
  }
  // Draw into `target`; with none, the reading is taken down until a host
  // returns. A host that leaves the document does the same on the next draw.
  function host(target) {
    hostEl = target && target.nodeType === 1 ? target : null;
    draw();
    return !!hostEl;
  }

  function env() {
    const g = (fn, f = null) => { try { const v = fn(); return v === undefined ? f : v; } catch (e) { return f; } };
    return {
      hover: g(() => matchMedia('(hover: hover)').matches),
      anyHover: g(() => matchMedia('(any-hover: hover)').matches),
      coarse: g(() => matchMedia('(pointer: coarse)').matches),
      touch: g(() => navigator.maxTouchPoints, 0),
      framed: g(() => window !== window.top),
      w: g(() => innerWidth), h: g(() => innerHeight),
      card: g(() => typeof window.PanelTip === 'object'),
      hook: hookable(),
    };
  }

  // A border, which spans the host's width.
  const rule = () => {
    const r = row();
    r.className = 'wt-p-hr';
    return r;
  };

  function render() {
    const e = env();
    const f = document.createDocumentFragment();
    const yn = (v) => span(v ? 'wt-p-yes' : 'wt-p-no', v ? 'yes' : 'no');
    const id = document.createElement('b');
    id.textContent = ID;

    const head = row(span('wt-p-head', 'probe '), id,
                     span('wt-p-dim', '  ' + stamp().toFixed(1) + 's'));
    if (held) head.appendChild(span('wt-p-hot', '  HELD'));
    f.appendChild(head);

    f.appendChild(row(span('wt-p-dim', 'panel-tip.js '), yn(e.card),
                      span('wt-p-dim', '  probe hook '), yn(e.hook),
                      span('wt-p-dim', '  framed '), yn(e.framed)));
    f.appendChild(row(span('wt-p-dim', 'hover '), yn(e.hover),
                      span('wt-p-dim', '  any-hover '), yn(e.anyHover),
                      span('wt-p-dim', '  coarse '), yn(e.coarse),
                      span('wt-p-dim', '  touch ' + e.touch + '  ' + e.w + '\u00d7' + e.h)));

    for (const [name, fn] of watchers) {
      let v;
      try { v = fn(); } catch (err) { v = '!' + (err && err.message); }
      f.appendChild(row(span('wt-p-dim', name + ' '), span('', v)));
    }
    f.appendChild(row(span('wt-p-dim', 'under '), span('', lastUnder || '(no pointer yet)')));
    renderNav(f);
    f.appendChild(rule());

    const tail = trace.slice(-SHOW_HOSTED);
    const box = row();
    box.className = 'wt-p-tail';
    f.appendChild(box);
    for (const r of tail) {
      const hot = /close|arm|esc/.test(r.tag) ? 'wt-p-hot' : '';
      const line = row(span('wt-p-dim', r.t.toFixed(2).padStart(6) + ' +' + r.d.toFixed(2) + ' '),
                       span(hot, r.tag.padEnd(16) + ' '),
                       span('wt-p-dim', r.detail));
      if (r.n > 1) line.appendChild(span('wt-p-hot', ' \u00d7' + r.n));
      box.appendChild(line);
    }
    if (!tail.length) box.appendChild(row(span('wt-p-dim', '(no events yet)')));

    // The key legend is noise where there are no keys, and in a host too
    // narrow to hold it on one line; the filing note still shows there.
    const keys = !(hostEl && (e.coarse || hostEl.clientWidth < 600));
    const foot = row(span('wt-p-dim', keys
      ? 'alt+shift+ W window \u00b7 P file \u00b7 H hold \u00b7 C clear \u00b7 X off' : ''));
    foot.className = 'wt-p-wrap';
    if (fileNote) foot.appendChild(span('wt-p-hot', (keys ? '  ' : '') + fileNote));
    if (keys || fileNote) { f.appendChild(rule()); f.appendChild(foot); }
    return f;
  }

  // The newest tap's chain, one row per load. Long addresses are clipped by
  // the host; the Copy button in the Probe tab carries them whole.
  function renderNav(f) {
    if (!nav.on) return;
    const gs = nav.groups();
    const g = gs[gs.length - 1] || [];
    f.appendChild(rule());
    f.appendChild(row(span('wt-p-head', 'nav '),
      span('', g.length ? nav.summary(g) : 'recording, no loads yet'),
      span('wt-p-dim', gs.length > 1 ? '  (' + (gs.length - 1) + ' earlier in this tab)' : '')));
    const s = (v) => (v == null ? '?' : (v / 1000).toFixed(1) + 's');
    g.forEach((e, i) => {
      const u = String(e.url || ''), cut = u.search(/[?#]/);
      const name = (cut < 0 ? u : u.slice(0, cut)).replace(/^.*\//, '') + (cut < 0 ? '' : u.slice(cut));
      // Counts first, so a narrow host clips the address rather than them.
      const r = row(span('wt-p-dim', String(i + 1).padStart(2) + ' '));
      if (e.inferred) r.appendChild(span('wt-p-hot', 'left before boot'.padEnd(26) + ' '));
      else r.appendChild(span('wt-p-dim', (String(e.reqs == null ? '?' : e.reqs) + ' req').padEnd(8)
        + ('load ' + s(e.loadMs)).padEnd(10) + ('\u2713 ' + s(e.settleMs)).padEnd(9)));
      if (e.exit) r.appendChild(span('wt-p-hot', e.exit + ' '));
      r.appendChild(span(e.inferred ? 'wt-p-hot' : '', name));
      f.appendChild(r);
    });
  }

  function draw() {
    if (!live || drawPending) return;
    drawPending = true;
    requestAnimationFrame(() => {
      drawPending = false;
      // A draw queued in the same event that turned the probe off (a tap that
      // the probe logged and that also left its tab) would otherwise build a
      // fresh overlay after stop() took the old one away.
      if (!live) return;
      // A page may declare `__probeWatch` before this kit loads or long after
      // it armed, so the check rides the draw: one property read per frame,
      // and neither side has to announce itself. See adopt() below.
      adopt();
      // ONE SURFACE AT A TIME. With the window up, the overlay collapses to a
      // single line rather than vanishing: a reader who has moved the panel to
      // another screen still needs the page itself to say where it went, and a
      // window closed by the browser's own chrome has to leave something
      // behind that can bring it back.
      if (hostEl && !hostEl.isConnected) hostEl = null;
      const detached = drawWindow();
      const box = ensure();
      if (!box) return;
      while (box.firstChild) box.removeChild(box.firstChild);
      box.appendChild(detached ? renderStub() : render());
      // In a host, the oldest trace lines go until the rest fit under the
      // header, so the newest stay in view without a scroll.
      const tail = hostEl && box.querySelector('.wt-p-tail');
      if (tail) while (tail.childElementCount > 1 && tail.scrollHeight > tail.clientHeight) tail.removeChild(tail.firstElementChild);
    });
  }

  function renderStub() {
    const f = document.createDocumentFragment();
    f.appendChild(row(span('wt-p-head', 'probe '), span('wt-p-hot', ID),
                      span('wt-p-dim', '  in its own window \u00b7 alt+shift+W to bring it back')));
    return f;
  }

  // ── THE WINDOW, which is the overlay with the one constraint lifted ───────
  //
  // The overlay may never take the pointer, because the bug class it watches
  // is decided by hit-testing. That rule costs it everything a panel usually
  // has: no button, no scrollbar, no selectable text, no dragging, and a size
  // that has to stay out of the way of the page underneath. A SEPARATE WINDOW
  // is not part of the watched document at all, so it keeps the rule
  // absolutely while paying none of it. It can carry a real button, show the
  // whole trace instead of the last eighteen, and sit on another screen.
  //
  // It cannot open by itself. `window.open` without a user gesture is a popup
  // blocker's whole purpose, so this opens on a key and never on load. The
  // overlay stays the default and stays the phone-capable half, since no key
  // reaches it there.
  //
  // WRITTEN INTO DIRECTLY, not through postMessage. An about:blank window
  // opened from this document inherits its origin, so `w.document` is reachable
  // and there is no channel to build or keep in step. Where that fails, which
  // is a page on an opaque origin (the toss shell's payload mode, `#gz=`), the
  // attempt is caught and the overlay says so rather than leaving a blank
  // window and no explanation.
  let win = null, winWatch = null;
  // `closed` alone, because this kit no longer reaches into the window's
  // document: the page there reads US. Touching its document would fail the
  // moment it navigates, which is not the same fact as the window being gone.
  const winAlive = () => { try { return !!(win && !win.closed); } catch (e) { return false; } };

  // ── WHAT THE WINDOW READS, in one call ────────────────────────────────────
  //
  // The window (pages/probe-window.html) is a real page and owns its own view;
  // this kit stays the model and hands it a flat reading. One call rather than
  // several, so the window can never draw a header from one instant beside a
  // trace from another.
  //
  // WHY A PAGE, and why the first attempt looked impossible. That version wrote
  // its own document into `window.open('')` and carried a private stylesheet,
  // reasoning that a debug surface should not depend on a CDN. Both halves were
  // wrong. The page being watched loads the same two jsDelivr URLs in its own
  // head, so an outage leaves the SUBJECT unstyled first. And measured
  // 2026-09-10: in a document written into a blank window, NO external
  // subresource ever loads, whether written into the head or appended after
  // close(); the parser stays blocked and no request is issued. A popup
  // navigated to a real URL loads everything normally. So the window is a page
  // on the house stack, and this file no longer builds a second DOM at all.
  function view() {
    const e = env();
    const cfg = (window.PageReport && window.PageReport.config) || {};
    const live = {};
    for (const [name, fn] of watchers) {
      try { live[name] = String(fn()); } catch (err) { live[name] = '!' + (err && err.message); }
    }
    return {
      id: ID,
      title: (() => { try { return document.title || ''; } catch (x) { return ''; } })().slice(0, 60),
      at: stamp(),
      live,
      under: lastUnder || '(no pointer yet)',
      held, filing,
      note: fileNote,
      traceLen: trace.length,
      // HOUSE RULE 10: only a `no` that means something is wrong is marked.
      // `coarse no` is ordinary; `panel-tip.js no` is the answer.
      conditions: [
        { k: 'panel-tip.js', v: e.card ? 'yes' : 'no', bad: !e.card },
        { k: 'hook', v: e.hook ? 'yes' : 'no', bad: !e.hook },
        { k: 'hover', v: e.hover ? 'yes' : 'no', bad: false },
        { k: 'any-hover', v: e.anyHover ? 'yes' : 'no', bad: false },
        { k: 'coarse', v: e.coarse ? 'yes' : 'no', bad: false },
        { k: 'touch', v: String(e.touch), bad: false },
        { k: 'framed', v: e.framed ? 'yes' : 'no', bad: false },
        { k: '', v: e.w + '\u00d7' + e.h, bad: false },
      ],
      dest: (cfg.repo || 'mehrlander/web-tools-private') + '  \u203a  '
        + (cfg.dir || 'logs/page') + '/' + new Date().toISOString().slice(0, 10)
        + '/\u2039page\u203a-\u2039time\u203a-' + ID + '.json',
      holds: 'conditions \u00b7 decisions (' + trace.length + ') \u00b7 panels \u00b7 pointer'
        + ' \u00b7 browser \u00b7 network \u00b7 address',
      omits: 'token \u00b7 cookies \u00b7 storage \u00b7 form values \u00b7 page text',
    };
  }

  // The window redraws itself off its own timer, so there is nothing to push.
  // This only answers whether one is up, which is what decides between the full
  // overlay and the collapsed stub.
  function drawWindow() { return winAlive(); }

  // FETCHED AHEAD OF THE KEY PRESS, because `window.open` has to be called
  // synchronously inside the gesture or the popup blocker takes it, and the
  // page's source has to come over the network first. Opened as a blob, which
  // inherits this origin (so the page can read `opener.Probe`) and needs no
  // deployment: it is served at whatever ref this kit was itself loaded from.
  // Fetched at arm time, not at load: a load made only for the navigation
  // recorder must not add a request to the count it is taking.
  let winSrc = null, winAsked = false;
  const prefetchWin = () => (async () => {
    if (winAsked) return;
    winAsked = true;
    try {
      if (window.gh && typeof window.gh.get === 'function') {
        const f = await window.gh.get('pages/probe-window.html');
        winSrc = URL.createObjectURL(new Blob([f.text], { type: 'text/html;charset=utf-8' }));
      }
    } catch (e) { winSrc = null; winAsked = false; }
  })();

  function openWindow() {
    if (winAlive()) { try { win.focus(); } catch (e) {} return true; }
    if (!winSrc) {
      note(window.gh ? 'the window page has not arrived yet, try again' : 'no gh on this page', 6000);
      return false;
    }
    let w = null;
    try { w = window.open(winSrc, 'wt-probe-' + ID, 'width=900,height=940'); } catch (e) {}
    if (!w) { note('the browser blocked the window', 6000); return false; }
    win = w;
    // A window closed from its own chrome sends nothing back, so the overlay
    // would sit collapsed with no way to bring it back. The watch exists only
    // while a window does: a page that never pops out installs no timer, which
    // also keeps this kit out of the way of anything waiting for a quiet event
    // loop.
    winWatch = setInterval(() => { if (win && !winAlive()) { win = null; draw(); } }, 1000);
    log('probe:window', 'opened');
    draw();
    return true;
  }

  function closeWindow() {
    clearInterval(winWatch); winWatch = null;
    if (winAlive()) { try { win.close(); } catch (e) {} }
    win = null;
    log('probe:window', 'closed');
    draw();
  }

  // ── Filing, so a capture reaches a session without being retyped ──────────
  //
  // The overlay is the primary artifact and this is the second copy: the same
  // buffer, whole rather than the drawn tail, as JSON in a repo a session can
  // read. Both carry the load's id, so a screenshot and a filed capture join
  // on four characters rather than on a reconciled clock.
  //
  // PageReport owns the write. `send` rather than `auto` because a deliberate
  // capture is not subject to the repeat and worth gates that keep automatic
  // reporting quiet: the reader pressed a key, which is the whole signal.
  let fileNote = '';
  function note(s, ms = 4000) {
    fileNote = s;
    draw();
    setTimeout(() => { if (fileNote === s) { fileNote = ''; draw(); } }, ms);
  }

  function snapshot() {
    const live = {};
    for (const [name, fn] of watchers) {
      try { live[name] = String(fn()); } catch (e) { live[name] = '!' + (e && e.message); }
    }
    // Any panel that is on screen, measured. A capture that says a card is open
    // and cannot say where it was drawn leaves the geometry question open,
    // which on this class of bug is the question.
    const panels = [];
    try {
      for (const p of document.querySelectorAll('[id$="card"],[id$="-card"],[class*="popover"]')) {
        const cs = getComputedStyle(p);
        if (cs.display === 'none' || cs.visibility === 'hidden') continue;
        const r = p.getBoundingClientRect();
        if (!r.width && !r.height) continue;
        panels.push({ id: p.id || null, cls: String(p.className || '').slice(0, 120),
          pointerEvents: cs.pointerEvents, opacity: cs.opacity,
          rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
          text: (p.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 300) });
      }
    } catch (e) {}
    return {
      // `probeAt` and not `at`: PageReport.collect stamps its own ISO `at` and
      // then spreads this object over it, so a key named `at` here silently
      // replaced a timestamp with a number of seconds and the write failed
      // inside the reporter with `doc.at.slice is not a function`. A capture
      // that cannot be filed because the capture overwrote the filer is the
      // sort of thing this kit exists to stop happening to other people.
      probeId: ID, probe: param('probe'), probeAt: stamp(),
      environment: env(), live, pointer: { x: px, y: py, under: lastUnder },
      panels, trace: trace.slice(),
      ...(nav.on ? { nav: nav.chain() } : {}),
    };
  }

  let filing = false;
  async function file(reason) {
    if (filing) return { ok: false, why: 'already filing' };
    filing = true;
    try { return await fileNow(reason); } finally { filing = false; draw(); }
  }

  async function fileNow(reason) {
    const doc = snapshot();
    doc.reason = reason || 'probe:' + (param('probe') || 'on');
    // FETCHED WHEN THE KEY IS PRESSED, not carried by every adopting page.
    // Filing is the second half of this kit and most loads never reach it, so
    // a page that only ever draws the overlay should not pull the writer.
    // page-report.js loads gh-store.js the same way and for the same reason.
    if (!window.PageReport && window.gh && typeof window.gh.load === 'function') {
      note('fetching the reporter…', 15000);
      try { await window.gh.load('kits/page-report.js'); } catch (e) {}
    }
    if (!window.PageReport) {
      const why = window.gh ? 'kits/page-report.js would not load' : 'no gh on this page';
      note('not filed: ' + why, 8000);
      return { ok: false, why };
    }
    try {
      window.PageReport.watch();
      const res = await window.PageReport.send(doc);
      note(res.ok ? 'filed ' + String(res.path).split('/').pop() : 'not filed: ' + res.why, 8000);
      return res;
    } catch (e) {
      note('not filed: ' + (e && e.message));
      return { ok: false, why: String(e && e.message || e) };
    }
  }

  // ── The keys ─────────────────────────────────────────────────────────────
  //
  // alt+shift, not ctrl+shift: ctrl+shift+P is a private window in one browser
  // and a command palette in another, and a capture key that opens a browser
  // window at the moment of capture is worse than no key. Read off `code`, so
  // a non-QWERTY layout still reaches them.
  // Named rather than inline, because the window installs the SAME handler on
  // itself: whichever of the two has focus, the keys mean the same thing.
  function onKey(ev) {
    if (!ev.altKey || !ev.shiftKey || ev.ctrlKey || ev.metaKey) return;
    if (ev.code === KEY_FILE) { ev.preventDefault(); log('probe:file'); file(); }
    else if (ev.code === KEY_CLEAR) { ev.preventDefault(); trace.length = 0; lastUnder = ''; draw(); }
    else if (ev.code === KEY_WIN) { ev.preventDefault(); winAlive() ? closeWindow() : openWindow(); }
    // The keyboard's half of the way out. The other is the fab's launcher menu,
    // which is the one a phone has, since the overlay may never be tapped.
    else if (ev.code === KEY_OFF) { ev.preventDefault(); stop(); }
    else if (ev.code === KEY_HOLD) {
      ev.preventDefault();
      held = !held;
      if (!held) log('probe:resume'); else draw();
    }
  }

  // ── The rest of the world, worth a line each ─────────────────────────────
  // These are the events panel-tip.js's geometry guards rest on, traced here too so
  // a capture distinguishes "the guard did not fire" from "the event never
  // arrived". Passive and capture-phase, so nothing here is in the page's way.
  function onScroll(ev) {
    const t = ev.target;
    log('win:scroll', t === document ? 'document' : describe(t && t.nodeType === 1 ? t : null));
  }
  const onResize = () => log('win:resize', innerWidth + '×' + innerHeight);
  const onBlur = () => log('win:blur');
  const onFocus = () => log('win:focus');
  const onVis = () => log('win:visibility', document.visibilityState);
  // A page error, in the trace beside the guard decisions rather than only in a
  // console nobody has open on a phone. The run-length collapse means a page
  // erroring every frame is one line with a count, so a storm cannot flood the
  // sixteen lines the overlay draws.
  //
  // Reported 2026-09-10 by a reader whose browser raised a banner over
  // `ResizeObserver loop completed with undelivered notifications`, which is a
  // notice rather than an exception: it has no stack and stops nothing, and it
  // means an observer callback changed layout in a way that left the browser
  // unable to deliver the rest of that frame's notifications. What a capture
  // could not say was whether a resize storm ran with it. Now it can.
  const onErr = (ev) => {
    let m = '';
    try { m = String((ev && (ev.message || (ev.error && ev.error.message))) || ev); } catch (e) { m = '?'; }
    log('page:error', m.slice(0, 120));
  };

  // ── What only the page knows, declared once and adopted whenever we start ─
  //
  // `watch` and `log` are for a page's own state, and a page used to register
  // them itself inside an `if (Probe.on)` at boot. That reads as correct and
  // is not, once the instrument can also be started later: the declaration has
  // already run and gone unheard, so the one surface that could say which of
  // three popups is on screen draws nothing about any of them.
  //
  // So the declaration is unconditional and the adoption is ours. A page sets
  // `window.__probeWatch` whenever it likes, either as a FUNCTION called with
  // this Probe (register watchers, wrap handlers, whatever it needs) or as a
  // plain map of name to reader. It is taken up at arm time or on the next
  // draw after it appears, whichever comes second, so neither side has to know
  // which of the two ran first. A page that never meets a probe pays one
  // assignment.
  let adopted = null;
  function adopt() {
    let decl = null;
    try { decl = window.__probeWatch || null; } catch (e) { return; }
    if (!decl || decl === adopted) return;
    adopted = decl;                       // set first: log() draws, and draw() lands back here
    try {
      if (typeof decl === 'function') { decl(window.Probe); log('probe:adopt', 'page declaration'); return; }
      let n = 0;
      for (const k of Object.keys(decl)) {
        if (typeof decl[k] === 'function') { watchers.set(k, decl[k]); n++; }
      }
      log('probe:adopt', n + ' watcher' + (n === 1 ? '' : 's'));
    } catch (e) { log('probe:adopt', 'threw: ' + (e && e.message)); }
  }

  // ── Arming, and taking it off again ──────────────────────────────────────
  //
  // Every listener goes through `bind`, so stop() removes exactly what start()
  // added. An instrument a reader can turn on from a menu has to come off the
  // same way: one that can only be removed by reloading the page is one they
  // stop reaching for, and a reload is the one thing that loses the trace.
  const bound = [];
  function bind(type, fn, opts) {
    addEventListener(type, fn, opts);
    bound.push([type, fn, opts]);
  }

  const api = {
    on: true,
    id: ID,
    nav,
    log,
    // A live line. The function is called at draw time, so it always reports
    // the page's actual state rather than what was true when it registered.
    watch(name, fn) { watchers.set(name, fn); draw(); return this; },
    unwatch(name) { watchers.delete(name); draw(); return this; },
    file,
    view,
    hold() { held = !held; if (!held) log('probe:resume'); else draw(); return held; },
    clear() { trace.length = 0; lastUnder = ''; draw(); },
    openWindow, closeWindow, host,
    unhost() { return host(null); },
    get hosted() { return !!hostEl; },
    get windowOpen() { return winAlive(); },
    get held() { return held; },
    state: snapshot,
    trace() { return trace.slice(); },
    describe,
    adopt,
    stop,
    arm(opts) { return start(opts); },
  };

  // `opts.host` arms it straight into an element, as host() would after, so
  // the first draw lands there: armed and then hosted, the first frame drew
  // the dark corner overlay and the FAB's Probe tab flashed it.
  function start(opts) {
    if (live) return api;
    live = true;
    const into = opts && opts.host;
    if (into && into.nodeType === 1) hostEl = into;
    prefetchWin();
    prevHook = window.__panelTipProbe;
    window.__panelTipProbe = cardHook;
    bind('pointermove', onMove, { passive: true, capture: true });
    bind('keydown', onKey, true);
    bind('scroll', onScroll, { passive: true, capture: true });
    bind('resize', onResize, { passive: true });
    bind('blur', onBlur, true);
    bind('focus', onFocus, true);
    bind('visibilitychange', onVis);
    bind('error', onErr, true);
    window.Probe = api;
    // The first line is written whether or not there is a body to draw it in
    // yet: a kit loaded from a page's head has no document to render into, and
    // a trace that starts only once the page is parsed loses the boot, which is
    // where a load-order defect lives. `ensure` simply declines until there is
    // a body, and the next draw picks it up.
    log('probe:on', 'id=' + ID + (addressed ? '' : ' armed'));
    adopt();
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', draw, { once: true });
    }
    return api;
  }

  // Off means GONE, not silent. The overlay, its stylesheet, the window, every
  // listener and the card hook all go back, and window.Probe returns to the
  // idle shape, so a page holding a reference keeps working and a second arm
  // starts clean. The set of notes a capture would have carried is not kept:
  // a trace resumed across an off is a trace with a hole in it and no mark.
  function stop() {
    if (!live) return false;
    live = false;
    for (const [type, fn, opts] of bound) {
      try { removeEventListener(type, fn, opts); } catch (e) {}
    }
    bound.length = 0;
    try { window.__panelTipProbe = prevHook; } catch (e) {}
    prevHook = null;
    try { closeWindow(); } catch (e) {}
    if (el) { try { el.remove(); } catch (e) {} el = null; }
    for (const d of new Set([document, hostEl && hostEl.ownerDocument])) {
      try { const st = d && d.getElementById('wt-probe-css'); if (st) st.remove(); } catch (e) {}
    }
    hostEl = null;
    watchers.clear();
    adopted = null;
    trace.length = 0;
    lastUnder = '';
    held = false;
    try { window.__probeArm = false; } catch (e) {}
    window.Probe = idle();
    return true;
  }

  // The address arms it here; a caller arms it through the idle shape's arm().
  // `__probeArm` is read as well, since gh.load caches by path: a second load
  // of this file returns the first one's promise and never re-executes, so a
  // caller that sets the flag and loads gets the flag read on the way in the
  // first time and reaches arm() on the object every time after.
  // A caller that knows where the reading goes sets `__probeArm` to
  // `{ host }` rather than `true`.
  nav.boot();
  const armWith = window.__probeArm;
  if (addressed || armWith === true || (armWith && typeof armWith === 'object')) start(armWith && typeof armWith === 'object' ? armWith : undefined);
  else window.Probe = idle();
})();
