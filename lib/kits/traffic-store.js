// ── traffic-store: the pure half of the owner-filed traffic record ─────────
//
// Every app tab appends each call it records (gh-boot.js's window.__traffic)
// to one IndexedDB store in this browser, keeping a rolling 7 days, along
// with the minute counter's readings (traffic-log.js, traffic:counter). A
// Store button in the Traffic pane files everything since this browser's last
// store as one file in web-tools-private's logs/traffic-store/. The browser
// half (IndexedDB, the tap, the write) is lib/kits/traffic-log.js; this file
// is the arithmetic, so it tests without a browser: what a ledger row keeps,
// how a stretch of calls becomes the file, and what is stored and what is not.
//
// THE KEPT RECORD (IndexedDB "traffic-store", per site, per browser).
//   calls    autoIncrement key `seq`, index `t`. One record per settled call:
//            { t, tab, page, opened, addr, method, status, ms, in, out,
//              hidden, via, job, view, code, err }. `seq` orders appends across
//            tabs, so a store files every call appended after the last one it
//            filed, even one a slower tab appended late with an earlier `t`.
//   minutes  key `t` (the minute's start, epoch ms). { t, used, mine }: the
//            token's `used` count GitHub reported in that minute (null with no
//            reading) and this browser's own core calls in it.
//
// THE FILE, v2: logs/traffic-store/<from>--<to>-<browser>.json, where <from>
// and <to> are compact UTC stamps (20261214T2326Z). Top-level keys:
//   v           2 (v1 files, filed before 2026-12-15, have no `codes` and no
//               `code` column; the reader reads both)
//   browser     the random name this browser keeps (loadTiming:browser)
//   browserKind BrowserKind.kind(), e.g. "iPhone Safari"
//   from, to    ISO times of the first and last call filed (the minutes'
//               span when no call was filed); `t` below counts from `from`
//   tabs        [{ id, page, opened }]: the tab's random id, its path and
//               query, and its load time (ISO)
//   addrs       readable call addresses (addr() below): "gh:o/r:contents/p@ref",
//               "gh:graphql:OpName#hash", "gh:rate_limit", "jsdelivr:<path>",
//               "raw:<path>", "site:<path>" for the site's own files
//   callers     "job:<name> (<cause>)", "view:<view>", "frame:<page>", "page load"
//   codes       the code that made a call, as gh-boot.js's ledger names it
//               (`caller`): a lib file ("kits/user-calls.js") or a page
//               ("app/index.html")
//   cols        ["t","tab","addr","job","view","method","status","ms","in","out","flags","code"]
//   rows        one array of numbers per call, in append order:
//                 t       ms after `from`
//                 tab     index into tabs
//                 addr    index into addrs
//                 job     index into callers of the job that claimed the
//                         call, -1 when no job did
//                 view    index into callers of where the call went out
//                         (the view on screen, a framed page, or page load)
//                 method  0 GET, 1 PUT, 2 POST, 3 DELETE, 4 PATCH, 5 HEAD, 6 other
//                 status  HTTP status, 0 for a network error or no answer
//                 ms      duration
//                 in      response bytes as sent (content-length), -1 unknown
//                 out     request body bytes, -1 none or unknown
//                 flags   1 the tab was hidden, 2 the library loading its own
//                         code (gh-boot.js's `via`)
//                 code    index into codes, -1 when the ledger named none
//   errors      { rowIndex: message } for a failed call that carried one
//   minutes     { cols: ["t","tokenUsed","mine"], rows }: t as above, minute
//               start; tokenUsed -1 with no reading. A rise in tokenUsed larger
//               than `mine` was spent outside this browser.
//
// Attaches window.TrafficStore.
(function () {
  const DAY = 86400000;
  const KEEP_MS = 7 * DAY;
  const COLS = ['t', 'tab', 'addr', 'job', 'view', 'method', 'status', 'ms', 'in', 'out', 'flags', 'code'];
  const MIN_COLS = ['t', 'tokenUsed', 'mine'];
  const METHODS = ['GET', 'PUT', 'POST', 'DELETE', 'PATCH', 'HEAD'];
  const methodCode = (m) => { const i = METHODS.indexOf(String(m || 'GET').toUpperCase()); return i < 0 ? 6 : i; };

  // A call's address, readable and without a credential: the repo and the
  // path GitHub was asked for, a GraphQL operation by name, a CDN path, and
  // the site's own files ("site:/web-tools/pages/pages.csv"), relative URLs
  // resolved against `base`, the page's address.
  function addr(url, op, base) {
    let u;
    try { u = new URL(String(url || ''), base || undefined); } catch (e) { return String(url || '').slice(0, 300); }
    for (const k of [...u.searchParams.keys()]) if (/token|key|secret|sig|auth/i.test(k)) u.searchParams.delete(k);
    const ref = u.searchParams.get('ref');
    if (ref != null) u.searchParams.delete('ref');
    const q = u.searchParams.toString();
    const tail = (ref ? '@' + ref : '') + (q ? '?' + q : '');
    const path = decodeURIComponent(u.pathname);
    if (u.hostname === 'api.github.com') {
      if (/^\/graphql\/?$/.test(path)) return 'gh:graphql' + (op ? ':' + op : '');
      const m = /^\/repos\/([^/]+\/[^/]+)\/?(.*)$/.exec(path);
      if (m) return 'gh:' + m[1] + ':' + m[2] + tail;
      return 'gh:' + path.replace(/^\//, '') + tail;
    }
    if (u.hostname === 'cdn.jsdelivr.net') return 'jsdelivr:' + path.replace(/^\//, '') + (q ? '?' + q : '');
    if (u.hostname === 'raw.githubusercontent.com') return 'raw:' + path.replace(/^\//, '') + (q ? '?' + q : '');
    if (base) { try { if (new URL(base).host === u.host) return 'site:' + path + (q ? '?' + q : ''); } catch (e) {} }
    return u.hostname + path + tail;
  }

  const jobCaller = (name, cause) => 'job:' + name + (cause ? ' (' + cause + ')' : '');
  const viewCaller = (e) => e.frame ? 'frame:' + e.frame : e.where ? 'view:' + e.where : 'page load';

  // What one tab adds to the kept record from its ledger: the settled rows
  // after `after` (the highest `n` it has looked at), and any row it left
  // waiting last time (`ctx.pending`, their `n`s), in ledger order. A row
  // still waiting is passed over and carried in `pending`, so one slow call
  // holds back nothing behind it, unless it has waited `stale` ms, when it
  // goes as it is (status 0). `lost` counts rows trimmed from the ledger
  // (gh-boot.js caps it at 400) before they were looked at. Returns
  // { rows, after, pending, lost }. `ctx` is { tab, page, opened, now, base,
  // pending, job(id) → {name, cause} }.
  function keepRows(ledger, after, ctx) {
    const out = [], pending = [];
    const waiting = new Set(ctx.pending || []);
    let last = after;
    const stale = ctx.stale ?? 120000;
    const list = ledger || [];
    const lost = list.length && list[0].n > after + 1 ? list[0].n - after - 1 : 0;
    for (const e of list) {
      if (!(e.n > after) && !waiting.has(e.n)) continue;
      if (e.n > last) last = e.n;
      if (!e.status && !e.error && ctx.now - e.t < stale) { pending.push(e.n); continue; }
      let job = null;
      if (e.frame) job = e.jobName ? jobCaller(e.jobName) : null;
      else if (e.job != null) { const j = ctx.job ? ctx.job(e.job) : null; job = j ? jobCaller(j.name, j.cause) : 'job:#' + e.job; }
      const err = e.error || (e.status >= 400 && e.msg) || null;
      out.push({
        t: e.t, tab: ctx.tab, page: ctx.page, opened: ctx.opened,
        addr: addr(e.url, e.op, ctx.base), method: methodCode(e.method), status: e.status || 0, ms: e.ms || 0,
        in: typeof e.wire === 'number' ? e.wire : -1, out: typeof e.sent === 'number' ? e.sent : -1,
        hidden: !!e.hidden, via: !!e.via, job, view: viewCaller(e), code: e.caller || null,
        ...(err ? { err: String(err).slice(0, 300) } : {}),
      });
    }
    return { rows: out, after: last, pending, lost };
  }

  // The minute counter's store (traffic-log.js, traffic:counter), keyed by
  // ISO minute, as kept records. Minutes at or after `before` (the minute
  // still open) are left for a later batch.
  function minuteRows(counter, before) {
    const out = [];
    for (const [k, v] of Object.entries(counter || {})) {
      const t = Date.parse(k + ':00Z');
      if (!(t < before)) continue;
      out.push({ t, used: typeof v.used === 'number' ? v.used : null, mine: v.mine || 0 });
    }
    return out.sort((a, b) => a.t - b.t);
  }

  // The file, v2, from kept calls (append order) and minutes, as the header
  // says.
  function encode(calls, minutes, meta = {}) {
    const ts = calls.map(c => c.t);
    const mts = (minutes || []).map(m => m.t);
    const from = ts.length ? Math.min(...ts) : mts.length ? Math.min(...mts) : (meta.now || 0);
    const to = ts.length ? Math.max(...ts) : mts.length ? Math.max(...mts) : from;
    const dict = () => { const list = [], at = new Map(); return { list, idx: (k) => { if (!at.has(k)) { at.set(k, list.length); list.push(k); } return at.get(k); } }; };
    const addrs = dict(), callers = dict(), codes = dict();
    const tabs = [], tabAt = new Map();
    const errors = {};
    const rows = calls.map((c, i) => {
      if (!tabAt.has(c.tab)) { tabAt.set(c.tab, tabs.length); tabs.push({ id: c.tab, page: c.page || '', opened: c.opened ? new Date(c.opened).toISOString() : null }); }
      if (c.err) errors[i] = c.err;
      return [c.t - from, tabAt.get(c.tab), addrs.idx(c.addr), c.job ? callers.idx(c.job) : -1, callers.idx(c.view || 'page load'),
              c.method, c.status, c.ms, c.in, c.out, (c.hidden ? 1 : 0) | (c.via ? 2 : 0), c.code ? codes.idx(c.code) : -1];
    });
    return {
      v: 2, browser: meta.browser || null, browserKind: meta.browserKind || null,
      from: new Date(from).toISOString(), to: new Date(to).toISOString(),
      tabs, addrs: addrs.list, callers: callers.list, codes: codes.list, cols: COLS, rows, errors,
      minutes: { cols: MIN_COLS, rows: (minutes || []).map(m => [m.t - from, m.used == null ? -1 : m.used, m.mine || 0]) },
    };
  }

  // The file's text: JSON, a row to a line, so the file reads and diffs by row.
  function text(doc) {
    const lines = (rows) => '[\n' + rows.map(r => '  ' + JSON.stringify(r)).join(',\n') + '\n]';
    const head = Object.entries(doc).filter(([k]) => k !== 'rows' && k !== 'minutes')
      .map(([k, v]) => JSON.stringify(k) + ': ' + JSON.stringify(v));
    return '{\n' + head.join(',\n') + ',\n"rows": ' + (doc.rows.length ? lines(doc.rows) : '[]') +
      ',\n"minutes": {"cols": ' + JSON.stringify(doc.minutes.cols) + ', "rows": ' +
      (doc.minutes.rows.length ? lines(doc.minutes.rows) : '[]') + '}\n}\n';
  }

  const stamp = (t) => new Date(t).toISOString().slice(0, 16).replace(/[-:]/g, '') + 'Z';
  const fileName = (doc) => stamp(Date.parse(doc.from)) + '--' + stamp(Date.parse(doc.to)) + '-' + (doc.browser || 'browser') + '.json';

  // What is stored and what is not, for the pane: the stores this browser
  // made (newest last), the oldest call held, and how many held calls are
  // after the last store. Returns { last, unstoredFrom, unstored }.
  function coverage(history, held = {}) {
    const last = (history || []).length ? history[history.length - 1] : null;
    const unstoredFrom = held.unstoredFrom ?? (last ? last.to : held.oldest ?? null);
    return { last, unstoredFrom, unstored: held.unstored || 0 };
  }

  // The stretches to mark on the pane's lane, as fractions of [t0, t1]: each
  // store's coverage, and the unstored stretch to now.
  function laneMarks(history, unstoredFrom, t0, t1) {
    const span = t1 - t0;
    if (!(span > 0)) return [];
    const at = (t) => Math.max(0, Math.min(1, (t - t0) / span));
    const out = [];
    for (const h of history || []) {
      const a = Date.parse(h.from), b = Date.parse(h.to);
      if (b < t0 || a > t1) continue;
      out.push({ kind: 'stored', left: at(a), width: Math.max(at(b) - at(a), 0.003), h });
    }
    if (unstoredFrom != null && unstoredFrom < t1) out.push({ kind: 'unstored', left: at(unstoredFrom), width: 1 - at(unstoredFrom) });
    return out;
  }

  // ── Reading stored files back (the Traffic page's Stored list) ──────────
  //
  // A file's name says its span and browser, so the list needs only the
  // directory's tree (one call) and a file is fetched only when tapped.

  // A stored file's name as { from, to, browser } (epoch ms), or null for a
  // name that is not one: "20261214T2326Z--20261215T0102Z-quiet-fox.json".
  function parseName(name) {
    const m = /^(\d{8}T\d{4}Z)--(\d{8}T\d{4}Z)-(.+)\.json$/.exec(String(name || '').split('/').pop());
    if (!m) return null;
    const at = (s) => Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8), +s.slice(9, 11), +s.slice(11, 13));
    return { from: at(m[1]), to: at(m[2]), browser: m[3] };
  }

  // The stored files a tree listing of logs/traffic-store/ names, newest
  // first: { name, path, sha, size, from, to, browser }. `to` is the last
  // filed call's minute, so a file covers through the end of that minute.
  function files(entries, dir = 'logs/traffic-store') {
    const out = [];
    for (const e of entries || []) {
      if (e.type && e.type !== 'blob') continue;
      const p = parseName(e.path || e.name);
      if (!p) continue;
      const name = String(e.path || e.name).split('/').pop();
      out.push({ name, path: dir + '/' + name, sha: e.sha || null, size: e.size ?? null, ...p });
    }
    return out.sort((a, b) => b.to - a.to || b.from - a.from || a.name.localeCompare(b.name));
  }

  // The files whose span meets [t0, t1).
  const covering = (list, t0, t1) => (list || []).filter(f => f.from < t1 && f.to + 60000 > t0);

  // A file's calls and minutes as records, from the file's text or parsed
  // object, v1 or v2. Calls: { i, t, tab, page, addr, job, view, code,
  // method, status, ms, in, out, hidden, via, err }, `t` epoch ms, `job` null
  // when no job claimed the call, `code` null in a v1 file or where the
  // ledger named no code, `in`/`out` null when unknown. Minutes: { t, tokenUsed,
  // mine, rise, other }: `rise` is the token's used count less the minute
  // before's, null unless both minutes have a reading and the count did not
  // reset; `other` is what of the rise this browser did not spend (rise less
  // mine, at least 0), the calls another caller made. Throws on a file that
  // is not format v1 or v2.
  function decode(src) {
    const doc = typeof src === 'string' ? JSON.parse(src) : src;
    if (!doc || (doc.v !== 1 && doc.v !== 2) || !Array.isArray(doc.rows)) throw new Error('not a traffic-store v1 or v2 file');
    const from = Date.parse(doc.from);
    const col = (cols, k) => cols.indexOf(k);
    const cols = doc.cols || (doc.v === 1 ? COLS.slice(0, 11) : COLS);
    const C = Object.fromEntries(COLS.map(k => [k, col(cols, k)]));
    const tabs = doc.tabs || [], addrs = doc.addrs || [], callers = doc.callers || [], codes = doc.codes || [];
    const errors = doc.errors || {};
    const num = (v) => (typeof v === 'number' && v >= 0 ? v : null);
    const calls = doc.rows.map((r, i) => {
      const flags = r[C.flags] || 0, tab = tabs[r[C.tab]] || {};
      return {
        i, t: from + r[C.t], tab: tab.id ?? null, page: tab.page || '',
        addr: addrs[r[C.addr]] ?? '', job: r[C.job] >= 0 ? callers[r[C.job]] ?? null : null,
        view: callers[r[C.view]] ?? 'page load',
        code: C.code >= 0 && r[C.code] >= 0 ? codes[r[C.code]] ?? null : null,
        method: METHODS[r[C.method]] || 'other', status: r[C.status] || 0, ms: r[C.ms] || 0,
        in: num(r[C.in]), out: num(r[C.out]), hidden: !!(flags & 1), via: !!(flags & 2),
        err: errors[i] ?? null,
      };
    });
    const mc = doc.minutes?.cols || MIN_COLS;
    const M = { t: col(mc, 't'), used: col(mc, 'tokenUsed'), mine: col(mc, 'mine') };
    let prev = null;
    const minutes = (doc.minutes?.rows || []).map(r => {
      const t = from + r[M.t], used = r[M.used] >= 0 ? r[M.used] : null, mine = r[M.mine] || 0;
      const rise = used != null && prev && prev.used != null && t - prev.t === 60000 && used >= prev.used ? used - prev.used : null;
      prev = { t, used };
      return { t, tokenUsed: used, mine, rise, other: rise == null ? null : Math.max(0, rise - mine) };
    });
    return { browser: doc.browser || null, browserKind: doc.browserKind || null, from, to: Date.parse(doc.to), tabs, calls, minutes };
  }

  // A decoded file's calls and minutes inside [t0, t1), newest first.
  function within(dec, t0 = -Infinity, t1 = Infinity) {
    const inside = (x) => x.t >= t0 && x.t < t1;
    return { calls: dec.calls.filter(inside).sort((a, b) => b.t - a.t || b.i - a.i),
             minutes: dec.minutes.filter(inside).sort((a, b) => b.t - a.t) };
  }

  window.TrafficStore = { KEEP_MS, COLS, MIN_COLS, METHODS, addr, methodCode, jobCaller, viewCaller, keepRows, minuteRows, encode, text, fileName, coverage, laneMarks,
    parseName, files, covering, decode, within };
})();
