// kits/console.js — console retention + filter + subscribe layer.
//
// gh-api.js already hooks console.{log,warn,error,info} at module top to
// push pre-stringified lines onto window.__consoleLogs (it stays minimal
// because it is the loader's root; see docs/loader.md). This
// kit layers ON TOP of that hook — it never touches gh-api.js — adding:
//
//   console.history              live array of retained entries
//   console.subscribe(fn)        replays existing history, then streams new
//                                entries; returns an unsubscribe fn. A
//                                clear() delivers a sentinel { clear: true }.
//   console.filter({level,text}) query helper over history
//   console.clear()              also clears retained history + signals subs
//   window.consoleKit            { history, subscribe, filter, cap, truncated,
//                                resizeObservers }
//   ResizeObserver loop notices  carry the observers whose callbacks ran that
//                                frame (see "ResizeObserver attribution")
//
// History keeps the newest 1000 entries (consoleKit.cap). Each entry dropped
// past the cap adds one to consoleKit.truncated; clear() resets it to 0.
//
// Each entry keeps BOTH a structured snapshot of the original args (so a
// renderer can show a JSON tree / table) AND the pre-joined text msg (for
// copy + a no-structure fallback). Live object refs are never retained —
// they mutate after the log call — so args are snapshotted via
// structuredClone, with a JSON-safe fallback, then null if neither works.
//
// Why extend the native console instead of a separate `journal` global?
// Callers keep writing plain console.log(); retention is invisible and
// nothing in the codebase learns a new API. It's the same additive tactic
// console/base.js uses for its formatting helpers (style/box/see) — the two
// are orthogonal and coexist (this kit touches log/info/warn/error/debug/
// table/clear; base.js adds style/box/see/help/env).

