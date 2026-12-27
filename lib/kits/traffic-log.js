// ── traffic-log: the app keeps its calls, and files them on a tap ───────────
//
// The Traffic pane shows one open page's calls, and only until a reload. The
// question it was built for (is the app making calls it does not need, or
// pulling data nobody reads) needs the record where a session can read it,
// across tabs and days. So every app tab keeps its calls in this browser for
// 7 days, and the owner files them on a tap: Store, in the Traffic pane,
// writes everything since this browser's last store as one file in
// web-tools-private's logs/traffic-store/, committed through the viewer's own
// token. What is kept and the file's format are kits/traffic-store.js's; the
// keeping and the write are below ("The kept record and the Store tap").
//
// WHAT IT NEVER WRITES: the token or any header. Addresses name private repos
// and paths, which is why the record lives in the private repo.
//
// The store's own write is a call too. It runs as the job "Traffic store"
// with cause "tap", so the Traffic pane lists it and the next store files it.
//
// Off for good with TrafficLog.disable(), or for one load with ?report=off, the
// switch page reports honor: it stops the Store write and the load-timing
// digest, not the local keeping.
//
// LOAD TIMING RIDES THE SAME CHANNEL (kits/load-timing.js). The minute's add
// to the stores also adds this tab's paints and drawn views, under each bin's
// `load`, so the last 7 days of load times sit beside the last 7 days of calls.
// Once a day a browser files the day before as one small digest to
// logs/load-timing/<day>/<browser>.json: paint and per-view times as counts,
// means and percentile bounds, never a URL. <browser> is a random name this
// browser keeps (loadTiming:browser), so a day has one file per browser. The
// file also holds what gh-boot.js kept of that day from every page of this
// site: the failures met, how many more there were, and the ten slowest page
// loads and openings with what each waited on. A file with these is `v` 2, and
// an earlier one, `v` 1, has the same fields without them.
//
// IT ALSO KEEPS THE LAST 7 DAYS, in this browser only. Every minute, and when
// the tab is hidden or closed, each app tab adds its own calls since it last
// did to two stores in localStorage (Traffic.addBins), which outlive a reload
// and add up every app tab in the browser: quarter hours for the pane's 24
// hours, and hours for its 7 days. Each keeps only as far back as the
// longest range it serves (Traffic.RANGES), so the options the pane offers are
// the record's extent. The stores are local and write nothing to a repo, so
// the off switch above leaves them running.
//
// Started by the app (app/index.html); loading this file starts nothing.
// Attaches window.TrafficLog.
(function () {
  const CFG = { repo: 'mehrlander/web-tools-private', everyMs: 5 * 60000 };
  const OFF_KEY = 'trafficLog:off';
  const get = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  // A write this browser refuses is noted once a key.
  const refused = new Set();
  const set = (k, v) => {
    try { localStorage.setItem(k, v); }
    catch (e) { if (!refused.has(k)) { refused.add(k); note(e, 'localStorage ' + k + ' is not kept'); } }
  };
  const drop = (k) => { try { localStorage.removeItem(k); } catch (e) {} };
  const off = () => get(OFF_KEY) === '1' || /[?&]report=off\b/.test(location.search);
  const tab = Math.random().toString(36).slice(2, 8);
  const note = (e, why) => window.__note?.(e, { where: 'kits/traffic-log.js', why });
  // A reader of this tab's ledger, for what it has not had yet (Traffic.settled).
  const reader = () => { let at; return () => (at = window.Traffic.settled(window.__traffic, at, Date.now())).rows; };

  let timer = null;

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

  // The last 7 days, as above: this tab's calls since it last added them, into
  // each of the browser's stores. Returns the stores by name, as RANGES
  // name them.
  const STORES = { quarters: { key: 'traffic:quarters', step: 15 }, hours: { key: 'traffic:hours', step: 60 } };
  const toStore = reader();
  let timedN = 0, pageTimed = false;
  // This tab's load timing since it last added it: its page row once, when
  // the first contentful paint is known, and each view drawn since.
  function timingRows() {
    const L = window.LoadTiming;
    if (!L || !window.__loadTiming) return [];
    const reading = L.read();
    const origin = performance.timeOrigin || (Date.now() - performance.now());
    const out = L.rows(reading, origin, { page: !pageTimed, after: timedN });
    // Frame paints are sequenced alongside views. Only the host paint
    // lacks a sequence number and consumes the one-time page flag.
    if (out.some(r => r.page && !r.frame)) pageTimed = true;
    timedN = out.reduce((m, r) => Math.max(m, r.n ?? 0), timedN);
    return out;
  }
  function stores() {
    const T = window.Traffic, out = {};
    for (const [name, s] of Object.entries(STORES)) {
      try { out[name] = JSON.parse(get(s.key) || '{}') || {}; } catch (e) { out[name] = {}; }
    }
    if (!T) return out;
    const rows = toStore();
    const timed = timingRows();
    if (!rows.length && !timed.length) return out;
    for (const [name, s] of Object.entries(STORES)) {
      T.addBins(out[name], rows, { step: s.step, offset: tz(), owner });
      if (timed.length) window.LoadTiming.addTiming(out[name], timed, { step: s.step, offset: tz(), bin: T.emptyBin });
      T.pruneBins(out[name], Date.now(), { step: s.step, offset: tz(), keep: T.keepFor(name) });
      set(s.key, JSON.stringify(out[name]));
    }
    return out;
  }

  // The daily load-timing digest, above: each day of the last week this
  // browser has not filed and holds timing or failures for, one file a
  // day. The day is marked filed before its write, so two triggers racing do
  // not both file it, and unmarked if the write fails.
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
    // A spent counter: the write would fail, so the five-minute timer skips
    // its turn until the reset (gh-boot.js, __ghRateWait).
    if (window.__ghRateWait?.() > 0) return { ok: false, why: 'rate limited' };
    const now = Date.now(), filed = get(TIMING.filedKey) || '';
    const days = [];
    for (let i = TIMING.days; i >= 1; i--) { const d = localDay(now - i * 86400000); if (d > filed) days.push(d); }
    if (!days.length) return { ok: false, why: 'filed' };
    const hours = stores().hours || {}, kept = window.__keptDays?.() || {};
    const due = days.map((day) => L.digest(hours, day, kept[day])).filter(Boolean);
    if (!due.length) { set(TIMING.filedKey, days[days.length - 1]); return { ok: false, why: 'no timing' }; }
    const gh = new GH({ repo: CFG.repo, ref: '' });
    if (!token(gh)) return { ok: false, why: 'no token' };
    set(TIMING.filedKey, days[days.length - 1]);
    const paths = [];
    try {
      for (const d of due) {
        const doc = {
          v: 2, at: new Date().toISOString(), why, browserId: browserName(),
          browser: window.BrowserKind ? window.BrowserKind.kind() : null,
          browserNote: (window.BrowserKind && window.BrowserKind.note()) || null,
          device: (() => { try { return matchMedia('(pointer: coarse)').matches ? 'touch' : 'pointer'; } catch (e) { return null; } })(),
          offset: tz(), ...d,
        };
        const path = `${TIMING.dir}/${d.day}/${doc.browserId}.json`;
        await GH.job('Load timing log', 'timer', () => gh.save(path, doc, 'Log load timing (logs/load-timing)'));
        paths.push(path);
      }
      return { ok: true, paths, at: now };
    } catch (e) {
      note(e, 'A day of load timing is not filed yet');
      // Unfiled from the first day that did not land, so the next try picks it up.
      const missed = due[paths.length];
      if (missed) set(TIMING.filedKey, localDay(Date.parse(missed.day + 'T12:00:00') - 86400000));
      return { ok: false, why: why(e), paths, at: now };
    }
  }

  // The week this browser keeps (gh-boot.js, __keptDays), for the Traffic pane's
  // Live page: each different failure once, the latest first, with the days it
  // was met on, and the slowest page loads and openings, the slowest first.
  function week() {
    const failures = new Map(), days = Object.entries(window.__keptDays?.() || {}).sort(([a], [b]) => (a < b ? -1 : 1));
    for (const [, day] of days) {
      for (const f of day.failures) {
        const key = [f.where, f.why, f.message.replace(/\d+/g, '#')].join('\n'), was = failures.get(key);
        const visits = { ...was?.visits };
        for (const [k, n] of Object.entries(f.visits)) visits[k] = (visits[k] || 0) + n;
        failures.set(key, { ...f, key, visits, first: was?.first ?? f.first, count: f.count + (was?.count || 0), days: 1 + (was?.days || 0),
                            views: [...new Set([...(was?.views || []), ...f.views])] });
      }
    }
    return {
      failures: [...failures.values()].sort((a, b) => b.last - a.last),
      leftOut: days.reduce((n, [, day]) => n + day.leftOut, 0),
      slow: days.flatMap(([, day]) => [...day.loads, ...day.openings]).sort((a, b) => b.ms - a.ms),
    };
  }

  // ── The user's counter, once a minute ───────────────────────────────────
  // Traffic.counterBins says what the store holds and why. Each app tab adds
  // its own core calls to `mine` by minute; one sample a minute serves every
  // tab, since a tab samples only when no tab has in the last 50 seconds. The
  // sample is GET /rate_limit, which GitHub does not count against the limit
  // and which the ledger records like any other call.
  const COUNTER = { key: 'traffic:counter', keepMs: 24 * 3600000, everyMs: 50000 };
  const toCount = reader();
  let counting = false;
  const counterStore = () => { try { return JSON.parse(get(COUNTER.key) || '{}') || {}; } catch (e) { return {}; } };
  async function counter() {
    const T = window.Traffic;
    if (counting || !T || !T.counterKey) return;
    counting = true;
    try {
      const now = Date.now();
      let sample = null;
      const latestAt = (c) => Object.values(c).reduce((m, v) => Math.max(m, v.at || 0), 0);
      if (now - latestAt(counterStore()) >= COUNTER.everyMs && !off() && typeof GH === 'function') {
        const gh = new GH({ repo: CFG.repo, ref: '' });
        if (token(gh)) {
          try {
            // Quiet, since nobody asked: a refused token shows at the reader's next read.
            const c = (await GH.job('Traffic counter', 'timer', () => gh.req('/rate_limit', { ...GH.FRESH, quiet: true }))).resources.core;
            sample = { used: c.used, limit: c.limit, reset: c.reset, at: Date.now() };
          } catch (e) { note(e, 'A minute has no reading of the call counter'); }
        }
      }
      // Read, add and write in one turn, after the await, so another tab's
      // write in between is kept.
      const c = counterStore();
      for (const e of toCount()) {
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

  // ── Tripwires ───────────────────────────────────────────────────────────
  // Traffic.tripwires reads this tab's ledger for the patterns a runaway
  // leaves (TRIPWIRES states them), at most every two seconds while calls
  // settle. Each flag is reported once: a console warning naming the code
  // that made the calls, and a row in localStorage (traffic:flags, the last
  // day, at most 50) the Traffic page lists for every app tab. Nothing is
  // stopped; the flag is only a record.
  const FLAGS = { key: 'traffic:flags', keepMs: 24 * 3600000, cap: 50, everyMs: 2000, quietMs: 10 * 60000 };
  const flagStore = (now = Date.now()) => {
    let f = [];
    try { f = JSON.parse(get(FLAGS.key) || '[]') || []; } catch (e) { /* not a list: none kept */ }
    return f.filter(x => x && now - x.t < FLAGS.keepMs);
  };
  let watchedAt = 0;
  function watch(now = Date.now()) {
    const T = window.Traffic;
    if (!T || !T.tripwires || now - watchedAt < FLAGS.everyMs) return [];
    watchedAt = now;
    const found = T.tripwires(window.__traffic || [], now, { baseline: T.counterBaseline(counterStore(), now), owner });
    if (!found.length) return [];
    const flags = flagStore(now);
    const fresh = found.filter(f => !flags.some(x => x.key === f.key && now - x.t < FLAGS.quietMs));
    for (const f of fresh) {
      try { console.warn('[traffic tripwire] ' + f.kind + ': ' + f.detail + ' · caller ' + f.caller); } catch (e) {}
      flags.push({ ...f, t: now, tab });
    }
    if (fresh.length) {
      set(FLAGS.key, JSON.stringify(flags.slice(-FLAGS.cap)));
      try { window.dispatchEvent(new CustomEvent('traffic-flag')); } catch (e) {}
    }
    return fresh;
  }

  // ── The kept record and the Store tap ───────────────────────────────────
  // kits/traffic-store.js says what is kept and what a store files. This is
  // the browser half: one IndexedDB database per site, shared by every app
  // tab and same-origin frame, which each tab appends its settled calls to
  // once a minute and as it is hidden or closed, with the minute counter's
  // readings beside them, pruning what is older than 7 days. A tap on Store
  // in the Traffic pane files every call appended since this browser's last
  // store, and the minutes after it, as one file. The browser remembers its
  // stores in localStorage (trafficStore:history), the last append it filed
  // by `seq`, so nothing is filed twice and a late append from a slower tab
  // is filed by the next store.
  const DB = { name: 'traffic-store', version: 1 };
  const STORE = { dir: 'logs/traffic-store', historyKey: 'trafficStore:history', keepHistory: 30 };
  const opened = (() => { try { return Math.round(performance.timeOrigin || Date.now()); } catch (e) { return Date.now(); } })();
  const pageName = () => { try { return location.pathname + location.search; } catch (e) { return ''; } };
  const why = (e) => String(e && e.message || e).slice(0, 200);
  let dbP = null;
  function db() {
    if (dbP) return dbP;
    dbP = new Promise((res, rej) => {
      if (typeof indexedDB === 'undefined') return rej(new Error('no IndexedDB'));
      const r = indexedDB.open(DB.name, DB.version);
      r.onupgradeneeded = () => {
        const d = r.result;
        if (!d.objectStoreNames.contains('calls')) d.createObjectStore('calls', { keyPath: 'seq', autoIncrement: true }).createIndex('t', 't');
        if (!d.objectStoreNames.contains('minutes')) d.createObjectStore('minutes', { keyPath: 't' });
      };
      r.onsuccess = () => { const d = r.result; d.onversionchange = () => { d.close(); dbP = null; }; res(d); };
      r.onerror = () => rej(r.error);
    });
    dbP.catch(() => { dbP = null; });
    return dbP;
  }
  const finished = (tx) => new Promise((res, rej) => { tx.oncomplete = () => res(); tx.onerror = tx.onabort = () => rej(tx.error); });
  const answer = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const history = () => { try { return JSON.parse(get(STORE.historyKey) || '[]') || []; } catch (e) { return []; } };

  // This tab's appends: the highest ledger `n` it has looked at, the calls it
  // left waiting, how many rows the ledger trimmed before it looked, and the
  // newest minute it put, less ten minutes, since a minute's `mine` can still
  // rise as other tabs add their calls to it.
  let keptN = 0, keptPending = [], keptLost = 0, keptMinute = 0, keeping = null, keepFailed = '';
  function keep() {
    if (keeping) return keeping;
    keeping = (async () => {
      const S = window.TrafficStore;
      if (!S) return { ok: false, why: 'not running' };
      const now = Date.now();
      const job = (id) => (window.__jobs || []).find(x => x.id === id) || null;
      const { rows, after, pending, lost } = S.keepRows(window.__traffic, keptN, { tab, page: pageName(), opened, now, job, pending: keptPending, base: (() => { try { return location.href; } catch (e) { return ''; } })() });
      const mins = S.minuteRows(counterStore(), Math.floor(now / 60000) * 60000).filter(m => m.t >= keptMinute - 600000);
      const d = await db();
      const tx = d.transaction(['calls', 'minutes'], 'readwrite');
      const calls = tx.objectStore('calls'), minutes = tx.objectStore('minutes');
      for (const r of rows) calls.add(r);
      for (const m of mins) minutes.put(m);
      const cut = IDBKeyRange.upperBound(now - S.KEEP_MS, true);
      calls.index('t').openCursor(cut).onsuccess = (ev) => { const c = ev.target.result; if (c) { c.delete(); c.continue(); } };
      minutes.delete(cut);
      await finished(tx);
      keptN = after;
      keptPending = pending;
      keptLost += lost;
      if (mins.length) keptMinute = mins[mins.length - 1].t;
      keepFailed = '';
      return { ok: true, calls: rows.length, minutes: mins.length, lost: keptLost };
    })().catch(e => {
      // Noted once a reason: a note is itself an event that asks for a keep.
      if (keepFailed !== why(e)) { keepFailed = why(e); note(e, 'Calls are not kept for the 7 days'); }
      return { ok: false, why: why(e) };
    }).finally(() => { keeping = null; });
    return keeping;
  }

  // Where the calls after the last store are: `from` a source of them, all past
  // `range`. A last store whose `seq` is past every key held means the database
  // was cleared since, so the calls after its time are meant instead.
  async function afterLast(calls, last) {
    const top = await answer(calls.openCursor(null, 'prev'));
    const maxSeq = top ? top.value.seq : 0;
    const past = (at) => IDBKeyRange.lowerBound(at, true);
    return !last ? { from: calls, range: null, maxSeq }
      : last.seq <= maxSeq ? { from: calls, range: past(last.seq), maxSeq }
      : { from: calls.index('t'), range: past(Date.parse(last.to)), maxSeq };
  }
  async function unstored(d, last) {
    const tx = d.transaction(['calls', 'minutes'], 'readonly');
    const minutes = tx.objectStore('minutes');
    const { from, range, maxSeq } = await afterLast(tx.objectStore('calls'), last);
    const rows = await answer(from.getAll(range));
    const mins = await answer(minutes.getAll(last && last.minuteTo != null ? IDBKeyRange.lowerBound(last.minuteTo, true) : null));
    return { rows: rows.sort((a, b) => a.seq - b.seq), mins, maxSeq };
  }

  let storing = false;
  async function store() {
    const S = window.TrafficStore;
    if (storing) return { ok: false, why: 'storing' };
    if (off()) return { ok: false, why: 'off' };
    if (!S || typeof GH !== 'function') return { ok: false, why: 'not running' };
    storing = true;
    try {
      await keep();
      const h = history(), last = h[h.length - 1] || null;
      const { rows, mins, maxSeq } = await unstored(await db(), last);
      if (!rows.length && !mins.length) return { ok: false, why: 'nothing new' };
      const gh = new GH({ repo: CFG.repo, ref: '' });
      if (!token(gh)) return { ok: false, why: 'no token' };
      const doc = S.encode(rows, mins, { browser: browserName(), browserKind: window.BrowserKind ? window.BrowserKind.kind() : null, now: Date.now() });
      const body = S.text(doc);
      const path = STORE.dir + '/' + S.fileName(doc);
      await GH.job('Traffic store', 'tap', () => gh.save(path, body, 'Store traffic (logs/traffic-store)'));
      const entry = {
        at: new Date().toISOString(), from: doc.from, to: doc.to, path,
        seq: rows.length ? rows[rows.length - 1].seq : (last ? Math.min(last.seq, maxSeq) : maxSeq),
        minuteTo: mins.length ? mins[mins.length - 1].t : (last ? last.minuteTo : null),
        calls: rows.length, minutes: mins.length, bytes: new TextEncoder().encode(body).length,
      };
      set(STORE.historyKey, JSON.stringify([...h, entry].slice(-STORE.keepHistory)));
      return { ok: true, ...entry };
    } catch (e) {
      return { ok: false, why: why(e) };
    } finally {
      storing = false;
    }
  }

  // What the pane shows: the stores made, how many held calls are not yet
  // stored and from when, and the oldest call held.
  async function held() {
    const h = history(), last = h[h.length - 1] || null;
    try {
      const d = await db();
      const tx = d.transaction('calls', 'readonly'), calls = tx.objectStore('calls');
      const { from, range } = await afterLast(calls, last);
      const [count, total, first] = await Promise.all([answer(from.count(range)), answer(calls.count()), answer(calls.index('t').openCursor())]);
      const oldest = first ? first.value.t : null;
      return { ok: true, history: h, unstored: count, total, oldest, unstoredFrom: last ? Date.parse(last.to) : oldest };
    } catch (e) {
      return { ok: false, why: why(e), history: h, unstored: 0, total: 0, oldest: null, unstoredFrom: null };
    }
  }

  // Reading stored files back, for the Traffic page's Stored list: every
  // browser's files, listed from the directory's git tree (one call, made
  // once each time the page opens) and named so the list needs nothing
  // else; a file is fetched by its blob sha only when tapped, and kept in
  // this browser's IndexedDB under that sha (UserCalls.shaStore), since a
  // blob under a sha never changes. The pure half (names, decode, spans) is
  // kits/traffic-store.js's. Both run as jobs, so the page credits their
  // calls.
  const READ = { cache: 'web-tools-traffic-store' };
  async function storedList() {
    const S = window.TrafficStore;
    if (!S || typeof GH !== 'function') return { ok: false, why: 'not running', files: [] };
    const gh = new GH({ repo: CFG.repo, ref: 'main' });
    if (!token(gh)) return { ok: false, why: 'no token', files: [] };
    try {
      const tree = await GH.job('Traffic: list stored', 'arrival', () => gh.req('git/trees/main:' + STORE.dir, GH.FRESH));
      const files = S.files(tree && tree.tree, STORE.dir);
      // The kept texts are those of the files listed.
      if (window.UserCalls) Promise.resolve(window.UserCalls.shaStore(READ.cache).keep(new Set(files.map(f => f.sha)))).catch(e => note(e, 'Old stored files stay in this browser'));
      return { ok: true, files };
    } catch (e) {
      if (e && e.status === 404) return { ok: true, files: [] };
      return { ok: false, why: why(e), files: [] };
    }
  }
  async function storedFile(f) {
    const S = window.TrafficStore;
    if (!window.UserCalls && window.gh?.load) await window.gh.load('kits/user-calls.js').catch(() => {});
    let cache = null;
    try { cache = window.UserCalls?.shaStore?.(READ.cache) || null; } catch (e) {}
    let text;
    if (cache && f.sha) { try { text = (await cache.getMany([f.sha])).get(f.sha); } catch (e) {} }
    if (typeof text !== 'string') {
      const gh = new GH({ repo: CFG.repo, ref: 'main' });
      text = await GH.job('Traffic: read stored', 'tap', async () => f.sha
        ? new TextDecoder().decode(await gh._blobBytes(f.sha))
        : (await gh.get(f.path)).text);
      if (cache && f.sha) { try { await cache.putMany([[f.sha, text]]); } catch (e) {} }
    }
    return S.decode(text);
  }

  window.TrafficLog = {
    start() {
      if (timer) return this;
      timer = setInterval(() => fileTiming('timer'), CFG.everyMs);
      setInterval(() => { stores(); keep(); }, 60000);
      // The counter is read about two seconds into each minute, so a rise
      // between two readings is one clock minute's spending
      // (Traffic.counterBins), plus once soon after load.
      setTimeout(counter, 3000);
      setTimeout(() => { counter(); setInterval(counter, 60000); }, 62000 - Date.now() % 60000);
      setTimeout(() => fileTiming('start'), 30000);
      // A tab going to the background or closing adds its calls to the
      // stores and the kept record then, since it may not come back.
      const flush = () => { stores(); keep(); };
      // A burst: the ledger keeps 400 rows, so once 100 settled calls wait
      // unkept, keep them now rather than at the minute, before the cap can
      // trim one ('traffic' fires at most every quarter second).
      window.addEventListener('traffic', () => {
        const T = window.__traffic || [];
        if (T.length && T[T.length - 1].n - keptN >= 100) keep();
        watch();
      });
      document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
      window.addEventListener('pagehide', flush);
      return this;
    },
    stores,
    counter,
    counterStore,
    watch,
    flags: flagStore,
    week,
    fileTiming,
    keep,
    store,
    held,
    storedList,
    storedFile,
    disable() { set(OFF_KEY, '1'); return this; },
    enable() { drop(OFF_KEY); return this; },
  };
})();
