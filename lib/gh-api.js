if (typeof window !== 'undefined' && !window.__consoleLogs) {
  // What was logged, as one line of text: an Error by its message and stack,
  // which JSON would print as {}. kits/console.js uses the same one.
  // An element by its opening tag: Alpine hands one to console.warn with each expression
  // that fails, and keeps on it the scope it runs in, which JSON would follow through
  // everything the page holds.
  const node = window.__logNode = (key, v) => (v && v.nodeType ? (v.nodeType === 1 ? v.cloneNode(false).outerHTML.replace(/<\/[^<]*>$/, '') : v.nodeName) : v);
  const text = window.__logText = (args) => args.map((a) => {
    if (a && a.nodeType) return node('', a);
    if (a instanceof Error || (a && typeof a.stack === 'string' && 'message' in a)) {
      const says = `${a.name || 'Error'}: ${a.message}`;
      return !a.stack || a.stack.includes(says) ? a.stack || says : says + '\n' + a.stack;
    }
    try { return typeof a === 'object' && a !== null ? JSON.stringify(a, node) : String(a); }
    catch (e) { return String(a); }
  }).join(' ');
  const keep = (level, msg, uncaught) => {
    const entry = { level, msg, time: Date.now(), ...(uncaught && { uncaught }) }, all = window.__consoleLogs;
    all.push(entry);
    if (all.length > 1000) all.shift();
    window.dispatchEvent(new CustomEvent('consolelog', { detail: entry }));
  };
  window.__consoleLogs = [];
  ['log', 'warn', 'error', 'info'].forEach(level => {
    const orig = console[level];
    console[level] = (...args) => { keep(level, text(args)); orig.apply(console, args); };
  });
  window.addEventListener('error', e => {
    const msg = e.message || String(e);
    keep(/^ResizeObserver loop /.test(msg) ? 'warn' : 'error', msg, true);
  });
  // A rejected dynamic import() (e.g. cm6's module load) surfaces here, not via
  // 'error'. Capturing it means __consoleLogs carries the cause next time.
  window.addEventListener('unhandledrejection', e => {
    const r = e.reason;
    keep('error', 'Unhandled rejection: ' + ((r && (r.message || r.stack)) || String(r)), true);
  });
}

// THE SELECTION (docs/loader.md, "The selection"). A link can say, for every
// repository a page reads, which ref to read it at:
//
//   refs=owner/repo@ref            the whole repository
//   refs=owner/repo@ref:path       one file
//   refs=owner/repo@ref:dir/       everything under a folder
//
// repeatable, most specific entry first. window.__refs holds the entries the
// LINK named ({"owner/repo": ref, "owner/repo:path": ref}); it is what a page
// forwards to a nested view. window.__refsImplied holds what the displayed
// page implies without being asked (its own repository at the ref it was read
// at, and the Web Tools version it booted); it is never forwarded.
// window.__refFor(repo, path, pathOnly) answers from both, path entries first.
//
// The renderer (pages/toss-render.html), the top-mode launcher and the
// budget-drs app stamp all three into the documents they mount. A deployed
// page has none, so this installs them from the page's own address, where
// `?use=<ref>` is the web-tools entry spelled short. Three copies of the
// resolver exist (here, the renderer's prelude, the launcher) and
// node/test/refs-select.test.mjs holds them to one behaviour.
if (typeof window !== 'undefined' && !window.__refFor) {
  if (!window.__refs) {
    const E = {};
    try {
      const q = new URLSearchParams(location.search);
      for (const v of q.getAll('refs')) {
        const m = String(v).match(/^([^/@:\s]+\/[^/@:\s]+)@([^:]+?)(?::(.+))?$/);
        if (m) E[m[3] ? m[1] + ':' + m[3].replace(/^\/+/, '') : m[1]] = m[2];
      }
      const use = q.get('use');
      if (use && !E['mehrlander/web-tools']) E['mehrlander/web-tools'] = use;
    } catch (e) {}
    window.__refs = E;
    // What imported this as a blob, or stamped __refs, has asked own-version.js
    // about these; at its own address this file asks before anything of them runs.
    const asked = Object.entries(E).map(([k, ref]) => [k.split(':')[0], ref]);
    if (asked.length && /^(https?|file):/.test(import.meta.url)) await import('../lib/own-version.js').then(m => m.own(asked));
  }
  if (!window.__refsImplied) window.__refsImplied = {};
  window.__refFor = function (repo, path, pathOnly) {
    var E = window.__refs || {}, I = window.__refsImplied || {}, own = Object.prototype.hasOwnProperty;
    repo = String(repo || ''); path = String(path == null ? '' : path).replace(/^\/+/, '');
    var best = '', n = -1;
    for (var k in E) {
      if (!own.call(E, k)) continue;
      var i = k.indexOf(':');
      if (i < 0 || k.slice(0, i) !== repo) continue;
      var p = k.slice(i + 1);
      if (p.length > n && (p === path || (p.charAt(p.length - 1) === '/' && path.slice(0, p.length) === p))) { best = E[k]; n = p.length; }
    }
    if (best || pathOnly) return best;
    return (own.call(E, repo) && E[repo]) || (own.call(I, repo) && I[repo]) || '';
  };
}

