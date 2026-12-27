// load-timing.js: how long a page took to show itself, read from the
// load-timing ledger gh-boot.js keeps (window.__loadTiming), and folded into
// the browser's traffic stores and a daily digest. Time only: the requests a
// load made are the traffic ledger's (kits/traffic.js), never this kit's.
//
// Three readings, each in milliseconds from navigation start unless said:
//
//   nav     the document's own milestones from the navigation entry: its
//           first byte (ttfb), DOMContentLoaded (dcl) and the load event.
//   paint   first-contentful-paint (fcp) and, in Chrome and Edge,
//           largest-contentful-paint (lcp).
//   views   each view drawn, as gh-boot records it: a COLD row is the view
//           the page opened on, timed from navigation start; a WARM row is a
//           view switched to inside the page, timed from the switch. Kind
//           'drawn' is the pane on screen, before its files are read, and
//           'content' its first content, kept apart by outcome: 'content',
//           'empty' or 'failed'. Files from before 2026-12-27 have 'drawn' alone.
//           A tab, the ring or a file opened is a warm row with content alone,
//           named 'map: tests', 'floor: new', 'sidebar: data', 'ring', 'file'.
//   frames  what a framed page handed up (gh-boot, "Framed pages"): its
//           paints, timed from the FRAME's own navigation start, and any
//           view it marked drawn, each tagged with the frame's name.
//
// A reading taken while the tab was hidden is not a load time (the browser
// defers painting a background tab), so every fold here leaves it out and
// counts how many it left. So is one over five minutes (MOST_MS): gh-boot.js says
// which those are ("The load-timing ledger") and marks its own rows; a page row is
// marked here. The days filed before it did have both kinds, well apart: waits of
// under a minute, and pages nobody saw for most of an hour.
//
// A summary is a STAT: { n, sum, max, h }, where h counts readings by
// BUCKETS (ms upper edges, the last open). n, sum and max give a mean and a
// worst; h gives a percentile to the bucket, which is as fine as a phone's
// own variance makes worth keeping, and keeps a month of bins small.
//
// The digest also carries the day's failures and its slowest page loads and
// openings, which gh-boot.js keeps as they happen (window.__keptDays).
//
// Pure functions over plain objects, plus read() for a live page. Attaches
// window.LoadTiming. Loading this file starts nothing: kits/traffic-log.js
// keeps the stores and files the digest.
(function () {
  const BUCKETS = [250, 500, 1000, 2000, 4000, 8000];
  const MOST_MS = 300000;
  const PAINTS = { 'first-contentful-paint': 'fcp', 'largest-contentful-paint': 'lcp' };

  const stat = () => ({ n: 0, sum: 0, max: 0, h: new Array(BUCKETS.length + 1).fill(0) });
  function addStat(s, ms) {
    if (typeof ms !== 'number' || !isFinite(ms) || ms < 0) return s;
    s.n++; s.sum += ms; s.max = Math.max(s.max, ms);
    let i = BUCKETS.findIndex((b) => ms < b);
    if (i < 0) i = BUCKETS.length;
    s.h[i] = (s.h[i] || 0) + 1;
    return s;
  }
  function mergeStat(into, s) {
    if (!s) return into;
    into.n += s.n || 0; into.sum += s.sum || 0; into.max = Math.max(into.max, s.max || 0);
    (s.h || []).forEach((c, i) => { into.h[i] = (into.h[i] || 0) + (c || 0); });
    return into;
  }
  // The bucket edge at or under which a share `q` of the readings fall: an
  // upper bound, never a measured value. The open last bucket answers with
  // the stat's max.
  function quantile(s, q) {
    if (!s || !s.n) return null;
    const want = Math.ceil(s.n * q);
    let seen = 0;
    for (let i = 0; i < s.h.length; i++) {
      seen += s.h[i] || 0;
      if (seen >= want) return i < BUCKETS.length ? BUCKETS[i] : s.max;
    }
    return s.max;
  }
  // A stat as a reader takes it: count, mean, the 50th and 90th percentile
  // bounds, and the worst.
  const brief = (s) => s && s.n ? { n: s.n, mean: Math.round(s.sum / s.n), p50: quantile(s, 0.5), p90: quantile(s, 0.9), max: s.max } : null;

  // ── The live read ─────────────────────────────────────────────────────────
  // This page's milestones, paints and drawn views, off the navigation entry
  // and gh-boot's ledger. `lt` and `nav` are for the suite.
  function read(lt = (typeof window !== 'undefined' && window.__loadTiming) || null, nav = null) {
    if (!nav) { try { nav = performance.getEntriesByType('navigation')[0] || null; } catch (e) { nav = null; } }
    const r = (v) => (typeof v === 'number' && v > 0 ? Math.round(v) : null);
    const paint = {};
    for (const [name, key] of Object.entries(PAINTS)) paint[key] = r(lt?.paint?.[name]);
    return {
      nav: nav ? { ttfb: r(nav.responseStart), dcl: r(nav.domContentLoadedEventEnd), load: r(nav.loadEventEnd), type: nav.type || '' } : null,
      paint,
      hidden: lt?.hidden ?? null,
      views: (lt?.views || []).map((v) => ({ ...v })),
    };
  }

  // ── Into the traffic stores ───────────────────────────────────────────────
  // The rows a fold takes: a page row (its paints, once per page load) and
  // view rows. Each carries `t`, the wall time it happened, so it bins where
  // a call made then would. `origin` is performance.timeOrigin.
  function rows(reading, origin, o = {}) {
    const out = [];
    if (o.page && reading.paint && reading.paint.fcp != null) {
      out.push({ page: true, t: origin + reading.paint.fcp, fcp: reading.paint.fcp, lcp: reading.paint.lcp,
                 hidden: reading.paint.fcp > MOST_MS || (reading.hidden != null && reading.hidden <= (reading.paint.lcp ?? reading.paint.fcp)) });
    }
    // A frame's rows carry their own wall time; this page's are placed on
    // its clock.
    for (const v of reading.views || []) if (!(v.n <= (o.after || 0))) out.push(v.t != null ? { ...v } : { ...v, t: origin + v.at });
    return out;
  }

  // Adds rows to a store of bins (kits/traffic.js's quarters or hours),
  // under each bin's `load`: { paint: { fcp, lcp }, <kind>: { cold, warm:
  // { <view>: stat } }, frames: { <frame>: { fcp, lcp } }, hidden }. A
  // frame's drawn view is keyed `<frame> · <view>`. `o` is addBins's: step, offset, and `bin`,
  // the store's empty bin (Traffic.emptyBin), so a bin this makes is one the
  // pane can draw. `o.key` replaces Traffic.binKey, for the suite.
  function addTiming(bins, list, o = {}) {
    const key = o.key || ((t) => window.Traffic.binKey(t, o.step, o.offset));
    const empty = o.bin || (() => ({}));
    for (const r of list || []) {
      const b = bins[key(r.t)] ||= empty();
      const L = b.load ||= { paint: {}, hidden: 0 };
      if (r.hidden) { L.hidden = (L.hidden || 0) + 1; continue; }
      if (r.page) {
        const P = r.frame ? ((L.frames ||= {})[r.frame] ||= {}) : L.paint;
        addStat(P.fcp ||= stat(), r.fcp);
        if (r.lcp != null) addStat(P.lcp ||= stat(), r.lcp);
        continue;
      }
      const k = L[r.outcome || r.kind || 'drawn'] ||= { cold: {}, warm: {} };
      const side = k[r.cold ? 'cold' : 'warm'];
      addStat(side[r.frame ? r.frame + ' · ' + r.view : r.view] ||= stat(), r.ms);
    }
    return bins;
  }

  // ── The daily digest ──────────────────────────────────────────────────────
  // One day of a store (its bins keyed by local time, as Traffic.binKey
  // writes them) folded to one small record: each paint and each view's
  // cold and warm times as a brief, with the stats kept so days can be
  // added up later. `kept` is what the browser kept of that day besides
  // (gh-boot.js, "What is kept past the page"): its failures, with how many
  // more were met than it lists, and its slowest page loads and openings. Null
  // when the day holds neither.
  function digest(bins, day, kept = null) {
    const paint = {}, kinds = {}, frames = {};
    let hidden = 0, any = false;
    for (const [k, b] of Object.entries(bins || {})) {
      if (!k.startsWith(day) || !b || !b.load) continue;
      any = true;
      const L = b.load;
      hidden += L.hidden || 0;
      for (const [p, s] of Object.entries(L.paint || {})) mergeStat(paint[p] ||= stat(), s);
      for (const [f, ps] of Object.entries(L.frames || {})) {
        for (const [p, s] of Object.entries(ps || {})) mergeStat((frames[f] ||= {})[p] ||= stat(), s);
      }
      for (const [kind, sides] of Object.entries(L)) {
        if (kind === 'paint' || kind === 'hidden' || kind === 'frames') continue;
        for (const side of ['cold', 'warm']) {
          for (const [view, s] of Object.entries(sides[side] || {})) {
            const v = ((kinds[kind] ||= {})[view] ||= {});
            mergeStat(v[side] ||= stat(), s);
          }
        }
      }
    }
    if (!any && !kept) return null;
    const { failures = [], leftOut = 0, loads = [], openings = [] } = kept || {};
    const withBrief = (byName) => Object.fromEntries(Object.entries(byName).map(([k, s]) => [k, { ...brief(s), stat: s }]));
    const views = {};
    for (const [kind, byView] of Object.entries(kinds)) {
      views[kind] = {};
      for (const [view, sides] of Object.entries(byView)) {
        views[kind][view] = Object.fromEntries(Object.entries(sides).map(([side, s]) => [side, { ...brief(s), stat: s }]));
      }
    }
    return {
      day, buckets: BUCKETS,
      paint: withBrief(paint),
      frames: Object.fromEntries(Object.entries(frames).map(([f, ps]) => [f, withBrief(ps)])),
      views, hidden, failures, leftOut, loads, openings,
    };
  }

  window.LoadTiming = {
    BUCKETS, PAINTS, MOST_MS, stat, addStat, mergeStat, quantile, brief,
    read, rows, addTiming, digest,
  };
})();
