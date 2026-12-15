// ── traffic-log: the app writes down what its calls did worth reading ──────
//
// The Traffic pane shows one open page's calls, and only to the person looking
// at it, and only until a reload. The question it was built for (is the app
// making calls it does not need, or pulling data nobody reads) needs the record
// where a session can read it, across tabs and devices and days. So the app
// files it: a JSON file per finding window in web-tools-private's logs/traffic/,
// committed through the viewer's own token, the channel kits/page-report.js
// already uses for logs/page/.
//
// IT WRITES WHAT IS OF INTEREST, NOT A SCHEDULE. Every five minutes, and when
// the tab is hidden, it reads the calls the window held and asks
// Traffic.trafficFindings for what stands out: a call repeated, calls made while
// the tab was hidden, a failure, a large download, a heavy window, or the
// token's calls falling fast. A window with none of those writes nothing. A
// finding filed within the hour on this device is left out, so a steady poll
// is filed once an hour with its rate rather than every five minutes.
//
// WHAT IT NEVER WRITES: the token or any header. URLs name private repos and
// paths, which is why the log lives in the private repo.
//
// Its own writes are calls too. They run as the job "Traffic log", so the
// Traffic pane lists them, and a window leaves them out of its findings.
//
// Off for good with TrafficLog.disable(), or for one load with ?report=off, the
// switch page reports honor.
//
// LOAD TIMING RIDES THE SAME CHANNEL (kits/load-timing.js). The minute's add
// to the stores also adds this tab's paints and drawn views, under each bin's
// `load`, so the last month of load times sits beside the last month of calls.
// Once a day a browser files the day before as one small digest to
// logs/load-timing/<day>/<browser>.json: paint and per-view times as counts,
// means and percentile bounds, never a URL. <browser> is a random name this
// browser keeps (loadTiming:browser), so a day has one file per browser.
//
// IT ALSO KEEPS THE LAST MONTH, in this browser only. Every minute, and when
// the tab is hidden or closed, each app tab adds its own calls since it last
// did to two stores in localStorage (Traffic.addBins), which outlive a reload
// and add up every app tab in the browser: quarter hours for the pane's 24
// hours, and hours for its 7 and 30 days. Each keeps only as far back as the
// longest range it serves (Traffic.RANGES), so the options the pane offers are
// the record's extent. The stores are local and write nothing to a repo, so
// the off switch above leaves them running.
//
// Started by the app (app/index.html); loading this file starts nothing.
// Attaches window.TrafficLog.
(function () {
  const CFG = { repo: 'mehrlander/web-tools-private', dir: 'logs/traffic', everyMs: 5 * 60000, quietMs: 60 * 60000 };
  const OFF_KEY = 'trafficLog:off';
  const SEEN_KEY = 'trafficLog:seen';
  const get = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const set = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
  const drop = (k) => { try { localStorage.removeItem(k); } catch (e) {} };
  const off = () => get(OFF_KEY) === '1' || /[?&]report=off\b/.test(location.search);
  const own = (e) => /\/contents\/logs\/(traffic|load-timing)\//.test(String(e.url || ''));
  const tab = Math.random().toString(36).slice(2, 8);

  // The signatures filed lately on this device, with when.
  const seen = () => { try { return JSON.parse(get(SEEN_KEY) || '{}'); } catch (e) { return {}; } };
  function remember(sigs, now) {
    const s = seen();
    for (const k of Object.keys(s)) if (now - s[k] >= CFG.quietMs) delete s[k];
    for (const sig of sigs) s[sig] = now;
    set(SEEN_KEY, JSON.stringify(s));
  }

  // Where the last window ended: the ledger's running call number, the clock,
  // and the token's remaining calls with the hour they count against.
  let last = { n: 0, calls: 0, at: Date.now(), rate: null, reset: null };
  let checking = false, lastCheck = 0, timer = null;

  // As page reports ask it: gh-auth fills the instance's token only when a
  // request is about to be made, so the saved token is the answer before that.
  function token(gh) {
    return gh.token || window.ghAuth?.resolve() || '';
  }
  function jobName(id) {
    const j = (window.__jobs || []).find(x => x.id === id);
    return j ? j.name : 'job ' + id;
  }
  // A framed page's call (gh-boot, "Framed pages") is owned by its frame,
  // with the frame's job by name where it ran in one.
  const owner = (e) => e.frame ? 'frame ' + e.frame + (e.jobName ? ' · ' + e.jobName : '')
    : e.job != null ? jobName(e.job) : e.where ? 'view ' + e.where : 'page load';
  const tz = () => new Date().getTimezoneOffset();

  // The last month, as above: this tab's calls since it last added them, into
  // each of the browser's stores. Returns the stores by name, as RANGES
  // name them.
  const STORES = { quarters: { key: 'traffic:quarters', step: 15 }, hours: { key: 'traffic:hours', step: 60 } };
  let storedN = 0, timedN = 0, pageTimed = false;
  // This tab's load timing since it last added it: its page row once, when
  // the first contentful paint is known, and each view drawn since.
  function timingRows() {
    const L = window.LoadTiming;
    if (!L || !window.__loadTiming) return [];
    const reading = L.read();
    const origin = performance.timeOrigin || (Date.now() - performance.now());
    const out = L.rows(reading, origin, { page: !pageTimed, after: timedN });
    if (out.some((r) => r.page)) pageTimed = true;
    timedN = out.reduce((m, r) => (r.page ? m : Math.max(m, r.n)), timedN);
    return out;
  }
  function stores() {
    const T = window.Traffic, out = {};
    for (const [name, s] of Object.entries(STORES)) {
      try { out[name] = JSON.parse(get(s.key) || '{}') || {}; } catch (e) { out[name] = {}; }
    }
    if (!T) return out;
    const rows = (window.__traffic || []).filter(e => e.n > storedN);
    const timed = timingRows();
    if (!rows.length && !timed.length) return out;
    storedN = rows.reduce((m, e) => Math.max(m, e.n), storedN);
    for (const [name, s] of Object.entries(STORES)) {
      T.addBins(out[name], rows, { step: s.step, offset: tz(), owner });
      if (timed.length) window.LoadTiming.addTiming(out[name], timed, { step: s.step, offset: tz(), bin: T.emptyBin });
      T.pruneBins(out[name], Date.now(), { step: s.step, offset: tz(), keep: T.keepFor(name) });
      set(s.key, JSON.stringify(out[name]));
    }
    return out;
  }

  async function check(why = 'timer') {
    const T = window.Traffic;
    if (checking || off() || !T || typeof GH !== 'function') return { ok: false, why: 'not running' };
    checking = true;
    lastCheck = Date.now();
    try {
      const now = Date.now();
      const totals = window.__trafficTotals || {};
      const rows = (window.__traffic || []).filter(e => e.n > last.n && !own(e));
      const rate = window.__trafficRate;
      const reset = window.__trafficRateReset || null;
      const findings = T.trafficFindings(rows, {
        owner,
        rate: { from: reset === last.reset ? last.rate : null, to: rate },
      });
      const win = { from: new Date(last.at).toISOString(), to: new Date(now).toISOString(),
                    calls: (totals.calls || 0) - last.calls, held: rows.length,
                    wire: rows.reduce((n, e) => n + (typeof e.wire === 'number' ? e.wire : 0), 0),
                    sent: rows.reduce((n, e) => n + (typeof e.sent === 'number' ? e.sent : 0), 0),
                    hidden: rows.filter(e => e.hidden).length };
      const views = [...new Set(rows.map(e => e.where).filter(Boolean))];
      last = { n: totals.calls || last.n, calls: totals.calls || 0, at: now, rate, reset };

      const s = seen();
      const fresh = findings.filter(f => !(s[f.sig] && now - s[f.sig] < CFG.quietMs));
      if (!fresh.length) return (TrafficLog.last = { ok: false, why: 'nothing new', at: now });
      const gh = new GH({ repo: CFG.repo, ref: '' });
      if (!token(gh)) return (TrafficLog.last = { ok: false, why: 'no token', at: now });

      // The memory the page holds as it writes: the JS heap (Chrome alone
      // reports it) and the elements on the page.
      let heap = null;
      try { if (performance.memory) heap = performance.memory.usedJSHeapSize; } catch (e) {}
      const doc = {
        v: 1, at: new Date(now).toISOString(), tab, why,
        page: location.pathname + location.search,
        // The browser that filed it: its kind ("iPhone Safari") and the
        // reader's own name for it from the Here view, if they gave one.
        browser: window.BrowserKind ? window.BrowserKind.kind() : null,
        browserNote: (window.BrowserKind && window.BrowserKind.note()) || null,
        device: (() => { try { return matchMedia('(pointer: coarse)').matches ? 'touch' : 'pointer'; } catch (e) { return null; } })(),
        openMin: Math.round((now - (performance.timeOrigin || now)) / 60000),
        window: win, views,
        rate: {
          remaining: rate ?? null,
          used: window.__trafficRateUsed ?? null,
          resource: window.__trafficRateResource ?? null,
        },
        memory: { heap, elements: document.getElementsByTagName('*').length },
        findings: fresh,
      };
      const stamp = doc.at.slice(11, 19).replace(/:/g, '');
      const path = `${CFG.dir}/${doc.at.slice(0, 10)}/${stamp}-${tab}.json`;
      // Remembered before the write, as page reports learned to: two triggers
      // racing would otherwise both pass the quiet check and file twice.
      remember(fresh.map(f => f.sig), now);
      const write = () => gh.save(path, doc, 'Log tab traffic (logs/traffic)');
      await (window.__job ? window.__job('Traffic log', { cause: 'timer' }, write) : write());
      return (TrafficLog.last = { ok: true, path, findings: fresh.length, at: now });
    } catch (e) {
      return (TrafficLog.last = { ok: false, why: String(e && e.message || e).slice(0, 200), at: Date.now() });
    } finally {
      checking = false;
    }
  }

  // The daily load-timing digest, above: each day of the last week this
  // browser has not filed and its hours store holds timing for, one file a
  // day. The day is marked filed before its write, as check() remembers its
  // findings, and unmarked if the write fails.
  const TIMING = { dir: 'logs/load-timing', filedKey: 'loadTiming:filed', browserKey: 'loadTiming:browser', days: 7 };
  const pad = (n) => String(n).padStart(2, '0');
  const localDay = (t) => { const d = new Date(t); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  function browserName() {
    let b = get(TIMING.browserKey);
    if (!b) { b = Math.random().toString(36).slice(2, 10); set(TIMING.browserKey, b); }
    return b;
  }
  async function fileTiming(why = 'timer') {
    const L = window.LoadTiming;
    if (!L || off() || typeof GH !== 'function') return { ok: false, why: 'not running' };
    const now = Date.now(), filed = get(TIMING.filedKey) || '';
    const days = [];
    for (let i = TIMING.days; i >= 1; i--) { const d = localDay(now - i * 86400000); if (d > filed) days.push(d); }
    if (!days.length) return { ok: false, why: 'filed' };
    const hours = stores().hours || {};
    const due = days.map((day) => L.digest(hours, day)).filter(Boolean);
    if (!due.length) { set(TIMING.filedKey, days[days.length - 1]); return { ok: false, why: 'no timing' }; }
    const gh = new GH({ repo: CFG.repo, ref: '' });
    if (!token(gh)) return { ok: false, why: 'no token' };
    set(TIMING.filedKey, days[days.length - 1]);
    const paths = [];
    try {
      for (const d of due) {
        const doc = {
          v: 1, at: new Date().toISOString(), why, browserId: browserName(),
          browser: window.BrowserKind ? window.BrowserKind.kind() : null,
          browserNote: (window.BrowserKind && window.BrowserKind.note()) || null,
          device: (() => { try { return matchMedia('(pointer: coarse)').matches ? 'touch' : 'pointer'; } catch (e) { return null; } })(),
          offset: tz(), ...d,
        };
        const path = `${TIMING.dir}/${d.day}/${doc.browserId}.json`;
        const write = () => gh.save(path, doc, 'Log load timing (logs/load-timing)');
        await (window.__job ? window.__job('Load timing log', { cause: 'timer' }, write) : write());
        paths.push(path);
      }
      return (TrafficLog.lastTiming = { ok: true, paths, at: now });
    } catch (e) {
      // Unfiled from the first day that did not land, so the next try picks it up.
      const missed = due[paths.length];
      if (missed) set(TIMING.filedKey, localDay(Date.parse(missed.day + 'T12:00:00') - 86400000));
      return (TrafficLog.lastTiming = { ok: false, why: String(e && e.message || e).slice(0, 200), paths, at: now });
    }
  }


  // ── The user's counter, once a minute ───────────────────────────────────
  // Traffic.counterBins says what the store holds and why. Each app tab adds
  // its own core calls to `mine` by minute; one sample a minute serves every
  // tab, since a tab samples only when no tab has in the last 50 seconds. The
  // sample is GET /rate_limit, which GitHub does not count against the limit
  // and which the ledger records like any other call. A response's own
  // headers would save that call, but a row does not keep its window's reset,
  // and a sample matched to the wrong window reads as a false burst.
  const COUNTER = { key: 'traffic:counter', keepMs: 24 * 3600000, everyMs: 50000 };
  let counterN = 0, counting = false;
  const counterStore = () => { try { return JSON.parse(get(COUNTER.key) || '{}') || {}; } catch (e) { return {}; } };
  async function counter() {
    const T = window.Traffic;
    if (counting || !T || !T.counterKey) return;
    counting = true;
    try {
      const now = Date.now();
      let sample = null;
      const latestAt = (c) => Object.values(c).reduce((m, v) => Math.max(m, v.at || 0), 0);
      if (now - latestAt(counterStore()) >= COUNTER.everyMs) {
        if (!off()) {
          const tok = window.ghAuth?.resolve() || window.TOKEN || '';
          if (tok) {
            try {
              const r = await fetch('https://api.github.com/rate_limit', { cache: 'no-store', headers: { Authorization: 'token ' + tok } });
              if (r.ok) { const c = (await r.json()).resources.core; sample = { used: c.used, limit: c.limit, reset: c.reset, at: Date.now() }; }
            } catch (e) {}
          }
        }
      }
      // Read, add and write in one turn, after the await, so another tab's
      // write in between is kept.
      const c = counterStore();
      const rows = window.__traffic || [];
      for (const e of rows) {
        if (!(e.n > counterN)) continue;
        if (!e.status && !e.error) break;
        counterN = e.n;
        if (!T.isCoreCall(e)) continue;
        const k = T.counterKey(e.t);
        (c[k] ||= {}).mine = (c[k].mine || 0) + 1;
      }
      if (sample) { const k = T.counterKey(sample.at); c[k] = { ...(c[k] || {}), ...sample }; }
      const oldest = T.counterKey(Date.now() - COUNTER.keepMs);
      for (const k of Object.keys(c)) if (k < oldest) delete c[k];
      set(COUNTER.key, JSON.stringify(c));
    } finally {
      counting = false;
    }
  }

  const TrafficLog = {
    last: null,
    lastTiming: null,
    start() {
      if (timer) return this;
      timer = setInterval(() => { check('timer'); fileTiming('timer'); }, CFG.everyMs);
      setInterval(stores, 60000);
      // The counter is read about two seconds into each minute, so a rise
      // between two readings is one clock minute's spending
      // (Traffic.counterBins), plus once soon after load.
      setTimeout(counter, 3000);
      setTimeout(() => { counter(); setInterval(counter, 60000); }, 62000 - Date.now() % 60000);
      setTimeout(() => fileTiming('start'), 30000);
      // A tab going to the background is the moment its record is most
      // likely to matter and least likely to be looked at; a minute's floor
      // keeps flipping between tabs from checking on every flip. Its calls go
      // to the stores then too, and as the tab closes.
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) return;
        stores();
        if (Date.now() - lastCheck > 60000) check('hide');
      });
      window.addEventListener('pagehide', stores);
      return this;
    },
    stores,
    counter,
    counterStore,
    check,
    fileTiming,
    disable() { set(OFF_KEY, '1'); return this; },
    enable() { drop(OFF_KEY); return this; },
    // For a reader who wants the next occurrence of everything filed.
    forget() { drop(SEEN_KEY); return this; },
  };
  window.TrafficLog = TrafficLog;
})();
