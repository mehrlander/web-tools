// ── browser-perf: is this page making the browser sluggish, and which script does it.
//
// The Traffic page's Browser pill (alpineComponents/traffic-view.js) reads
// what this kit keeps: the slow input events of the page (Event Timing,
// pointer, drag and key events slower than 40 ms), its long animation frames
// (Long Animation Frames, Chrome 123 and later, which name the script and
// function behind each slow frame), and its long tasks where long animation
// frames are not reported. Each entry is stamped with the job running at its
// start (window.__jobs, gh-boot.js) and the view on screen
// (window.__trafficWhere), so a slow frame reads as the lib file, function,
// job and view behind it.
//
// THE COST. Three PerformanceObservers, started when this file loads (the
// app loads it at boot, beside the traffic log; elsewhere the Traffic page
// loads it on first opening, and `buffered` then hands over what the browser
// kept). Each keeps a ring of its newest entries (CAP), and nothing is drawn
// here: the page reads the rings when it draws, never while the tab is
// hidden.
//
// The arithmetic (percentiles, file names, the verdict) is pure, below the
// observers, so it tests without a browser (node/test/browser-perf.test.mjs).
// Attaches window.BrowserPerf.
(function () {
  if (window.BrowserPerf) return;
  const MIN = 60000;
  const CAP = { events: 300, frames: 120, tasks: 200 };
  // Provisional thresholds for the Browser pill's verdict (amber), from the
  // owner's request of 2026-12-16; open to change.
  const THRESHOLDS = { inputP75: 200, frame: 500, window: 5 * MIN, frameWindow: MIN };
  // The events a reader feels as a slow response: a press, a drag, a drop, a
  // key.
  const INPUT = /^(?:pointer|mouse|touch|key|click|dblclick|drag|drop|contextmenu|input|beforeinput)/;

  // ── The pure part ─────────────────────────────────────────────────────
  const pct = (values, p) => {
    const v = (values || []).filter(Number.isFinite).slice().sort((a, b) => a - b);
    if (!v.length) return null;
    return v[Math.min(v.length - 1, Math.ceil(p / 100 * v.length) - 1)];
  };
  // A script address as the repository names it: a lib file, a page, one of
  // the site's own dist/ builds, or the host for anything else.
  function fileOf(url) {
    const s = String(url || '').replace(/[?#].*$/, '');
    if (!s) return '';
    const lib = /(?:^|\/)lib\/(.+\.js)$/.exec(s);
    if (lib) return lib[1];
    const host = /^https?:\/\/([^/]+)/i.exec(s)?.[1];
    const dist = /(?:^|\/)(dist\/[\w-]+\.js)$/.exec(s);
    if (dist && (!host || host === window.location?.host || host === 'mehrlander.github.io')) return dist[1];
    const page = /(?:^|\/)((?:pages|app)\/.+\.html)$/.exec(s);
    if (page) return page[1];
    try { return new URL(s).host || s; } catch (e) { return s.slice(0, 60); }
  }
  // A script as "file · function", with what invoked it (a timer, an event
  // listener, a promise) where no function is named, as for a framework's
  // minified code.
  const scriptLabel = (s) => !s ? '' : [fileOf(s.url), s.fn || s.invoker].filter(Boolean).join(' · ');
  // A frame's busiest script.
  function frameLabel(f) { return scriptLabel(f && f.scripts && f.scripts[0]); }
  // The job running at wall time `t`: the newest whose span holds it.
  function jobAt(jobs, t) {
    let best = null;
    for (const j of jobs || []) {
      if (j && j.t <= t && (j.end == null || j.end >= t) && (!best || j.t > best.t)) best = j;
    }
    return best ? best.name : '';
  }
  // What the Browser pill draws, over the last `THRESHOLDS.window`: input
  // delay (the 75th percentile and the worst, by event duration), the long
  // frames newest first with their scripts, and the verdict.
  function summary(state, now, o = {}) {
    const T = { ...THRESHOLDS, ...o };
    const s = state || {};
    const recent = (a, w) => (a || []).filter(x => now - x.t <= w);
    const ev = recent(s.events, T.window);
    const durs = ev.map(e => e.dur);
    const worstEv = ev.reduce((m, e) => (!m || e.dur > m.dur ? e : m), null);
    const frames = recent(s.frames, T.window).slice().sort((a, b) => b.t - a.t);
    const tasks = recent(s.tasks, T.window).slice().sort((a, b) => b.t - a.t);
    const slow = frames.length ? frames : tasks;
    const lastMin = recent(slow, T.frameWindow);
    const worstMin = lastMin.reduce((m, f) => Math.max(m, f.dur), 0);
    const p75 = pct(durs, 75);
    // Busiest scripts over the window, by their summed time in long frames.
    const byScript = {};
    for (const f of frames) for (const sc of f.scripts || []) {
      const k = scriptLabel(sc) || '(unnamed)';
      const r = byScript[k] ||= { who: k, ms: 0, n: 0 };
      r.ms += sc.dur || 0; r.n++;
    }
    const scripts = Object.values(byScript).sort((a, b) => b.ms - a.ms);
    const reasons = [];
    if (p75 != null && p75 > T.inputP75) reasons.push('input delay p75 ' + p75 + ' ms');
    if (worstMin > T.frame) reasons.push('a ' + worstMin + ' ms frame in the last minute');
    const measured = ev.length || frames.length || tasks.length || s.supported;
    return {
      input: { n: ev.length, p75, worst: worstEv ? worstEv.dur : null, worstName: worstEv ? worstEv.name : '' },
      frames: slow, framesKind: frames.length ? 'frames' : 'tasks',
      worstFrame: slow.reduce((m, f) => Math.max(m, f.dur), 0), worstMin,
      scripts,
      verdict: reasons.length ? { tone: 'warn', text: 'Sluggish: ' + reasons.join(', ') }
        : measured ? { tone: 'ok', text: 'Responsive: nothing over the thresholds in the last ' + Math.round(T.window / MIN) + ' minutes' }
        : { tone: '', text: 'Nothing measured yet' },
    };
  }

  // ── The observers ─────────────────────────────────────────────────────
  const state = { events: [], frames: [], tasks: [], supported: false, kinds: {} };
  const ring = (a, x, cap) => { a.push(x); if (a.length > cap) a.splice(0, a.length - cap); };
  const origin = () => { try { return performance.timeOrigin || (Date.now() - performance.now()); } catch (e) { return Date.now(); } };
  const where = () => { try { return typeof window.__trafficWhere === 'function' ? String(window.__trafficWhere() || '') : ''; } catch (e) { return ''; } };
  const watch = (type, take, extra) => {
    try {
      if (typeof PerformanceObserver === 'undefined' || !(PerformanceObserver.supportedEntryTypes || []).includes(type)) return;
      new PerformanceObserver((list) => { for (const e of list.getEntries()) { try { take(e); } catch (err) {} } })
        .observe({ type, buffered: true, ...(extra || {}) });
      state.kinds[type] = true;
      state.supported = true;
    } catch (e) {}
  };
  watch('event', (e) => {
    if (!INPUT.test(e.name)) return;
    const t = Math.round(origin() + e.startTime);
    ring(state.events, { t, name: e.name, dur: Math.round(e.duration),
      delay: Math.round((e.processingStart || e.startTime) - e.startTime),
      job: jobAt(window.__jobs, t), view: where() }, CAP.events);
  }, { durationThreshold: 40 });
  watch('long-animation-frame', (e) => {
    const t = Math.round(origin() + e.startTime);
    const scripts = (e.scripts || []).map(s => ({ url: s.sourceURL || '', fn: s.sourceFunctionName || '', invoker: s.invoker || '',
      dur: Math.round(s.duration || 0) })).sort((a, b) => b.dur - a.dur).slice(0, 3);
    ring(state.frames, { t, dur: Math.round(e.duration), blocking: Math.round(e.blockingDuration || 0), scripts,
      job: jobAt(window.__jobs, t), view: where() }, CAP.frames);
  });
  watch('longtask', (e) => {
    const t = Math.round(origin() + e.startTime);
    ring(state.tasks, { t, dur: Math.round(e.duration), scripts: [], job: jobAt(window.__jobs, t), view: where() }, CAP.tasks);
  });

  // The JS heap, where Chrome exposes it (performance.memory: approximate,
  // and coarsened by the browser).
  function heap() {
    try {
      const m = performance.memory;
      return m ? { used: m.usedJSHeapSize, total: m.totalJSHeapSize, limit: m.jsHeapSizeLimit } : null;
    } catch (e) { return null; }
  }

  // Each document counts its iframe elements, but not their contents. Walk
  // only those boundaries. Keep numbers and labels, never live documents.
  function elementCounts(root) {
    const frames = [];
    let elementsInFrames = 0, unreadable = 0;
    const count = doc => doc.getElementsByTagName('*').length;
    const elements = count(root);
    function visit(doc, prefix, parentHidden) {
      let i = 0;
      for (const frame of doc.querySelectorAll('iframe')) {
        const path = prefix + (++i);
        const hidden = parentHidden || (frame.checkVisibility
          ? !frame.checkVisibility({ visibilityProperty: true }) : !frame.getClientRects().length);
        let child = null;
        try { child = frame.contentDocument; } catch (e) { /* inaccessible origin */ }
        const label = frame.getAttribute('data-title-tip') || frame.title || frame.getAttribute('aria-label') || child?.title || 'Frame';
        const n = child ? count(child) : null;
        frames.push({ path, label, hidden, elements: n });
        if (!child) { unreadable++; continue; }
        elementsInFrames += n;
        visit(child, path + '.', hidden);
      }
    }
    visit(root, '', false);
    return { elements, elementsInFrames, total: elements + elementsInFrames, unreadable, frames };
  }

  window.BrowserPerf = { THRESHOLDS, CAP, state, pct, fileOf, scriptLabel, frameLabel, jobAt, summary, heap, elementCounts };
})();
