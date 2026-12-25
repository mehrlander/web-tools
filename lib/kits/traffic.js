// traffic.js: the pure read of what a page has pulled over the network, and the
// vocabulary the FAB's Traffic tab renders. Collection lives in gh-boot.js,
// which wraps window.fetch and GH.prototype.get to fill window.__traffic and
// window.__ghFiles. Everything here is a pure function over that ledger plus the
// browser's Resource Timing entries, so it unit-tests against plain objects and
// costs nothing until the tab is opened.
//
// Three questions get called "size" here, and they do not share a unit:
//
//   BOOT      what one page load cost. Fixed, cacheable, measured by Resource
//             Timing. Answers "why is this slow on a phone".
//   API       what browsing has spent since. Grows as you go, measured by the
//             fetch wrapper reading content-length. Answers "what is this
//             pulling", and it is the one a rate limit bounds.
//   RESIDENT  what the app is holding locally. Not traffic, same question.
//
// The honesty rules are most of why this file exists rather than a few inline
// sums in the component:
//
//   - transferSize 0 against a NONZERO body size means served from cache. It is
//     not a free resource, it is a resource you already paid for.
//   - all three sizes 0 on a cross-origin row means the origin sent no
//     Timing-Allow-Origin header, so the size is UNDISCLOSED, not zero. jsDelivr
//     sends it (verified 2026-08-05), api.github.com does not. An undisclosed
//     row must never be summed into a figure that reads as complete, which is
//     why every total here carries its own undisclosed count.
//   - transferSize counts response headers along with the body, so a boot total
//     runs a few hundred bytes per row above the payload it describes.
//   - content-length on an API response is the COMPRESSED body as sent, which is
//     the wire figure we want. It is absent on chunked responses; absent is
//     recorded as null and reported as unknown, never as zero.