(() => {
  if (window.consoleKit) return; // idempotent — gh.load re-executes files

  const CAP = 1000;
  const history = [];
  const subs = new Set();
  let truncated = 0;

  const snapshot = args => {
    try { return structuredClone(args); }
    catch (e) {
      try { return JSON.parse(JSON.stringify(args)); }
      catch (e2) { return null; }
    }
  };

  const stringify = args => args.map(a => {
    try { return (a !== null && typeof a === 'object') ? JSON.stringify(a) : String(a); }
    catch (e) { return String(a); }
  }).join(' ');

  const emit = entry => { for (const fn of [...subs]) { try { fn(entry); } catch (e) {} } };

  const record = (level, args, extra) => {
    const entry = { level, args: snapshot(args), msg: stringify(args), time: Date.now(), ...extra };
    history.push(entry);
    if (history.length > CAP) { history.shift(); truncated++; }
    emit(entry);
    return entry;
  };

  // Wrap whatever console.<level> currently is (gh-api's hook if present,
  // else native). Record the structured entry, then delegate downstream so
  // __consoleLogs / native output stay intact.
  ['log', 'info', 'warn', 'error', 'debug'].forEach(level => {
    const downstream = console[level] || console.log;
    console[level] = (...args) => { record(level, args); return downstream.apply(console, args); };
  });

  const downstreamTable = console.table || console.log;
  console.table = (data, columns) => {
    const args = columns === undefined ? [data] : [data, columns];
    record('table', args, { kind: 'table', table: { data, columns } });
    return downstreamTable.apply(console, args);
  };

  // ── ResizeObserver attribution ────────────────────────────────────────────
  // `ResizeObserver loop completed with undelivered notifications` arrives as
  // a window error event with no stack, so the line alone cannot say which of
  // the app's observers wrote layout inside what it measures. This wrap gives
  // each observer an identity at construction (the first stack frame outside
  // this kit, the callback's opening source, and later its first target) and
  // counts which callbacks ran since the last animation frame. When the notice
  // arrives, those callbacks are appended to its line; a count above 1 means
  // the callback was redelivered within the frame, the usual mark of a write
  // that feeds back into its own measurement. One frame later a second line
  // names the observers that received the deferred notifications.
  //
  // Observers keep native behavior: the wrapper constructs a native observer
  // around a forwarding callback and returns it, so prototype, instanceof and
  // `this` are unchanged. Cost: one Error().stack per construction (observers
  // are made at component init, not per frame) and one Map write per callback.
  //
  // The wrap sees only observers constructed after this kit runs. It is the
  // last BOOT entry in gh-boot.js, ahead of the FAB and Alpine, and every
  // `new ResizeObserver` in lib/ and app/ sits inside a component or kit
  // function, so in the app the wrap precedes all of them. Stack frames name a
  // file only where the loader tags it (gh-api.js appends `//# sourceURL=`);
  // the callback source names the observer where a frame cannot.
  const roAttribution = (() => {
    const Native = window.ResizeObserver;
    if (typeof Native !== 'function' || Native.__consoleKit) return null;
    const here = /kits\/console\.js|alpine-bundle\.js|alpinejs/; // frames that never name the caller
    // A loaded file runs as a `new Function` body, which some engines number
    // from the function's own header lines (Chromium adds 2). Measure the
    // offset once on a one-line probe rather than assume an engine.
    let shift = 0;
    try {
      const m = String(new Function('return new Error().stack\n//# sourceURL=console-kit-probe.js')()).match(/console-kit-probe\.js:(\d+)/);
      if (m) shift = +m[1] - 1;
    } catch (e) {}
    // A stack line's location: inside the last parentheses (V8), after the
    // first `@` (SpiderMonkey, JavaScriptCore), or after `at ` (V8, anonymous).
    const locOf = l => {
      const t = l.trim(), p = t.lastIndexOf('(');
      if (p >= 0) return t.slice(p + 1).replace(/\)$/, '');
      if (t.startsWith('at ')) return t.slice(3);
      const at = t.indexOf('@');
      return at >= 0 ? t.slice(at + 1) : t;
    };
    const siteOf = () => {
      for (const l of String(new Error().stack || '').split('\n')) {
        if (here.test(l)) continue;
        const m = locOf(l).match(/^(.+?\.(?:m?js|html?))(?:\?[^:]*)?:(\d+)(?::\d+)?$/);
        if (!m) continue;
        // A scheme means a real script URL, numbered as written; a bare path
        // is a loaded file named by its sourceURL, numbered from the header.
        if (/^[a-z][\w+.-]*:/i.test(m[1])) return m[1].replace(/^[^:]+:\/\/[^/]*\//, '').replace(/^.*?\/(?=(?:lib|app|pages)\/)/, '') + ':' + m[2];
        return m[1] + ':' + Math.max(1, m[2] - shift);
      }
      return '';
    };
    const srcOf = cb => {
      try { return String(cb).replace(/\s+/g, ' ').slice(0, 60); } catch (e) { return '?'; }
    };
    const describe = info => {
      const el = info.target && info.target.deref ? info.target.deref() : info.target;
      let where = '';
      if (el && el.nodeType === 1) {
        const cls = typeof el.className === 'string' ? el.className.trim().split(/\s+/)[0] : '';
        const host = el.closest && el.closest('[x-data]');
        const comp = host ? (host.getAttribute('x-data').match(/^\s*([A-Za-z_$][\w$]*)/) || [])[1] : '';
        where = ' on ' + el.tagName.toLowerCase() + (el.id ? '#' + el.id : cls ? '.' + cls : '') + (comp ? ' in ' + comp : '');
      }
      return (info.site || 'site?') + where + ' {' + info.src + '}';
    };
    const made = [];    // the newest 200 observers' identities, for consoleKit.resizeObservers()
    let frame = null;   // Map info -> callback count since the last frame boundary
    let pending = 0;    // frames left before the deferred-delivery report
    let scheduled = false;
    const tick = () => { if (!scheduled) { scheduled = true; requestAnimationFrame(boundary); } };
    const boundary = () => {
      scheduled = false;
      const ran = frame;
      frame = null;
      if (pending && --pending === 0) {
        const late = ran ? [...ran.keys()].map(describe) : [];
        record('warn', ['ResizeObserver deferred notifications went to: ' + (late.join(' · ') || 'no observer')], { resizeObserver: true });
      }
      if (pending) tick();
    };
    function ResizeObserver(cb) {
      if (!new.target) return Native(cb);  // let the native TypeError speak
      const info = { site: siteOf(), src: srcOf(cb), target: null };
      made.push(info);
      if (made.length > 200) made.shift();
      const ro = new Native(function (entries, obs) {
        if (!frame) { frame = new Map(); tick(); }
        frame.set(info, (frame.get(info) || 0) + 1);
        return cb.call(this, entries, obs);
      });
      const observe = ro.observe;
      ro.observe = function (target, opts) {
        if (!info.target && target) info.target = typeof WeakRef === 'function' ? new WeakRef(target) : target;
        return observe.call(this, target, opts);
      };
      return ro;
    }
    ResizeObserver.prototype = Native.prototype;
    ResizeObserver.__consoleKit = true;
    window.ResizeObserver = ResizeObserver;
    return {
      list: () => made.map(describe),
      // The suffix for the loop notice's line, and arms the next-frame report.
      notice() {
        const ran = frame ? [...frame].map(([info, n]) => describe(info) + (n > 1 ? ' ×' + n : '')) : [];
        if (!pending) pending = 2;
        tick();
        return ran.length ? ' · callbacks this frame: ' + ran.join(' · ') : ' · no wrapped callback ran this frame';
      }
    };
  })();
  const RO_LOOP = /ResizeObserver loop/;

  // Uncaught errors / rejections don't pass through console.error, so retain
  // them here directly (gh-api keeps its own copy in __consoleLogs).
  window.addEventListener('error', e => {
    let msg = e.message || String(e);
    if (roAttribution && RO_LOOP.test(msg)) { try { msg += roAttribution.notice(); } catch (err) {} }
    record('error', [msg], { uncaught: true });
  });
  window.addEventListener('unhandledrejection', e => {
    const r = e.reason;
    record('error', ['Unhandled rejection: ' + ((r && (r.message || r.stack)) || String(r))], { uncaught: true });
  });

  const origClear = console.clear ? console.clear.bind(console) : null;
  console.clear = () => {
    history.length = 0;
    truncated = 0;
    emit({ clear: true });
    if (origClear) origClear();
  };

  console.subscribe = fn => {
    if (typeof fn !== 'function') throw new Error('console.subscribe(fn) requires a function');
    for (const e of history) { try { fn(e); } catch (err) {} }
    subs.add(fn);
    return () => subs.delete(fn);
  };

  console.filter = ({ level, text } = {}) => {
    const t = text ? text.toLowerCase() : '';
    return history.filter(e =>
      (!level || e.level === level) &&
      (!t || (e.msg || '').toLowerCase().includes(t)));
  };

  Object.defineProperty(console, 'history', { get: () => history, configurable: true });

  window.consoleKit = {
    history,
    subscribe: console.subscribe,
    filter: console.filter,
    cap: CAP,
    // Identities of the newest 200 ResizeObservers made since this kit ran.
    resizeObservers: () => (roAttribution ? roAttribution.list() : []),
    get truncated() { return truncated; }
  };
})();