// The name a loaded file runs under, for its sourceURL comment: the path
// without a query, and nothing that could end the comment's line.
// `loading` marks a library file that did not arrive, which gh-auth.js says on
// the page when nothing catches it.
const notLoaded = (path, why) => Object.assign(new Error(`Failed to load script ${path}: ${why}`), { loading: path });
const sourceName = (p) => String(p || '').replace(/[\s?#][\s\S]*$/, '');

// A request memo must distinguish credentials, not merely authenticated from
// anonymous. Keep the token-to-scope table module-private so memo keys expose
// neither a private token nor a lossy hash of one. memoClear() drops both.
const authScopes = new Map();
let nextAuthScope = 1;
const authScope = (authorization) => {
  if (!authorization) return 'anon';
  if (!authScopes.has(authorization)) authScopes.set(authorization, `auth-${nextAuthScope++}`);
  return authScopes.get(authorization);
};
const memoHeaderIdentity = (base, override) => {
  // fetch() replaces, rather than merges, `headers` when opts supplies it, so
  // derive the cache identity from the same header set the network will see.
  // Keep Authorization out of the printable key and sort the rest so object
  // insertion order cannot split otherwise identical reads.
  const source = override || base || {};
  const entries = [];
  const HeaderBag = globalThis.Headers;
  if (typeof HeaderBag === 'function') {
    new HeaderBag(source).forEach((value, key) => entries.push([key, value]));
  } else if (typeof source.forEach === 'function') {
    source.forEach((value, key) => entries.push([key, value]));
  } else if (Array.isArray(source)) {
    entries.push(...source);
  } else {
    entries.push(...Object.entries(source));
  }
  let authorization = '';
  const publicHeaders = [];
  for (const [key, value] of entries) {
    if (String(key).toLowerCase() === 'authorization') authorization = String(value);
    else publicHeaders.push([String(key).toLowerCase(), String(value)]);
  }
  publicHeaders.sort(([a], [b]) => a.localeCompare(b));
  return { authorization, signature: JSON.stringify(publicHeaders) };
};
const withIfNoneMatch = (base, override, etag) => {
  if (!etag) return null;
  const source = override || base || {};
  const HeaderBag = globalThis.Headers;
  if (typeof HeaderBag === 'function' && source instanceof HeaderBag) {
    if (source.has('if-none-match')) return null;
    const next = new HeaderBag(source);
    next.set('If-None-Match', etag);
    return next;
  }
  if (Array.isArray(source)) {
    if (source.some(([k]) => String(k).toLowerCase() === 'if-none-match')) return null;
    return [...source, ['If-None-Match', etag]];
  }
  if (typeof source.forEach === 'function') {
    let has = false;
    source.forEach((_v, k) => { if (String(k).toLowerCase() === 'if-none-match') has = true; });
    if (has) return null;
    const entries = [];
    source.forEach((v, k) => entries.push([k, v]));
    entries.push(['If-None-Match', etag]);
    return Object.fromEntries(entries);
  }
  if (Object.keys(source).some(k => k.toLowerCase() === 'if-none-match')) return null;
  return { ...source, 'If-None-Match': etag };
};

export default class GH {
  // Read options for a read whose answer feeds a write, passed to get() or req().
  //
  // GitHub sends `Cache-Control: private, max-age=60` on an API read, so the
  // browser answers a repeat GET of the same URL from its HTTP cache for the
  // next minute with no request at all. Measured 2026-08-13 against a to-do
  // check-off in the app's Lists pane: the write landed
  // (web-tools-private 26fe0960), and every write to that path for the rest of
  // the minute failed with `409 does not match db348d1…`, the blob sha of the
  // version the pane had loaded. gh-store's conflict recovery is built to
  // refetch the current sha and retry, and it did, four times, each time being
  // handed the same dead sha out of the cache. A recovery path that re-reads
  // through the cache it is recovering from cannot converge.
  //
  // This is the same failure as the `?use=` loaders' (node/test/
  // use-ref-no-store.test.mjs): a URL whose content moved under a cache keyed
  // on the URL. Named once, as a constant, because the fix is a single option
  // in a call that otherwise looks correct, which is how it went missing.
  static FRESH = { cache: 'no-store' };

  constructor(conf = {}) {
    this.token = conf.token || '';
    this.repo = conf.repo || '';
    // THE REF AND THE READ REF (docs/loader.md, "The selection"). `ref` keeps
    // the meaning it has always had: the ref the caller named, else main. It is
    // the branch every write targets, and the ref a write reads its conflict
    // sha at, so no preview can move a write.
    //
    // A client whose caller named NO ref (the key absent, not '') reads where
    // the page's selection puts its repository instead: readRef() consults
    // window.__refFor, which answers the link's map (refs=owner/repo@ref, and
    // path entries) and then what the displayed page implies. '' is not
    // absent: four writers pass `ref: x || ''` and rely on it meaning main.
    // Assigning `gh.ref` later pins the client the same way naming it did.
    // `follow` is for a boot client whose ref IS the selection already; it
    // still honours path entries.
    this._ref = conf.ref || 'main';
    this._pinned = conf.ref != null && !conf.follow;
    this._pathsOnly = conf.ref != null && !!conf.follow;
    // Prefix prepended to non-http load() paths, so gh.load('kits/x.js')
    // resolves against the loader's own folder (e.g. 'lib/'). Set by the
    // auto-bootstrap from the ref-URL; defaults to '' for repo-root loads.
    this.loadBase = conf.loadBase || '';
  }

  async load(path) {
    // In-flight tally for the boot's load-race guard (gh-boot.js): while a
    // page's chain is still loading, a fallback Alpine started over it would
    // init inline x-data against helpers that have not arrived. Counted on the
    // CLASS so every instance's loads pool into one answer, with _loadQuietAt
    // marking the last completion: the guard demands a beat of silence rather
    // than sampling the microtask gap between two awaited loads, where the
    // count dips to zero without the chain being done.
    const C = this.constructor;
    C._loading = (C._loading || 0) + 1;
    try {
      let text;
      if (path.startsWith('http')) {
        const url = path.includes('raw.github') && !path.includes('?')
          ? `${path}?t=${Date.now()}`
          : path;
        const res = await fetch(url);
        if (!res.ok) throw notLoaded(path, res.status);
        text = await res.text();
      } else {
        const full = this.loadBase + path;
        let file;
        try {
          file = await this.get(full, { run: true });
        } catch (e) {
          file = await this._refused(full, e).catch(last => { throw notLoaded(full, last.message); });
        }
        text = file.text;
      }

      await this.run(path, text);
    } finally {
      C._loading -= 1;
      C._loadQuietAt = Date.now();
    }
  }

  // A library file GitHub's API refused, because the hour's calls are spent or
  // too many came at once. raw.githubusercontent.com is not under those limits,
  // though a branch's file there can be five minutes old. Where it cannot help,
  // the file is asked for again as any read is, and gh-auth.js then says on the
  // page what was refused.
  async _refused(path, e) {
    if (![401, 403, 429].includes(e.status)) throw e;
    if (e.status !== 401) {
      try {
        const res = await fetch(this.rawUrl(path), { cache: 'no-store' });
        if (res.ok) return { text: await res.text() };
      } catch (last) {
        if (typeof window !== 'undefined') window.__note?.(last, { where: 'gh-api.js', why: path + ' is asked for again' });
      }
    }
    return this.get(path);
  }

  // The half of load() that runs the text, apart so that a pre-build can hold
  // a file back until something it registers is asked for (lib/build.js,
  // `defer`).
  run(path, text) {
    // Loaded files are plain script bodies (IIFE / window.* / optional top-level
    // return) per the loader contract — run them as-is. We deliberately do NOT
    // rewrite the source: a blanket `export` strip silently corrupts any file that
    // carries the token in a string or comment (e.g. a code-gen kit that emits an
    // `export default`). gh-api.js itself keeps `export default` for its import()
    // path; it is never loaded through here.
    const scopedGh = new Proxy(this, {
      get: (target, prop) => {
        if (prop === 'load') {
          return (p, opts) => target.load.call(target, p, { ...opts, by: path });
        }
        return target[prop];
      }
    });

    // The sourceURL names the file in a stack trace, which is how the
    // traffic ledger says which code made a call (gh-boot.js, "Which code
    // made a call"). A comment on its own last line changes nothing else.
    return new Function('gh', text + '\n//# sourceURL=' + sourceName(path.startsWith('http') ? path : this.loadBase + path))(scopedGh);
  }

  // read() is the data twin of load(): load() runs a file for its side effects
  // and discards the result; read() runs a file and returns what it produces.
  // The point is a develop-online / ship-local swap on one call — a page reads
  // by path, and the same path resolves to a local file if one is present,
  // otherwise to the repo. The two sources need two delivery mechanisms, and
  // each carries its payload back without touching window:
  //
  //   local — inject <script src=path>. A <script> is the only thing that runs
  //           on file://, where fetch can't reach a sibling file. The file
  //           deposits its payload on its own element:
  //               document.currentScript.value = <payload>;
  //           and read() lifts it off the node it injected (private, unique per
  //           call, garbage-collected on remove). If there's no such file the
  //           script 404s and read() falls through to the repo.
  //   repo  — fetch the file via the API (private-safe; a <script> tag can't
  //           carry the token) and run it with `gh` injected, like load(). The
  //           file just returns its payload:
  //               return <payload>;
  //
  // Note: read() does not apply loadBase (data lives at the repo root, not under
  // lib/ like loaded code), and the local <script src> resolves relative to the
  // page, so a shipped local file lays its data out beside the HTML to match.
  async read(path) {
    const local = await this._local(path);
    if (local !== undefined) return local;

    const text = (await this.get(path)).text;
    // Run the read file as-is (no export-strip; see load()).
    return await new Function('gh', text + '\n//# sourceURL=' + sourceName(path))(this);
  }

  // Inject <script src=path> and resolve the value the file left on its element,
  // or undefined if the file isn't there (or there's no DOM to inject into).
  _local(path) {
    if (typeof document === 'undefined') return Promise.resolve(undefined);
    return new Promise(resolve => {
      const s = document.createElement('script');
      s.src = path;
      s.onload = () => { const v = s.value; s.remove(); resolve(v); };
      s.onerror = () => { s.remove(); resolve(undefined); };
      document.head.appendChild(s);
    });
  }

  get headers() {
    const h = { 'Accept': 'application/vnd.github.v3+json' };
    if (this.token && !this.token.includes('🎟')) {
      h.Authorization = `Bearer ${this.token.trim()}`;
    }
    return h;
  }

  async req(path, opts = {}) {
    const base = path.startsWith('/')
      ? 'https://api.github.com'
      : `https://api.github.com/repos/${this.repo}`;

    const url = path.startsWith('http')
      ? path
      : `${base}/${path.replace(/^\//, '')}`;

    // A RE-READ WINDOW. GH.freshFor(ms) makes every read in the next ms a
    // FRESH one, as if each caller had passed GH.FRESH. It is for a view's
    // declared re-read (kits/view-declarations.js) whose loaders have no
    // force path of their own: the Map's tabs each read through their own
    // client and guard on what they already hold, so its re-read remounts
    // the view inside this window rather than threading a flag through every
    // loader. A caller's own cache option is left as it gave it.
    const method0 = String(opts.method || 'GET').toUpperCase();
    if (!opts.cache && (method0 === 'GET' || method0 === 'HEAD') && GH._freshUntil > Date.now()) opts = { ...opts, cache: 'no-store' };

    // ONE RETRY, FOR THE NETWORK ONLY. A rejected fetch is not GitHub saying
    // anything: it is the connection dropping, and on a phone that is a normal
    // event rather than an error. It cost a whole crawl (2026-08-17, a refresh
    // on 5G died at "Activity refresh failed: Load failed" after 300-odd
    // successful calls), and one retry is the difference between a dropped
    // packet and a wasted run.
    //
    // READS ONLY, and the restriction is the safety: a PUT that failed to
    // answer may still have landed, so retrying it risks a second commit. A GET
    // cannot. The final throw names the call, since "Load failed" alone is a
    // toast nobody can act on.
    const method = String(opts.method || 'GET').toUpperCase();
    const idempotent = method === 'GET' || method === 'HEAD';

    // ONE READ PER URL PER MINUTE, SHARED ACROSS EVERY GH INSTANCE. The app's
    // components each construct their own client and read the same registry
    // files (measured 2026-09-02: state/configs.json four to seven times per
    // boot, /user/repos five to seven, state/sessions.json twice), and nothing
    // between them joined the calls. The browser's HTTP cache answers a repeat
    // GET inside GitHub's own max-age=60, but not a concurrent one, and every
    // hit still decodes and parses the body again. So: a GET that is not FRESH
    // shares the in-flight promise with any caller asking for the same URL, and
    // keeps the response text for MEMO_MS, the same minute GitHub already
    // grants. Each caller parses its own copy, so no two hold one object.
    //
    // The contract is the one GH.FRESH already states: a caller that must see
    // the file as it is NOW passes no-store, which bypasses the timed memo
    // (while still sharing a concurrent in-flight FRESH read for the exact
    // same request identity), and a write forgets the written repository's reads,
    // as it goes out and again as it ends, since a read made meanwhile may hold
    // the old text. The ETags stay: the next read then asks GitHub with one,
    // and a request that names an ETag is not answered from the browser's cache.
    const fresh = opts.cache === 'no-store';
    const headerIdentity = memoHeaderIdentity(this.headers, opts.headers);
    const memoKey = `${authScope(headerIdentity.authorization)} ${headerIdentity.signature} ${url}`;
    const freshKey = `${method} ${memoKey}`;
    if (!idempotent) GH._forgetRepo(url);
    else if (fresh) {
      GH._memo.delete(memoKey);
      const live = GH._freshLive.get(freshKey);
      if (live) return live.then(GH._parse);
    } else {
      const hit = GH._memo.get(memoKey);
      if (hit && Date.now() - hit.t < GH.MEMO_MS) return hit.text.then(GH._parse);
    }
    const text = this._fetchText(url, path, method, opts, idempotent, memoKey);
    if (idempotent && fresh) {
      GH._freshLive.set(freshKey, text);
      const drop = () => { if (GH._freshLive.get(freshKey) === text) GH._freshLive.delete(freshKey); };
      text.then(drop, drop);
    } else if (idempotent && !fresh) {
      GH._memo.set(memoKey, { t: Date.now(), text });
      text.catch(() => GH._memo.delete(memoKey));
      if (GH._memo.size > 200) {
        const now = Date.now();
        for (const [k, v] of GH._memo) if (now - v.t >= GH.MEMO_MS) GH._memo.delete(k);
      }
    }
    if (!idempotent) return text.finally(() => GH._forgetRepo(url)).then(GH._parse);
    return text.then(GH._parse);
  }
  static _freshUntil = 0;
  static freshFor(ms = 5000) { GH._freshUntil = Date.now() + Math.max(0, +ms || 0); }
  static _memo = new Map();
  static _freshLive = new Map();
  static _etags = new Map();
  static _blobCache = new Map();
  static BLOB_CACHE_CAP = 32;
  static BLOB_CACHE_MAX_BYTES = 4 * 1024 * 1024;
  static MEMO_MS = 60_000;
  // Browser pages keep 200 validators; a headless crawl raises the cap (gh-traffic.mjs).
  static ETAG_CAP = 200;
  // A read pinned to a commit sha never changes, so a validator for it is never worth
  // sending. Status, check, and PR reads on a sha still change, and a compare is
  // immutable only when both sides are commit shas (not a branch name). A list of
  // commits that ends at a set time (`until`) is as good as fixed, and is large.
  static _immutable(path) {
    if (/^commits\?.*\buntil=/.test(path)) return true;
    const compare = /(?:^|\/)compare\/([^/?]+?)\.{2,3}([^?]+)/.exec(path);
    if (compare) return /^[0-9a-f]{40}$/.test(compare[1]) && /^[0-9a-f]{40}$/.test(compare[2]);
    return /(^|[/=.])[0-9a-f]{40}(?![0-9a-f])/.test(path)
      && !/\/(status|statuses|check-runs|check-suites|pulls)\b/.test(path);
  }
  // Run `fn` as a named job where the page keeps a job ledger (gh-boot.js), so
  // the Traffic page can say which calls it made and why, and as it is where it
  // keeps none: GH.job('Lists: read', 'arrival', () => …). The middle one is the
  // cause (boot, arrival, return, timer, tap), and may be left out.
  static job(name, cause, fn = cause) {
    return typeof window !== 'undefined' && window.__job ? window.__job(name, typeof cause === 'string' ? { cause } : cause, fn) : fn();
  }
  static _parse(t) { return t === '' ? undefined : JSON.parse(t); }
  static _forgetRepo(url) {
    const match = /\/repos\/([^/]+\/[^/]+)\//.exec(String(url || ''));
    if (match) {
      const marker = `/repos/${match[1]}/`;
      for (const k of GH._memo.keys()) if (k.includes(marker)) GH._memo.delete(k);
      for (const k of GH._freshLive.keys()) if (k.includes(marker)) GH._freshLive.delete(k);
    } else {
      GH._memo.clear();
      GH._freshLive.clear();
    }
  }
  // Export/import conditional-request validators (ETag + response text) for
  // headless Node runners that persist validators across runs.
  static exportEtags() {
    const out = {};
    for (const [k, v] of GH._etags) {
      if (v && typeof v.etag === 'string' && typeof v.text === 'string') {
        out[k] = { etag: v.etag, text: v.text };
      }
    }
    return out;
  }
  static importEtags(obj) {
    GH._etags.clear();
    if (!obj || typeof obj !== 'object') return;
    for (const [k, v] of Object.entries(obj)) {
      if (v && typeof v.etag === 'string' && typeof v.text === 'string') {
        GH._etags.set(k, { etag: v.etag, text: v.text });
        if (GH._etags.size >= GH.ETAG_CAP) break;
      }
    }
  }
  // For a test, or a page that knows the world moved: forget every memoised read.
  static memoClear() {
    GH._memo.clear();
    GH._freshLive.clear();
    GH._etags.clear();
    GH._blobCache.clear();
    GH._failing.clear();
    authScopes.clear();
    nextAuthScope = 1;
  }

  async _fetchText(url, path, method, opts, idempotent, memoKey) {
    const etagAllowed = idempotent && method === 'GET' && opts.cache !== 'reload' && !!memoKey && !GH._immutable(path);
    const cached = etagAllowed ? GH._etags.get(memoKey) : null;
    const mergedHeaders = cached ? withIfNoneMatch(this.headers, opts.headers, cached.etag) : null;
    const sendOpts = mergedHeaders ? { ...opts, headers: mergedHeaders } : opts;
    let res = await this._send(url, path, method, sendOpts, idempotent);
    if (res.status === 304 && cached && mergedHeaders) {
      return cached.text;
    }

    // A CACHED ANSWER IN ANOTHER READER'S SHAPE. GitHub gives every
    // representation of a contents URL one strong ETag, the blob sha: raw,
    // raw+json, html+json and JSON alike (measured 2026-09-28). Another reader
    // (toss-render, for one) asks the same URL for the raw media type, and
    // Chromium keeps one cache entry per URL. When the stored copy is the raw
    // one, the browser revalidates this JSON read with the raw copy's ETag,
    // GitHub answers 304, and the file itself arrives as this read's body:
    // "No number after minus sign in JSON" on a markdown file that opens with
    // `---`. Every later revalidation earns another 304, so the mix-up outlives
    // max-age for as long as the file is unchanged.
    //
    // req() parses every answer as JSON, and GitHub answers a JSON Accept with
    // application/json, so a raw or html type here came from the cache rather
    // than from GitHub answering this request. One read with 'reload'
    // goes to the network without a validator and overwrites the entry.
    // 'no-cache' would still send the stale ETag, and 'no-store' repairs this
    // read while leaving the entry as it was. Held by node/test/gh-api.test.mjs.
    const bypassed = opts.cache === 'reload' || opts.cache === 'no-store';
    if (res.ok && idempotent && !bypassed && GH._otherShape(res)) {
      res = await this._send(url, path, method, { ...opts, cache: 'reload' }, idempotent);
    }

    if (!res.ok) {
      throw await GH.failure(res, url);
    }
    // Still not JSON after a network read: say so, rather than let JSON.parse
    // report a character position, or hand a raw .json file back as metadata.
    const shape = GH._otherShape(res);
    if (shape) throw new Error(`GitHub answered ${method} ${path} as ${shape}, not JSON`);
    // A test double may answer with json() alone; a real Response has both.
    const bodyText = typeof res.text === 'function' ? await res.text() : JSON.stringify(await res.json());
    if (etagAllowed) {
      const etag = res.headers?.get?.('etag');
      if (etag) {
        if (GH._etags.has(memoKey)) GH._etags.delete(memoKey);
        GH._etags.set(memoKey, { etag, text: bodyText });
        if (GH._etags.size > GH.ETAG_CAP) {
          GH._etags.delete(GH._etags.keys().next().value);
        }
      }
    }
    return bodyText;
  }

  // The error a refused answer becomes: its status, GitHub's own words and the
  // calls left, as fields and in the message. The status alone cannot tell a
  // commit race from a missing permission, or two 404s apart ("No common
  // ancestor", "Not Found"). The traffic ledger reads no body, so it is told.
  static async failure(res, url, name = 'GitHub Error') {
    const limit = res.headers?.get?.('x-ratelimit-remaining');
    let detail = '';
    try {
      // "Validation Failed" alone says nothing: which field, or why, is in `errors`.
      const { message, errors } = await res.json();
      detail = [message, ...(errors || []).map((x) => x.message || [x.field, x.code].join(' '))].filter(Boolean).join(': ');
    } catch {}
    try { window.__noteApiError?.(url, res.status, detail); } catch {}
    const error = Object.assign(new Error(`${name} ${res.status}${detail ? ': ' + detail : ''} (Rate Rem: ${limit})`),
      { status: res.status, detail, rateRemaining: limit == null ? null : Number(limit) });
    const failing = GH._failing.get(url);
    if (failing) failing.error = error;
    return error;
  }

  // AN ADDRESS THAT KEEPS FAILING IS NOT ASKED WITHOUT END. A list that asks for
  // what it lacks each time it is drawn, and is drawn again when the answer fails,
  // asked for one pull request 451 times in 30 seconds (2026-12-27); an hour of it
  // is more calls than GitHub allows. So a read that has failed BRAKE.fails times
  // within BRAKE.ms fails again with the last failure, after a pause that slows such
  // a loop down, and no call is made. The error keeps its status and says it was not
  // asked again (`again`) and when it last was (`at`). A reader's own tap still asks,
  // once a second at most. A read that succeeds, any write, or another token
  // (memoClear) starts the count over.
  static BRAKE = { fails: 5, ms: 60000, pause: 1000 };
  static _failing = new Map();   // address -> { at: [when it failed], error }
  static _tapped() { try { return !!navigator.userActivation?.isActive; } catch { return false; } }
  static _failed(url, error) {
    const now = Date.now(), F = GH._failing, was = F.get(url);
    F.delete(url);
    F.set(url, { at: [...(was?.at || []).filter(t => now - t < GH.BRAKE.ms), now], error: error || was?.error, said: was?.said });
    if (F.size > 500) F.delete(F.keys().next().value);
  }
  // Undefined for an address that may be asked, so that no wait comes between a call and
  // the job whose stack names it (gh-boot.js, __jobOf); else a promise that fails.
  static _held(url) {
    const { fails, ms, pause } = GH.BRAKE, now = Date.now(), f = GH._failing.get(url);
    if (!f?.error || f.at.filter(t => now - t < ms).length < fails) return;
    const last = f.at.at(-1);
    if (GH._tapped() && now - last >= pause) return;
    if (!f.said) { f.said = true; try { window.__note?.(f.error, { where: 'gh-api.js', why: 'Not asked again for a minute, after ' + fails + ' failures: ' + url.replace(/^https:\/\/api\.github\.com\/(repos\/)?/, '').replace(/\?.*$/, '') }); } catch {} }
    const e = new Error(f.error.message + `. It failed ${fails} times within a minute, so it was not asked again`);
    Object.assign(e, { status: f.error.status, detail: f.error.detail, rateRemaining: f.error.rateRemaining, cause: f.error.cause, again: true, at: last });
    return new Promise((_, no) => setTimeout(() => no(e), pause));
  }

  // One fetch, retried once on a dropped connection when the call is a read.
  // `caller`, where a request names one (opts.caller), is the label the
  // traffic ledger files the call under instead of reading the stack
  // (gh-boot.js, "Which code made a call"). It is set only for the
  // synchronous span of the fetch() call, which is when the ledger reads it.
  async _send(url, path, method, init, idempotent) {
    const { caller, ...rest } = init || {};
    init = rest;
    const send = () => {
      if (!caller || typeof window === 'undefined') return fetch(url, { headers: this.headers, ...init });
      const was = window.__ghCaller;
      window.__ghCaller = caller;
      try { return fetch(url, { headers: this.headers, ...init }); } finally { window.__ghCaller = was; }
    };
    const held = method === 'GET' && GH._held(url);
    if (held) await held;
    for (let attempt = 1; ; attempt++) {
      try {
        const res = await send();
        if (method !== 'GET') { if (res.ok) GH._failing.clear(); }
        else if (res.status >= 400) GH._failed(url);
        else GH._failing.delete(url);
        return res;
      } catch (e) {
        if (idempotent && attempt === 1) { await new Promise(r => setTimeout(r, 600)); continue; }
        const err = new Error(`Network error on ${method} ${path}: ${e?.message || e}`);
        err.status = 0;
        err.cause = e;
        if (method === 'GET') GH._failed(url, err);
        throw err;
      }
    }
  }

  // The contents API's file-body media types (raw, raw+json, v3.raw, html+json),
  // the ones measured to share the JSON answer's ETag, or '' for anything else.
  // Narrow on purpose: a JSON media type that GitHub might label vnd.github
  // (text-match+json, say) must still parse rather than throw.
  static _otherShape(res) {
    const type = String(res.headers?.get?.('content-type') || '').split(';')[0].trim();
    return /^application\/vnd\.github\.(v3\.)?(raw|html)\b/i.test(type) ? type : '';
  }

  get ref() { return this._ref; }
  set ref(v) { this._ref = v; this._pinned = true; this._pathsOnly = false; }

  // The ref a read of `path` in this repository resolves to. A pinned client
  // reads its own ref, main included; any other asks the selection, most
  // specific entry first, and falls back to its own ref. `opts.ref`, where a
  // method takes opts, overrides all of it: that is how a write's own reads
  // stay on the write branch.
  readRef(path) {
    if (this._pinned) return this._ref;
    const at = GH.refFor(this.repo, path, this._pathsOnly);
    return at || this._ref;
  }

  // The selection, for code that builds a request itself. '' means none.
  static refFor(repo, path, pathOnly) {
    try { return (typeof window !== 'undefined' && window.__refFor) ? window.__refFor(repo, path, pathOnly) || '' : ''; }
    catch (e) { return ''; }
  }

  // A file's path as part of an address, each part encoded: a # or ? in a name
  // would end the address there.
  // The token a request may carry: the page's own, unless that is still the text
  // a signed-out page holds in its place, else the saved one. '' for none.
  static token() {
    const t = String(window.TOKEN || '');
    return t && !t.includes('🎟') ? t : window.ghAuth?.resolve?.() || '';
  }

  static path(p) { return String(p ?? '').replace(/^\/+/, '').split('/').map(encodeURIComponent).join('/'); }

  // The bytes, undecoded. `get` is this plus UTF-8, which loses anything that is
  // not text, so a caller that shows an image or opens an archive starts here.
  // `opts` goes on to fetch: GH.FRESH reads the file as it is now.
  async bytes(path, opts = {}) {
    const { ref: at, ...rest } = opts;
    opts = rest;
    const ref = at || this.readRef(path);
    const data = await this.req(`contents/${GH.path(path)}${ref ? '?ref=' + encodeURIComponent(ref) : ''}`, opts);
    if (Array.isArray(data)) throw new Error('Path is a directory');
    // The contents API empties "content" for files over 1 MB. Fall back to the
    // git blobs API by sha (base64, served up to 100 MB) and keep the metadata
    // this response already carries, so the return shape is unchanged.
    //
    // FRESHNESS STOPS AT THE SHA. A blob addressed by its sha cannot change, so
    // the `no-store` a FRESH read carries has already done its job on the
    // contents call above, which is what named the current sha. Passing it on
    // here only forced a second full download of bytes the browser already
    // held: the estate's two caches are 2 MB and 1.7 MB, and the freshness rule
    // re-checks them every five minutes (app/index.html, "Freshness"). Dropped,
    // the blob read revalidates and an unchanged file costs a 304.
    const { cache, ...blobOpts } = opts;
    let bytes = GH.decodeBytes(data.content);
    if (!bytes.length && data.size !== 0) {
      const size = data.size + ' bytes';
      if (!data.sha) throw new Error(`File too large for the Contents API (${size}), and no blob sha to read it by`);
      bytes = await this._blobBytes(data.sha, cache === 'no-store' ? blobOpts : opts);
      // Past about 100 MB GitHub gives no bytes. Handed on, they would read, and
      // be written, as an empty file.
      if (!bytes.length && data.size) throw new Error(`File too large to read through the API (${size})`);
    }
    return {
      bytes,
      sha: data.sha,
      size: data.size,
      url: data.html_url
    };
  }

  // A BLOB OVER THE CONTENTS CAP, AS RAW BYTES. The blob API's JSON answer is
  // base64 inside an envelope, a third larger than the file and compressed far
  // less well: for a 57.5 MB session record, 21.0 MB gzipped against 10.0 MB
  // raw, then a 79 MB string to parse and decode. The raw media type is the
  // one toss-render already reads blobs with.
  //
  // ITS OWN URL, ?media=raw, which GitHub ignores. The raw answer comes back
  // text/plain under its own ETag with Vary: Accept and a day's max-age
  // (measured 2026-10-22), and the app reads the same blobs as JSON (the
  // sessions crawl, the viewer). Sharing one URL, each shape would evict the
  // other's cache entry, and req's guard against a cached copy in the wrong
  // shape (_otherShape) does not know text/plain. Apart, neither can meet the
  // other.
  //
  // A JSON body here all the same is a copy in the other shape, recognised by
  // its envelope, the sha it names included, and decoded. Anything not ok
  // goes back through req(), so a failure reads exactly as it always has.
  //
  // TWO READERS OF ONE BLOB AT ONCE SHARE ONE DOWNLOAD. req() shares a read
  // through its memo; this path bypasses req, and the HTTP cache serves only a
  // read that starts after the first one ends. The State view starts two
  // reads of activity.json (2.5 MB) and two of sessions.json (1.9 MB) within
  // a millisecond of each other (measured 2026-12-12). A blob under a sha never
  // changes, so a read in flight answers every caller for that sha; each
  // joiner gets its own copy of the bytes.
  async _blobBytes(sha, opts = {}) {
    const key = `${authScope(memoHeaderIdentity(this.headers, opts.headers).authorization)} ${this.repo}@${sha}`;
    const cached = GH._blobCache.get(key);
    if (cached) {
      GH._blobCache.delete(key);
      GH._blobCache.set(key, cached);
      return cached.slice();
    }
    const live = GH._blobsLive.get(key);
    if (live) return (await live).slice();
    const p = this._blobBytesOnce(sha, opts);
    GH._blobsLive.set(key, p);
    try {
      const bytes = await p;
      if (bytes && bytes.byteLength <= GH.BLOB_CACHE_MAX_BYTES) {
        if (GH._blobCache.has(key)) GH._blobCache.delete(key);
        GH._blobCache.set(key, bytes.slice());
        while (GH._blobCache.size > GH.BLOB_CACHE_CAP) {
          GH._blobCache.delete(GH._blobCache.keys().next().value);
        }
      }
      return bytes.slice();
    } finally { GH._blobsLive.delete(key); }
  }
  static _blobsLive = new Map();
  async _blobBytesOnce(sha, opts) {
    const path = `git/blobs/${sha}`;
    const res = await this._send(`https://api.github.com/repos/${this.repo}/${path}?media=raw`, path, 'GET',
      { ...opts, headers: { ...this.headers, Accept: 'application/vnd.github.raw+json' } }, true);
    if (!res.ok || typeof res.arrayBuffer !== 'function') {
      const blob = await this.req(path, opts);
      if (blob.content && blob.encoding && blob.encoding !== 'base64') throw new Error(`Blob came back as ${blob.encoding}, not base64`);
      return GH.decodeBytes(blob.content);
    }
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (/^application\/json\b/i.test(String(res.headers?.get?.('content-type') || ''))) {
      try {
        const d = JSON.parse(new TextDecoder().decode(bytes));
        if (d && d.sha === sha && d.encoding === 'base64' && typeof d.content === 'string') return GH.decodeBytes(d.content);
      } catch { /* a raw file that is itself JSON: it is the answer */ }
    }
    return bytes;
  }

  // A FILE'S BYTES, OR ITS TEXT, IN ONE READ, at any size up to the raw cap (100 MB).
  // `get` asks for the JSON envelope, which carries no body over 1 MB and then
  // needs a second read by blob sha; the estate's index shards are mostly
  // over that line (measured 2026-12-11: 7 of 14 content shards, every
  // recent sessions shard). For a caller that needs the content alone: no sha,
  // size or url.
  //
  // ITS OWN URL, &media=raw, which GitHub ignores, for the reason _blobBytes
  // gives: one URL per shape, so the browser cache never hands the raw copy
  // to a JSON reader of the same address or the reverse. Anything not ok
  // falls back to bytes(), so a failure reads exactly as it always has.
  async rawBytes(path, opts = {}) {
    const { ref: at, ...rest } = opts;
    const url = `https://api.github.com/repos/${this.repo}/contents/${GH.path(path)}?ref=${encodeURIComponent(at || this.readRef(path))}&media=raw`;
    let res = null;
    try {
      res = await this._send(url, `contents/${path}`, 'GET',
        { ...rest, headers: { ...this.headers, Accept: 'application/vnd.github.raw' } }, true);
    } catch { res = null; }
    if (!res?.ok || typeof res.arrayBuffer !== 'function') return (await this.bytes(path, opts)).bytes;
    return new Uint8Array(await res.arrayBuffer());
  }
  async rawText(path, opts) { return new TextDecoder().decode(await this.rawBytes(path, opts)); }

  // `run: true` says the caller will run the text rather than show it. Here it
  // changes nothing; under a pre-build it is what lets the build answer from
  // its own copy, which carries no comments (lib/build.js, `bare`).
  async get(path, opts = {}) {
    // A read made to run a file has another way to it (_refused), so gh-auth.js
    // does not take the page over a first refusal.
    const { run, ...rest } = opts;
    const b = await this.bytes(path, run ? { ...rest, quiet: true } : rest);
    return {
      text: new TextDecoder().decode(b.bytes),
      sha: b.sha,
      size: b.size,
      url: b.url
    };
  }

  // FOUND, ABSENT OR UNREAD. A read ends in one of three ways: GitHub gives the
  // thing, it answers 404 because there is no such thing, or no answer comes,
  // for a dropped connection, a used-up hourly limit or a refused token. A page
  // that takes the third for the second tells its reader there is nothing.
  //
  //   await GH.found(gh.get(path))        what a read gives, null on a 404. Any
  //   await GH.found(gh.req(tree), [])    other failure is thrown, for the view
  //                                       to show where it puts its errors
  //
  // For many things, or for a part a view can do without:
  //
  //   const { got, unread } = await GH.readEach(ids, (id) => ..., { where: 'kits/x.js', what: 'user call' });
  //   const left = GH.leftOut(unread, 'call');      // { text, tip }, null for none
  //   const count = GH.atLeast(got.length, unread); // 3, '3+', or '?' where none did
  //
  // `got` is what was found, in the order of `ids`. `unread` is [{ id, error }],
  // `error` the reason in words, GH.why(e). Each is also noted (gh-boot.js,
  // __note) as "The user call x is left out", unless no `where` is given.
  // Where the ids are not strings, `id: (x) => x.path` names them. leftOut takes
  // several `unread` as one list and names each id once.
  // node/test/dropped-reads.test.mjs refuses a catch that drops a failed read.
  static async found(read, none = null) {
    try { return await read; }
    catch (e) { if (e?.status === 404) return none; throw e; }
  }
  // A failed read's reason, in words. One that has been given them keeps them.
  static why(e) {
    if (e?.why) return e.why;
    const s = e?.status;
    if (e?.cut || s == null && e?.name === 'TypeError' && /network|fetch|load|connection/i.test(e.message)) return 'the answer was cut short';
    if (e?.name === 'SyntaxError') return 'the answer could not be parsed';
    if (s === 0) return 'GitHub did not answer';
    if (s === 401) return 'GitHub refused the token (401)';
    if ((s === 403 || s === 429) && e.rateRemaining === 0) return "GitHub's hourly limit is used up (" + s + ')';
    if (/secondary rate limit/i.test(e?.detail || e?.message || '')) return 'too many requests at once, so GitHub refused this one (' + s + '); it takes them again within minutes';
    if (s === 403) return 'GitHub refused the read (403)';
    if (s === 404) return 'GitHub has no such file, or this token cannot see it (404)';
    if (s >= 500) return 'GitHub had a fault of its own (' + s + ')';
    return String(e?.message || e);
  }
  static async readEach(ids, read, { where = '', what = 'file', id = String } = {}) {
    const unread = [];
    const all = await Promise.all(ids.map(async (x, i) => {
      try { return await read(x); }
      catch (e) {
        unread[i] = { id: id(x), error: GH.why(e) };
        if (where && typeof window !== 'undefined') window.__note?.(e, { where, why: 'The ' + what + ' ' + id(x) + ' is left out' });
        return null;
      }
    }));
    return { got: all.filter((x) => x != null), unread: unread.filter(Boolean) };
  }
  static leftOut(unread, noun = '') {
    const why = new Map((unread || []).map((u) => [u.id, u.error])), n = why.size;
    return !n ? null : {
      text: (noun ? n + ' ' + noun + (n === 1 ? '' : 's') + ' could not be read: ' : 'Could not be read: ')
        + [...why.keys()].slice(0, 3).map((id) => id.split('/').pop()).join(', ') + (n > 3 ? ' and ' + (n - 3) + ' more' : ''),
      tip: [...why].map(([id, error]) => id + ': ' + error).join('\n'),
    };
  }
  static atLeast(n, unread) { return !unread || unread.length === 0 ? n : n ? n + '+' : '?'; }

  // A pull request's state in one word, from GitHub's own object: 'merged',
  // 'closed', 'draft' or 'open', '' for none.
  static prState(p) { return !p ? '' : p.merged_at ? 'merged' : p.state === 'closed' ? 'closed' : p.draft ? 'draft' : 'open'; }

  // ONE READ FOR ALL WHO ASK, under `key` in the caller's own Map, for `ttl` ms
  // or else for the visit; `fresh` reads again. The promise is kept, so a
  // second caller joins a read still under way. A read that fails is forgotten,
  // and an answer with something in its `unread` is kept a minute. It is
  // forgotten inside the read, since a .catch on the promise would end the
  // async stack that a job's calls are found by (gh-boot.js, the job ledger).
  static once(map, key, read, { ttl = Infinity, fresh = false } = {}) {
    const hit = map.get(key), now = Date.now();
    if (hit && !fresh && now < hit.until) return hit.p;
    const own = { until: now + ttl };
    map.set(key, own);
    return own.p = (async () => {
      try {
        const got = await read();
        if (got?.unread?.length) own.until = Math.min(own.until, now + GH.MEMO_MS);
        return got;
      } catch (e) { if (map.get(key) === own) map.delete(key); throw e; }
    })();
  }

  // Distinct files touched by the most recent commits on the current ref, newest
  // first. Fetches commit details in small parallel batches (newest first) and
  // collects each commit's file list until `n` unique paths are gathered or
  // commits run out. One list call plus up to `n*2` commit-detail calls, fired
  // BATCH at a time: latency is one round trip per batch (usually one batch
  // total) instead of one per commit, while the request count stays close to
  // the old serial walk — firing all details at once would spend the
  // unauthenticated rate limit on commits whose files repeat.
  // `keep(path)` leaves a file out, before `n` is counted.
  async recentFiles(n = 8, keep = () => true) {
    // The repo is read once: a shared client can be pointed elsewhere while the
    // details are in flight, and they then went to the wrong repo as 422s.
    const at = `/repos/${this.repo}/`;
    const commits = await this.req(`${at}commits?sha=${encodeURIComponent(this.readRef())}&per_page=${n * 2}`);
    const seen = new Map();
    const BATCH = 6;
    for (let i = 0; i < commits.length && seen.size < n; i += BATCH) {
      const { got } = await GH.readEach(commits.slice(i, i + BATCH), async (c) => ({ c, files: (await this.req(`${at}commits/${c.sha}`)).files || [] }),
        { where: 'gh-api.js', what: 'commit', id: (c) => c.sha.slice(0, 7) });
      for (const { c, files } of got) for (const f of files) {
        if (seen.size < n && !seen.has(f.filename) && keep(f.filename)) seen.set(f.filename, { path: f.filename, date: c.commit.author.date, sha: c.sha });
      }
    }
    return [...seen.values()];
  }

  // ── Tokenless reads for PUBLIC repos, complementing the token-gated calls
  // above. flatTree is the whole file list in one anonymous GitHub API call
  // (git trees, recursive), so a browse costs one of the 60 anonymous requests
  // an hour rather than one per folder; rawUrl is raw.githubusercontent's
  // address for a file's bytes, which is not rate-limited. A private repo 404s
  // on both. A tree too large for one response is cut short, and the list then
  // carries `truncated`.
  static async flatTree(repo, ref) {
    ref = ref || GH.refFor(repo) || 'main';
    const res = await fetch('https://api.github.com/repos/' + repo + '/git/trees/' + encodeURIComponent(ref) + '?recursive=1');
    if (!res.ok) {
      const err = new Error('GitHub ' + res.status + ' for ' + repo + '@' + ref);
      err.status = res.status;
      throw err;
    }
    const j = await res.json();
    return Object.assign((j.tree || []).filter(f => f.type === 'blob').map(f => ({ path: f.path, size: f.size || 0 })), { truncated: !!j.truncated });
  }
  flatTree(ref) { return GH.flatTree(this.repo, ref || this.readRef()); }
  rawUrl(path, ref) {
    return 'https://raw.githubusercontent.com/' + this.repo + '/' + GH.path(ref || this.readRef(path)) + '/' + GH.path(path);
  }

  // BASE64, ONE WAY IN AND ONE WAY OUT. The contents API reads and writes the
  // standard alphabet, line-wrapped on the way out; a link carries the URL-safe
  // one ('-' and '_', no padding), since URLSearchParams turns '+' into a space.
  // Statics, so a kit with no client in hand encodes and decodes as a client
  // does. Until 2026-10-20 about fifteen places outside this file carried their
  // own pair of loops, and they differed on chunking, padding and whitespace.
  //
  // decodeBytes takes either alphabet, padded or not, with any whitespace:
  // '-' and '_' never occur in the standard alphabet, so reading both is safe.
  //
  // NATIVE WHERE THE PLATFORM HAS IT, AND NEVER A CALLBACK PER BYTE. This was
  // Uint8Array.from over atob's output with a mapping callback, one function
  // call per character: 5.6s for a 57.5 MB session record in Chromium 141,
  // the largest single cost of opening it. A plain loop over atob's string
  // takes 0.66s and Uint8Array.fromBase64 0.09s, which skips whitespace and
  // takes a missing pad itself ('loose'). It ships in Chrome 140, Safari 18.2
  // and Firefox 133; the loop is for everything older. Measured 2026-10-22,
  // same bytes, same output.
  static decodeBytes(str) {
    const s = String(str == null ? '' : str);
    if (typeof Uint8Array.fromBase64 === 'function') {
      return Uint8Array.fromBase64(s.replace(/-/g, '+').replace(/_/g, '/'), { lastChunkHandling: 'loose' });
    }
    let b = s.replace(/\s/g, '').replace(/-/g, '+').replace(/_/g, '/');
    while (b.length % 4) b += '=';
    const bin = atob(b), out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  static decode(str) { return new TextDecoder().decode(GH.decodeBytes(str)); }
  decode(str) { return GH.decode(str); }
  // Text (as UTF-8) or bytes, in the standard alphabet. Chunked, because
  // String.fromCharCode over a large array overflows the argument limit.
  static toBase64(input) {
    const bytes = typeof input === 'string' ? new TextEncoder().encode(input)
      : input instanceof Uint8Array ? input : new Uint8Array(input);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }
  // The same, URL-safe, for a value that rides in a link.
  static toBase64url(input) {
    return GH.toBase64(input).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  // Checksums, in hex: of a text or of bytes, and the id git gives the bytes as
  // a blob (or another kind of object). A page served without https has neither.
  static async sha256(data, algorithm = 'SHA-256') {
    if (!globalThis.crypto?.subtle) throw new Error('This page cannot work out a checksum: its address is not https');
    const sum = await crypto.subtle.digest(algorithm, typeof data === 'string' ? new TextEncoder().encode(data) : data);
    return Array.from(new Uint8Array(sum), (b) => b.toString(16).padStart(2, '0')).join('');
  }
  static async gitSha(bytes, type = 'blob') {
    return GH.sha256(await new Blob([type + ' ' + bytes.length + '\0', bytes]).arrayBuffer(), 'SHA-1');
  }
}

// Auto-bootstrap when loaded as a page's lib entry point: exposes a
// ready-to-use window.gh. lib/entry.js sets window.__ghBlobBoot = { repo, ref }
// before importing this file, natively from Pages at main or blob-imported from
// raw at a ?use= ref, where import.meta.url is an opaque blob: URL and could not
// say. A page that imports this file any other way gets the bare class.
const boot = typeof window !== 'undefined' ? window.__ghBlobBoot : null;
if (boot) {
  window.GH = GH;
  // loadBase: 'lib/' so the chained gh.load('gh-boot.js') and every relative
  // load after it resolve under lib/. __ghBlobBoot holds a slashed ref (a
  // branch) verbatim.
  window.gh = new GH({ repo: boot.repo, ref: boot.ref, follow: true, loadBase: 'lib/' });
  window.__bundleRef = boot.ref;
  await window.gh.load('gh-boot.js');
}