(function () {
  const KB = 1024;

  // ── Formatting ────────────────────────────────────────────────────────────
  // THE ONE RULE FOR A BYTE COUNT, for every view, not only this kit's: binary
  // units, one decimal while it still buys something, so 9.5 KB, 408 KB, 1.4 MB,
  // 2.1 GB, with the unit chosen by the figure as rounded, so a count just under
  // a boundary reads 10 KB or 1.0 MB rather than 10.0 KB or 1024 KB.
  // bytes-one-owner.test.mjs fails on a second copy. `missing` is what a count that is not a number
  // reads as: this kit's tables say '?', because an absent figure is unknown,
  // not zero, while a view that would rather show nothing passes ''.
  function fmtBytes(n, missing = '?') {
    if (n == null || !isFinite(n) || n < 0) return missing;
    if (n < KB) return n + ' B';
    const kb = n / KB, mb = kb / KB;
    if (kb < 9.95) return kb.toFixed(1) + ' KB';
    if (kb < 1023.5) return Math.round(kb) + ' KB';
    if (mb < 1023.95) return mb.toFixed(1) + ' MB';
    return (mb / KB).toFixed(1) + ' GB';
  }

  function fmtMs(ms) {
    if (ms == null || !isFinite(ms)) return '';
    if (ms < 1000) return Math.round(ms) + 'ms';
    return (ms / 1000).toFixed(ms < 10000 ? 1 : 0) + 's';
  }

  // How long something ran, from its minutes: "49m", "2h 58m" up to two days,
  // "9d 8h" past them. '' for none.
  function fmtSpan(mins) {
    const m = Math.round(mins) || 0, h = Math.floor(m / 60), two = (a, u, b, v) => a + u + (b ? ' ' + b + v : '');
    return m <= 0 ? '' : m < 60 ? m + 'm' : h < 48 ? two(h, 'h', m % 60, 'm') : two(Math.floor(h / 24), 'd', h % 24, 'h');
  }

  // A count at a glance, in four characters at most: 940, 2.8k, 15k, 1.2M.
  function fmtCount(n) {
    if (n == null || !isFinite(n)) return '?';
    const of = (v, u) => (v < 9.95 ? v.toFixed(1).replace(/\.0$/, '') : Math.round(v)) + u;
    return n < 1000 ? String(n) : n < 999500 ? of(n / 1000, 'k') : of(n / 1e6, 'M');
  }

  // ── Classification ────────────────────────────────────────────────────────
  // Grouping by endpoint SHAPE, and it is worth being exact about what that
  // does and does not tell you, because the obvious reading is wrong.
  //
  // What it gives: a mechanical, unfalsifiable statement of WHAT KIND of call
  // was made. A URL cannot lie about which endpoint it hit.
  //
  // What it does NOT give: who made it. The endpoints are shared: `contents/`
  // is hit by every load() and read(), by gh-store's WRITES and by the config
  // crawl, so "forty calls to commits" does not identify a crawl.
  //
  // Who made it comes from gh-boot.js: the job a call ran in (window.__job,
  // jobRows below), the file that asked, read from the stack, and the view on
  // screen.
  //
  // The method column is the axis that does separate something real, and it
  // separates the thing that matters most: a write from a read.
  const API_SHAPES = [
    [/\/graphql\b/, 'graphql', 'GraphQL'],
    [/\/repos\/[^/]+\/[^/]+\/(contents|readme)\b/, 'contents', 'file contents'],
    [/\/repos\/[^/]+\/[^/]+\/git\/blobs\b/, 'contents', 'file contents'],
    [/\/repos\/[^/]+\/[^/]+\/git\/trees\b/, 'trees', 'file trees'],
    [/\/repos\/[^/]+\/[^/]+\/commits\b/, 'commits', 'commits'],
    [/\/repos\/[^/]+\/[^/]+\/(branches|git\/refs|git\/matching-refs)\b/, 'branches', 'branches'],
    [/\/repos\/[^/]+\/[^/]+\/(pulls|issues)\b/, 'pulls', 'pulls & issues'],
    [/\/repos\/[^/]+\/[^/]+\/(compare|contributors|languages|topics)\b/, 'repometa', 'repo metadata'],
    [/\/search\//, 'search', 'search'],
    [/\/rate_limit\b/, 'meta', 'rate limit'],
    [/\/(user|users)\b/, 'meta', 'user'],
  ];

  const HOSTS = [
    ['api.github.com', 'api', 'GitHub API'],
    ['raw.githubusercontent.com', 'raw', 'raw.githubusercontent'],
    ['cdn.jsdelivr.net', 'cdn', 'jsDelivr'],
    ['unpkg.com', 'cdn', 'unpkg'],
    ['esm.sh', 'cdn', 'esm.sh'],
  ];

  function hostOf(url) {
    const s = String(url || '');
    const m = s.match(/^[a-z]+:\/\/([^/?#]+)/i);
    return m ? m[1].toLowerCase() : '';
  }

  // The repo a call was aimed at, pulled straight out of the URL. Free, and it
  // is the axis that separates a crawl from browsing: an estate crawl touches
  // many repos, browsing touches one. Null where the URL carries no repo, which
  // is honest rather than awkward: a GraphQL POST names its repo in the body,
  // and the ledger does not read bodies.
  function repoOf(url) {
    const s = String(url || '');
    let m = s.match(/api\.github\.com\/repos\/([^/?#]+)\/([^/?#]+)/);
    if (m) return m[1] + '/' + m[2];
    m = s.match(/raw\.githubusercontent\.com\/([^/?#]+)\/([^/?#]+)/);
    if (m) return m[1] + '/' + m[2];
    m = s.match(/\/\/([^./?#]+)\.github\.io\/([^/?#]+)/);
    if (m) return m[1] + '/' + m[2];
    return null;
  }

  // { host, group, label } for one URL. `group` is the roll-up key, `label` its
  // human name. Anything unrecognized groups under its own hostname rather than
  // a catch-all, so a page pulling from somewhere unexpected says where.
  function classify(url, entry) {
    // A call carrying `via` was the loader fetching own code or data through
    // gh.load()/read(). It hits the same contents/ endpoint as everything else,
    // so nothing in the URL could tell you, and the difference is the one a
    // reader actually wants: the library pulling itself in, versus the page
    // reading something.
    if (entry && entry.via) return { host: 'api.github.com', group: 'load', label: 'code & data loads' };
    const s = String(url || '');
    const host = hostOf(s);
    if (host === 'api.github.com') {
      for (const [re, group, label] of API_SHAPES) if (re.test(s)) return { host, group, label };
      return { host, group: 'api', label: 'GitHub API' };
    }
    for (const [h, group, label] of HOSTS) if (host === h) return { host, group, label };
    if (!host) return { host: '', group: 'page', label: 'this page' };
    return { host, group: host, label: host };
  }

  // A readable name for a URL row. jsDelivr's /combine/ URLs carry every
  // package in the path and are the widest rows on the boot table, so they
  // collapse to "first +N" rather than wrapping over four lines.
  function label(url) {
    const s = String(url || '');
    try {
      const u = new URL(s, 'https://x.invalid');
      if (/\/combine\//.test(u.pathname)) {
        const parts = u.pathname.replace(/^\/combine\//, '').split(',');
        const first = (parts[0] || '').replace(/^npm\//, '').replace(/^gh\//, '');
        return parts.length > 1 ? first + ' +' + (parts.length - 1) : first;
      }
      const segs = u.pathname.split('/').filter(Boolean);
      if (!segs.length) return u.hostname || s;
      const last = segs[segs.length - 1];
      // A generic filename names nothing on its own, and a list of eight rows
      // all reading "style.css" is worse than no list: borrow the folder. Seen
      // for real on the first render of the Boot band, where daisyUI's
      // per-component stylesheets collapsed into one repeated word.
      if (segs.length > 1 && /^(index|main|style|styles|bundle)\.[a-z]+$/i.test(last)) return segs.slice(-2).join('/');
      return last;
    } catch (e) { return s; }
  }

  // ── Boot: the Resource Timing read ────────────────────────────────────────
  // One row per resource the browser fetched declaratively or otherwise, with
  // its state resolved to one of three words. `state` is the whole point: a
  // number without it is a claim the data does not support.
  //
  //   network      real bytes crossed the wire
  //   cached       served locally; the body size is known, the transfer was 0
  //   undisclosed  cross-origin with no Timing-Allow-Origin; size unknowable
  function bootRow(e) {
    const wire = num(e.transferSize);
    const enc = num(e.encodedBodySize);
    const dec = num(e.decodedBodySize);
    const undisclosed = wire === 0 && enc === 0 && dec === 0;
    const cached = !undisclosed && wire === 0 && dec > 0;
    const c = classify(e.name);
    return {
      name: String(e.name || ''),
      short: label(e.name),
      group: e.entryType === 'navigation' ? 'document' : bootGroup(e, c),
      host: c.host,
      kind: e.initiatorType || e.entryType || '',
      wire: undisclosed ? null : wire,
      decoded: undisclosed ? null : dec,
      ms: num(e.duration),
      start: num(e.startTime),
      state: undisclosed ? 'undisclosed' : (cached ? 'cached' : 'network'),
    };
  }

  // Boot rows group by ROLE, not by host, because the question the band answers
  // is "what did this page spend its weight on": the app's own code, the
  // third-party CSS and JS it stands on, the fonts, the document itself.
  function bootGroup(e, c) {
    const n = String(e.name || '');
    if (/\.(woff2?|ttf|otf|eot)(\?|$)/i.test(n)) return 'font';
    if (c.group === 'cdn') return 'cdn';
    if (c.group === 'api' || c.group === 'raw') return 'api';
    if (/\.(png|jpe?g|gif|svg|webp|avif)(\?|$)/i.test(n)) return 'image';
    if (/\.css(\?|$)/i.test(n)) return 'css';
    if (/\.(m?js)(\?|$)/i.test(n) || e.initiatorType === 'script') return 'code';
    return 'other';
  }

  const GROUP_LABEL = {
    document: 'document', code: 'own code', css: 'stylesheet', cdn: 'CDN library',
    font: 'font', image: 'image', api: 'API', other: 'other',
  };

  function num(v) { return typeof v === 'number' && isFinite(v) ? v : 0; }

  // The whole boot read: rows heaviest first, plus the totals and the two
  // counts that qualify them. `ms` is the wall clock to the last resource's
  // end, not the sum of durations, since the loads overlap.
  function boot(entries, navEntry) {
    const src = [];
    if (navEntry) src.push({ ...navEntry, entryType: 'navigation', name: navEntry.name || 'document' });
    for (const e of entries || []) src.push(e);
    const rows = src.map(bootRow);
    const known = rows.filter(r => r.state !== 'undisclosed');
    return {
      rows: rows.sort((a, b) => (b.wire ?? -1) - (a.wire ?? -1)),
      wire: known.reduce((s, r) => s + (r.wire || 0), 0),
      decoded: known.reduce((s, r) => s + (r.decoded || 0), 0),
      ms: rows.reduce((m, r) => Math.max(m, r.start + r.ms), 0),
      count: rows.length,
      cached: rows.filter(r => r.state === 'cached').length,
      undisclosed: rows.filter(r => r.state === 'undisclosed').length,
    };
  }

  // Roll boot rows up by group for the summary line above the table.
  function bootGroups(rows) {
    const by = new Map();
    for (const r of rows || []) {
      const g = by.get(r.group) || { group: r.group, label: GROUP_LABEL[r.group] || r.group, count: 0, wire: 0, decoded: 0, undisclosed: 0 };
      g.count++;
      if (r.state === 'undisclosed') g.undisclosed++;
      else { g.wire += r.wire || 0; g.decoded += r.decoded || 0; }
      by.set(r.group, g);
    }
    return [...by.values()].sort((a, b) => b.wire - a.wire);
  }

  // ── API: the ledger read ──────────────────────────────────────────────────
  // Entries are what gh-boot's fetch wrapper recorded: { url, t, ms, status,
  // wire, error }. `wire` is null when the response carried no content-length,
  // and that stays null all the way to the display rather than becoming a zero
  // that quietly deflates a total.
  // A call that changes something on the other end, which is a different kind
  // of event from a read and has to be countable as one. Anything that is not
  // plainly GET or HEAD counts, including an absent method: the ledger records
  // what it saw, and "unknown" is nearer to a write than to a read for the
  // purpose of deciding whether to look.
  function isWrite(e) {
    const m = String((e && e.method) || 'GET').toUpperCase();
    return m !== 'GET' && m !== 'HEAD';
  }

  function apiGroups(entries) {
    const by = new Map();
    for (const e of entries || []) {
      const c = classify(e.url, e);
      const g = by.get(c.group) || { group: c.group, label: c.label, host: c.host, calls: 0, wire: 0, unknown: 0, ms: 0, errors: 0, cached: 0, writes: 0 };
      g.calls++;
      if (isWrite(e)) g.writes++;
      g.ms += num(e.ms);
      if (isFailed(e)) g.errors++;
      if (e.status === 304) g.cached++;
      if (typeof e.wire === 'number') g.wire += e.wire; else g.unknown++;
      by.set(c.group, g);
    }
    return [...by.values()].sort((a, b) => b.calls - a.calls);
  }

  // The same ledger cut the other way. Endpoint shape says WHAT was called;
  // this says WHERE it landed, and the two answer different halves of "what is
  // this pulling". Rows with no repo in the URL are collected under one bucket
  // rather than dropped, so the counts still add up to the total.
  function repoGroups(entries) {
    const by = new Map();
    for (const e of entries || []) {
      const repo = repoOf(e.url);
      const key = repo || '(no repo in the URL)';
      const g = by.get(key) || { repo: key, named: !!repo, calls: 0, wire: 0, unknown: 0, writes: 0, errors: 0 };
      g.calls++;
      if (isWrite(e)) g.writes++;
      if (isFailed(e)) g.errors++;
      if (typeof e.wire === 'number') g.wire += e.wire; else g.unknown++;
      by.set(key, g);
    }
    // Named repos first, heaviest first; the unattributable bucket last, since
    // it is a caveat rather than a finding.
    return [...by.values()].sort((a, b) =>
      (a.named === b.named) ? b.calls - a.calls : (a.named ? -1 : 1));
  }

  function apiTotals(entries) {
    const list = entries || [];
    const known = list.filter(e => typeof e.wire === 'number');
    return {
      calls: list.length,
      wire: known.reduce((s, e) => s + e.wire, 0),
      unknown: list.length - known.length,
      ms: list.reduce((s, e) => s + num(e.ms), 0),
      errors: list.filter(isFailed).length,
      writes: list.filter(isWrite).length,
      slowest: list.reduce((m, e) => Math.max(m, num(e.ms)), 0),
    };
  }

  // ── The header readout ────────────────────────────────────────────────────
  // One line, three facts, in the order they go wrong: what the load cost, what
  // browsing has added, and how much quota is left. The rate figure is omitted
  // rather than guessed when no response has carried the header.
  function summary({ boot: b, api: a, rate }) {
    const bits = [];
    // A load whose every row withheld its size has no weight to report. Saying
    // "0 B" there would be the strip's most confident wrong number, so it says
    // nothing and leaves the explanation to the band.
    if (b && b.count && b.undisclosed === b.count) bits.push('size undisclosed');
    else if (b && b.count) bits.push(fmtBytes(b.wire));
    if (a && a.calls) bits.push(a.calls + (a.calls === 1 ? ' call' : ' calls'));
    if (rate != null) bits.push(fmtCount(rate) + ' left');
    return bits.join(' · ');
  }

  // ── Resident: what is held locally ────────────────────────────────────────
  // Not traffic. Included because it is the same question ("how big is this
  // thing") and has no other home. Web Storage counts UTF-16 code units, so the
  // byte cost is twice the character count; keys count too.
  function storageRows(storage, name) {
    if (!storage) return null;
    let bytes = 0, keys = 0;
    const top = [];
    try {
      for (let i = 0; i < storage.length; i++) {
        const k = storage.key(i);
        const v = storage.getItem(k) || '';
        const b = (k.length + v.length) * 2;
        bytes += b; keys++;
        top.push({ key: k, bytes: b });
      }
    } catch (e) { return null; }
    top.sort((x, y) => y.bytes - x.bytes);
    return { name, keys, bytes, top: top.slice(0, 6) };
  }

  // ── Jobs: why the calls went out ──────────────────────────────────────────
  // gh-boot's job ledger (window.__jobs) names the work a page started on its
  // own and stamps every ledger row it can attribute with that job's id. These
  // read the two together, for the app's Traffic pane.

  // How a job ended, in a few words, from the primitives the collector kept.
  // The crawls' own conventions: { error } is a failure they reported rather
  // than threw, { skipped } a decline, { committed } a write or its absence.
  function jobOutcome(j) {
    if (!j) return '';
    if (j.state === 'running') return 'running';
    if (j.error) return 'failed: ' + j.error;
    const r = j.result || {};
    if (r.error) return 'failed: ' + r.error;
    if (r.skipped) return r.reason ? 'skipped: ' + r.reason : 'skipped';
    if (r.committed === true) return 'committed';
    if (r.committed === false) return 'no change';
    return 'done';
  }

  function addCall(g, e) {
    g.calls++;
    if (isWrite(e)) g.writes++;
    if (e.hidden) g.hiddenCalls++;
    if (isFailed(e)) g.errors++;
    if (typeof e.wire === 'number') { g.wire += e.wire; if (e.hidden) g.hiddenWire += e.wire; } else g.unknown++;
  }

  // The page's own files: the document and what its tags and styles pulled
  // (scripts, stylesheets, fonts, images), whenever they arrived. A call made
  // with fetch or XMLHttpRequest is left out, since the traffic ledger counts
  // it, and counting it here as well would weigh it twice.
  function pageFiles(entries, navEntry) {
    const own = (entries || []).filter(e => e.initiatorType !== 'fetch' && e.initiatorType !== 'xmlhttprequest');
    return boot(own, navEntry);
  }

  // The pane's two lists. `jobs` is every job in the ledger, newest first, its
  // counts taken from the job itself, which outlive the traffic ledger's cap.
  // `free` is the calls no job claimed, one row per view that was on screen
  // when they went out, so the two lists together account for every row the
  // ledger still holds. Free counts come from those rows and shrink with them,
  // which is why the pane reports the trimmed count beside them. Both lists
  // are newest first by when the row began, so a row keeps its place while
  // its calls arrive.
  function jobRows(jobs, entries, now) {
    const at = now || Date.now();
    const list = (jobs || []).map(j => ({
      key: 'job:' + j.id, kind: 'job', id: j.id, name: j.name, cause: j.cause || '',
      t: j.t, last: j.end || at, ms: (j.end || at) - j.t,
      running: j.state === 'running', failed: j.state === 'failed', outcome: jobOutcome(j),
      hidden: !!j.hidden, calls: j.calls || 0, wire: j.wire || 0, unknown: j.unknown || 0,
      errors: j.errors || 0, writes: j.writes || 0, hiddenCalls: j.hiddenCalls || 0, hiddenWire: j.hiddenWire || 0,
    })).sort((a, b) => (b.t - a.t) || (b.id - a.id));
    const by = new Map();
    for (const e of entries || []) {
      if (e.job != null) continue;
      const where = e.where || '';
      let g = by.get(where);
      if (!g) {
        g = { key: 'free:' + where, kind: 'free', where, t: e.t, last: e.t,
              calls: 0, wire: 0, unknown: 0, errors: 0, writes: 0, hiddenCalls: 0, hiddenWire: 0 };
        by.set(where, g);
      }
      g.t = Math.min(g.t, e.t);
      g.last = Math.max(g.last, e.t);
      addCall(g, e);
    }
    return { jobs: list, free: [...by.values()].sort((a, b) => b.t - a.t) };
  }

  // The page's own load, as one row beside the jobs: the files it loaded
  // (pageFiles) and the calls it made before the app had a view on screen
  // (`where` empty), so what opening the page cost compares on the same bars
  // with everything the page did after. `fileCalls` turns the files into rows
  // the calls table can take: a file's time is the page's
  // start plus its own offset, a cached file transferred nothing, and a file
  // whose server disclosed no size has none, never zero.
  function fileCalls(files, origin) {
    return ((files && files.rows) || []).map((r, i) => ({
      n: 'file:' + i, file: true, url: r.name, method: 'GET', kind: r.group,
      t: (origin || 0) + (r.start || 0), ms: Math.round(r.ms || 0),
      wire: r.state === 'undisclosed' ? null : r.wire, cached: r.state === 'cached',
      status: 0, error: null, job: null, where: '', hidden: false,
    }));
  }
  function loadRow(files, entries, origin) {
    const f = files || {};
    const g = { key: 'load', kind: 'load', name: 'Page load', t: origin || 0, last: origin || 0,
                ms: f.ms || 0, files: f.count || 0, cached: f.cached || 0,
                calls: 0, wire: 0, unknown: 0, errors: 0, writes: 0, hiddenCalls: 0, hiddenWire: 0 };
    const early = (entries || []).filter(e => e.job == null && !e.where);
    for (const e of fileCalls(f, origin).concat(early)) {
      addCall(g, e);
      g.last = Math.max(g.last, e.t || 0);
    }
    return g;
  }

  // The browser's calls over time, in bins. The traffic log
  // (lib/kits/traffic-log.js) adds each tab's own calls to stores in
  // localStorage, so the record outlives a reload and adds up every app tab
  // in this browser. A store holds bins of one size, `step` minutes, keyed by
  // the bin's start on the reader's clock ('YYYY-MM-DDTHH' for an hour,
  // 'YYYY-MM-DDTHH:MM' for less; `offset` is minutes behind UTC, as
  // getTimezoneOffset gives it). A bin counts calls, those made while the tab
  // was hidden, the bytes known, the failures, and the calls by owner
  // (`o.owner(e)`: a job's name, or the view on screen).
  //
  // RANGES are the Traffic pane's options, and the stores keep exactly what
  // they draw: `n` bars of `span` minutes each, read from the store whose
  // bins are `step` minutes. So the options state how far back the browser's
  // record goes, and the record goes no further.
  const MIN = 60000;
  const RANGES = [
    { key: 'day', label: '24 hours', store: 'quarters', step: 15, span: 15, n: 96 },
    { key: 'week', label: '7 days', store: 'hours', step: 60, span: 120, n: 84 },
  ];
  // How long a store keeps its bins: the longest range it serves, and a bar.
  const keepFor = (store) => RANGES.filter(r => r.store === store)
    .reduce((m, r) => Math.max(m, (r.n + 1) * r.span * MIN), 0);
  const floorTo = (t, mins, offset = 0) => {
    const s = mins * MIN, off = offset * MIN;
    return Math.floor((t - off) / s) * s + off;
  };
  const binKey = (t, step = 60, offset = 0) =>
    new Date(floorTo(t, step, offset) - offset * MIN).toISOString().slice(0, step < 60 ? 16 : 13);
  // A key back to the time its bin starts.
  const binStart = (key, offset = 0) => Date.parse(key + (key.length > 13 ? 'Z' : ':00Z')) + offset * MIN;
  const emptyBin = () => ({ calls: 0, hidden: 0, wire: 0, errors: 0, by: {} });
  // BY CALLER, GitHub API calls only. A bin's `callers` maps the code that
  // made a call (callerOf) to [calls, 304s, failures]. A bin names at most
  // CALLER_CAP callers; a call from any further one is counted under
  // 'other', so a run of distinct names cannot grow the store.
  const CALLER_CAP = 16;
  const isApi = (e) => /^https:\/\/api\.github\.com\//.test(String(e && e.url || ''));
  // Who made a call: the code the ledger named (gh-boot.js, "Which code made
  // a call"), else its owner in brackets, a job or a view, where no frame
  // could be read.
  const defaultOwner = (e) => e.job != null ? 'job ' + e.job : e.where ? 'view ' + e.where : 'page load';
  const callerOf = (e, owner = defaultOwner) => e.caller || '(' + owner(e) + ')';
  function addBins(bins, rows, o = {}) {
    const owner = o.owner || defaultOwner;
    for (const e of rows || []) {
      const b = bins[binKey(e.t, o.step, o.offset)] ||= emptyBin();
      b.calls++;
      if (e.hidden) b.hidden++;
      if (typeof e.wire === 'number') b.wire += e.wire;
      if (isFailed(e)) b.errors++;
      const who = owner(e);
      b.by[who] = (b.by[who] || 0) + 1;
      if (o.callers !== false && isApi(e)) {
        const c = b.callers ||= {};
        let k = callerOf(e, owner);
        if (!c[k] && Object.keys(c).filter(x => x !== 'other').length >= CALLER_CAP) k = 'other';
        const v = c[k] ||= [0, 0, 0];
        v[0]++;
        if (e.status === 304) v[1]++;
        if (isFailed(e)) v[2]++;
      }
    }
    return bins;
  }
  // Bins older than `o.keep` milliseconds go.
  function pruneBins(bins, now, o = {}) {
    const oldest = binKey(now - o.keep, o.step, o.offset);
    for (const k of Object.keys(bins)) if (k < oldest) delete bins[k];
    return bins;
  }
  // The by-caller table's ranges, each read from the store that holds it.
  // 'hour' serves the Traffic page's Now tab, which names the last hour's
  // busiest callers; the by-caller table offers the other two.
  const CALLER_RANGES = [
    { key: 'day', label: '24 hours', store: 'quarters', step: 15, minutes: 24 * 60 },
    { key: 'week', label: '7 days', store: 'hours', step: 60, minutes: 7 * 24 * 60 },
    { key: 'hour', label: '1 hour', store: 'quarters', step: 15, minutes: 60 },
  ];
  // The callers of a range, busiest first: { who, calls, n304, failed }.
  function callerRows(bins, now, rangeKey, offset = 0) {
    const r = CALLER_RANGES.find(x => x.key === rangeKey) || CALLER_RANGES[0];
    const from = binKey(now - r.minutes * MIN, r.step, offset);
    const sum = {};
    for (const [k, b] of Object.entries(bins || {})) {
      if (k <= from || !b.callers) continue;
      for (const [who, v] of Object.entries(b.callers)) {
        const s = sum[who] ||= { who, calls: 0, n304: 0, failed: 0 };
        s.calls += v[0] || 0; s.n304 += v[1] || 0; s.failed += v[2] || 0;
      }
    }
    return Object.values(sum).sort((a, b) => b.calls - a.calls || a.who.localeCompare(b.who));
  }

  // ── Tripwires ─────────────────────────────────────────────────────────
  // Patterns that have meant a runaway, flagged and never acted on: the same
  // URL asked again and again, failures in a row, and a minute far busier
  // than the hour before it. `rows` is one tab's call ledger, `baseline` the
  // browser's mean API calls a minute over the hour before (counterBaseline).
  // Each flag has a `key` that stays the same while the pattern lasts, so a
  // watcher can report it once.
  const TRIPWIRES = {
    repeat: { n: 10, ms: MIN, label: 'same URL 10+ times in a minute' },
    failing: { n: 5, label: '5+ GitHub failures in a row (403, 429, 5xx, no answer)' },
    burst: { n: 100, times: 4, ms: MIN, label: '100+ calls in a minute, and 4× the last hour\'s rate' },
  };
  const isHardFail = (e) => !!e.error || e.status === 403 || e.status === 429 || e.status >= 500;
  function tripwires(rows, now, o = {}) {
    const api = (rows || []).filter(isApi);
    const own = o.owner || defaultOwner, who = (e) => callerOf(e, own);
    const out = [];
    const recent = api.filter(e => now - e.t <= MIN && e.t <= now);
    const byUrl = {};
    for (const e of recent) {
      const k = (e.method || 'GET') + ' ' + e.url + (e.op ? ' ' + e.op : '');
      (byUrl[k] ||= []).push(e);
    }
    for (const [k, list] of Object.entries(byUrl)) {
      if (list.length < TRIPWIRES.repeat.n) continue;
      out.push({ kind: 'repeat', key: 'repeat ' + k, n: list.length, caller: who(list[list.length - 1]),
        detail: list.length + '× ' + k.replace(/^GET /, '').replace('https://api.github.com/', '') + ' in a minute' });
    }
    const settled = api.filter(e => e.status || e.error);
    let streak = 0;
    for (let i = settled.length - 1; i >= 0 && isHardFail(settled[i]); i--) streak++;
    if (streak >= TRIPWIRES.failing.n) {
      const last = settled[settled.length - 1], first = settled[settled.length - streak];
      const callers = [...new Set(settled.slice(-streak).map(who))];
      out.push({ kind: 'failing', key: 'failing ' + first.n, n: streak, caller: callers.join(', '),
        detail: streak + ' failed in a row, last ' + (last.error ? 'no answer' : last.status) });
    }
    // The baseline counts the calls GitHub's hourly limit does, so these are
    // the same ones.
    const base = o.baseline || 0, core = recent.filter(isCoreCall);
    if (core.length >= TRIPWIRES.burst.n && core.length >= TRIPWIRES.burst.times * base) {
      const tally = {};
      for (const e of core) { const c = who(e); tally[c] = (tally[c] || 0) + 1; }
      const top = Object.entries(tally).sort((a, b) => b[1] - a[1]);
      out.push({ kind: 'burst', key: 'burst ' + Math.floor(now / (10 * MIN)), n: core.length, caller: top[0][0],
        detail: core.length + ' calls in a minute against ' + Math.round(base) + ' a minute over the hour before; ' +
          top.slice(0, 3).map(([c, n]) => c + ' ' + n).join(', ') });
    }
    return out;
  }
  // The browser's mean API calls a minute over the hour before `now`, from
  // the counter store's `mine` (counterBins).
  function counterBaseline(store, now) {
    const from = counterKey(now - 61 * MIN), to = counterKey(now - MIN);
    let n = 0;
    for (const [k, v] of Object.entries(store || {})) if (k >= from && k < to) n += v.mine || 0;
    return n / 60;
  }
  // A range's bars, oldest first, the current one last: each with its start
  // and end and the sum of the store's bins inside it, empty where nothing
  // was counted.
  function lastBins(bins, now, range, offset = 0) {
    const { step, span, n } = range;
    const current = floorTo(now, span, offset);
    return Array.from({ length: n }, (_, i) => {
      const t0 = current - (n - 1 - i) * span * MIN;
      const bar = { t0, t1: t0 + span * MIN, key: binKey(t0, span, offset), ...emptyBin() };
      for (let t = t0; t < bar.t1; t += step * MIN) {
        const b = (bins || {})[binKey(t, step, offset)];
        if (!b) continue;
        bar.calls += b.calls || 0; bar.hidden += b.hidden || 0;
        bar.wire += b.wire || 0; bar.errors += b.errors || 0;
        for (const [who, c] of Object.entries(b.by || {})) bar.by[who] = (bar.by[who] || 0) + c;
      }
      return bar;
    });
  }
  // A normal day, for the Traffic page's Day tab to compare the last 24
  // hours with: the mean calls a day over the days before them, up to 7, read
  // from the hours store. Only whole days the record covers count, so a record
  // younger than two days gives null.
  function dayBaseline(hours, now, offset = 0) {
    const DAY = 24 * 60 * MIN, end = floorTo(now, 60, offset) - 23 * 60 * MIN;
    const start = recordStart(hours, offset);
    if (start == null) return null;
    const days = Math.min(7, Math.floor((end - start) / DAY));
    if (days < 1) return null;
    const from = binKey(end - days * DAY, 60, offset), to = binKey(end, 60, offset);
    let n = 0;
    for (const [k, b] of Object.entries(hours || {})) if (k >= from && k < to) n += b.calls || 0;
    return { mean: n / days, days };
  }
  // When the store's record begins: its oldest bin's start, or null.
  function recordStart(bins, offset = 0) {
    const keys = Object.keys(bins || {}).sort();
    return keys.length ? binStart(keys[0], offset) : null;
  }
  // A round top for a lane's scale: 1, 2 or 5 times a power of ten.
  function niceMax(v) {
    if (!(v > 0)) return 0;
    const p = Math.pow(10, Math.floor(Math.log10(v)));
    return [1, 2, 5, 10].map(m => m * p).find(m => m >= v);
  }
  // Where a range's axis is marked, as bar indexes: `line` on a boundary the
  // reader keeps time by (midnight), `label` where the axis is named. A day is
  // named every `every` hours; a week names each day at its midnight.
  function axisMarks(bars, range, every = 3) {
    const marks = [];
    bars.forEach((b, i) => {
      const d = new Date(b.t0), h = d.getHours(), m = d.getMinutes();
      const midnight = h === 0 && m === 0;
      if (range.key === 'day') {
        if (m === 0 && h % every === 0) marks.push({ i, t: b.t0, line: midnight, label: 'hour' });
      } else if (midnight) marks.push({ i, t: b.t0, line: true, label: 'weekday' });
    });
    return marks;
  }

  // What one reader of a tab's ledger has not seen, each row once and settled.
  // `at` is what the reader got last time: `after`, the highest `n` it has looked
  // at, and `pending`, the `n`s it left waiting. A call still in flight is passed
  // over and given once it settles, so one slow call holds back nothing behind
  // it, or as it is once it has waited `stale` ms. `lost` counts the rows trimmed
  // from the ledger (gh-boot.js caps it at 400) before they were looked at.
  // Returns { rows, after, pending, lost }.
  function settled(ledger, at, now, stale = 120000) {
    const { after = 0, pending = [] } = at || {}, list = ledger || [];
    const waiting = new Set(pending), rows = [], left = [];
    let last = after;
    for (const e of list) {
      if (!(e.n > after) && !waiting.has(e.n)) continue;
      last = Math.max(last, e.n);
      if (!e.status && !e.error && now - e.t < stale) left.push(e.n); else rows.push(e);
    }
    return { rows, after: last, pending: left, lost: list.length && list[0].n > after + 1 ? list[0].n - after - 1 : 0 };
  }

  // The ledger rows behind one of jobRows' rows, newest first.
  function rowCalls(entries, row) {
    if (!row) return [];
    const mine = row.kind === 'job'
      ? (e => e.job === row.id)
      : (e => e.job == null && (e.where || '') === row.where);
    return (entries || []).filter(mine).sort((a, b) => b.t - a.t);
  }

  // The header's figures for the whole tab: every call since the page loaded,
  // how many of them went out while it was hidden, and how many a job claimed.
  // Calls and bytes come from the running totals; the hidden and claimed
  // shares can only be read off rows still in the ledger, so they say so.
  // A 404 is `notFound`, usually the app checking for a file a repo does not
  // keep. An error (`errors`, `failed`) is another status of 400 or more, or no
  // answer.
  function isNotFound(e) { return !e.error && e.status === 404; }
  function isFailed(e) { return !!e.error || (e.status >= 400 && e.status !== 404); }
  function tabTotals(totals, entries, jobs) {
    const t = totals || {};
    const rows = entries || [];
    return {
      calls: t.calls || 0, wire: t.wire || 0, unknown: t.unknown || 0, errors: t.errors || 0,
      writes: t.writes || 0, trimmed: t.trimmed || 0,
      held: rows.length,
      notFound: rows.filter(isNotFound).length,
      failed: rows.filter(isFailed).length,
      hidden: rows.filter(e => e.hidden).length,
      claimed: rows.filter(e => e.job != null).length,
      jobs: (jobs || []).length,
      running: (jobs || []).filter(j => j.state === 'running').length,
    };
  }

  // The live read, for a browser: this page's Resource Timing entries and its
  // navigation entry, folded by `fold` (boot or pageFiles). Kept apart from the
  // pure functions above so the analysis tests without a performance object.
  function readLive(fold) {
    try {
      const nav = performance.getEntriesByType('navigation')[0];
      const res = performance.getEntriesByType('resource');
      return fold(res, nav ? {
        name: nav.name, transferSize: nav.transferSize, encodedBodySize: nav.encodedBodySize,
        decodedBodySize: nav.decodedBodySize, duration: nav.duration, startTime: 0,
        initiatorType: 'navigation',
      } : null);
    } catch (e) { return fold([], null); }
  }


  // The user's counter, minute by minute. GitHub counts REST calls per user,
  // not per browser, so the browser's own bins cannot say whether a burst was
  // this browser's. The traffic log reads GET /rate_limit (which GitHub does
  // not count) about two seconds into each minute, into a store keyed by UTC
  // minute ('YYYY-MM-DDTHH:MM'): { used, reset, at } where sampled, and
  // `mine`, the core calls this browser's app tabs sent that minute.
  //
  // A bin's `spent` is the rise in `used` between two samples, or `used`
  // itself where the window reset in between, put in the minute that holds
  // the midpoint of the two readings: a sample at 7:03:02 closes 7:02. `gap`
  // marks a rise read across more than two minutes, so it may have been spent
  // in any of them. `mine` is not a part of `spent`: a reply the browser's
  // own cache revalidated reaches the page as a 200 and is counted in `mine`,
  // but GitHub charges nothing for it, so `mine` can exceed `spent`.
  const counterKey = (t) => new Date(Math.floor(t / MIN) * MIN).toISOString().slice(0, 16);
  const isCoreCall = (e) => /^https:\/\/api\.github\.com\//.test(String(e.url || ''))
    && !/\/(graphql|rate_limit)(?:$|[/?])/.test(e.url) && e.status !== 304;
  function counterBins(store, now, minutes = 60, step = 1) {
    const at = (k, s) => s.at || Date.parse(k + 'Z') + MIN / 2;
    const samples = Object.keys(store || {}).sort()
      .filter(k => typeof store[k].used === 'number').map(k => ({ ...store[k], at: at(k, store[k]) }));
    const spent = {};
    for (let i = 1; i < samples.length; i++) {
      const p = samples[i - 1], s = samples[i];
      const k = counterKey((p.at + s.at) / 2), o = (spent[k] ||= { spent: 0, gap: false });
      o.spent += p.reset === s.reset ? Math.max(0, s.used - p.used) : s.used;
      o.gap = o.gap || s.at - p.at > 2 * MIN;
    }
    const end = Math.floor(now / MIN) * MIN, out = [];
    for (let i = minutes / step - 1; i >= 0; i--) {
      const t0 = end - (i * step + step - 1) * MIN;
      const b = { t: t0, key: counterKey(t0), spent: null, mine: 0, gap: false };
      for (let j = 0; j < step; j++) {
        const k = counterKey(t0 + j * MIN), sp = spent[k];
        b.mine += store?.[k]?.mine || 0;
        if (sp) { b.spent = (b.spent || 0) + sp.spent; b.gap = b.gap || sp.gap; }
      }
      out.push(b);
    }
    return out;
  }
  // The newest sample, for the line above the strip.
  function counterLatest(store) {
    const k = Object.keys(store || {}).filter(k => typeof store[k].used === 'number').sort().pop();
    return k ? { key: k, ...store[k] } : null;
  }
  // What a counter strip draws, for the app's Traffic view and the floor
  // panel's Traffic page alike: the bins, a scale both bars share, the newest
  // sample, and the range's two sums.
  const COUNTER_RANGES = [
    { key: 'hour', label: '1 hour', minutes: 60, step: 1 },
    { key: 'six', label: '6 hours', minutes: 360, step: 5 },
  ];
  function counterStrip(store, now, rangeKey) {
    const r = COUNTER_RANGES.find(x => x.key === rangeKey) || COUNTER_RANGES[0];
    const bins = counterBins(store, now, r.minutes, r.step);
    const top = bins.reduce((m, b) => Math.max(m, b.spent || 0, b.mine), 0);
    return {
      range: r.key, step: r.step, bins, latest: counterLatest(store),
      max: top ? niceMax(top) : 0,
      spent: bins.reduce((n, b) => n + (b.spent || 0), 0),
      sampled: bins.some(b => b.spent != null),
      mine: bins.reduce((n, b) => n + b.mine, 0),
    };
  }

  // The strip's words, shared by both places that draw it.
  const clock = (t) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  function counterFig(c) {
    const l = c && c.latest;
    if (!l) return 'not sampled yet';
    const span = c.range === 'six' ? 'last 6 hours' : 'last hour';
    return [
      l.used.toLocaleString() + (l.limit ? ' of ' + l.limit.toLocaleString() : '') + ' used',
      'resets ' + clock(l.reset * 1000),
      span + ': ' + (c.sampled ? c.spent.toLocaleString() + ' charged' : 'nothing measured'),
      c.mine.toLocaleString() + ' sent from this browser',
    ].join(' · ');
  }
  function counterTip(b, step = 1) {
    const at = clock(b.t) + (step > 1 ? ' to ' + clock(b.t + step * MIN) : '');
    const sent = b.mine + ' sent from this browser';
    if (b.spent == null) return at + ': not measured, ' + sent;
    return at + ': ' + b.spent + ' charged' + (b.gap ? ' (read across a gap in sampling)' : '') + ', ' + sent;
  }
  // What each figure counts and where it is read, for the strip's tooltips.
  const COUNTER_SOURCE = {
    head: "GitHub's core rate counter for your account, read from api.github.com/rate_limit about two seconds into each minute by an open app tab and kept in this browser's localStorage. Every browser, Action and daemon that uses your token adds to it.",
    charged: "The rise in GitHub's counter across the minute: everything your account was charged, from anywhere.",
    sent: "Calls to api.github.com that this browser's app tabs sent, from each tab's call ledger. A reply the browser's cache revalidated is counted here but not charged.",
  };

  window.Traffic = {
    fmtBytes, fmtMs, fmtSpan, fmtCount, clock,
    classify, label, hostOf, isWrite, repoOf, repoGroups,
    boot, bootGroups, bootRow, GROUP_LABEL,
    apiGroups, apiTotals,
    summary, storageRows,
    jobOutcome, jobRows, rowCalls, tabTotals, settled, pageFiles, isNotFound, isFailed, fileCalls, loadRow,
    RANGES, keepFor, binKey, binStart, emptyBin, addBins, pruneBins, lastBins, recordStart, dayBaseline, niceMax, axisMarks,
    CALLER_CAP, CALLER_RANGES, isApi, callerOf, callerRows,
    TRIPWIRES, tripwires, counterBaseline,
    counterKey, isCoreCall, counterBins, counterLatest, COUNTER_RANGES, counterStrip, counterFig, counterTip, COUNTER_SOURCE,

    // Live reads (readLive above).
    readBoot() { return readLive(boot); },
    readFiles() { return readLive(pageFiles); },
  };
})();
