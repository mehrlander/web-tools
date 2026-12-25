// gh-auth.js — token resolution patch for gh-api.js.
//
// Loaded via gh.load() after gh-api.js bootstraps. Patches the
// GH.prototype.headers getter so that the first request after
// construction reads localStorage.ghToken when the constructor's token
// is missing or still contains the 🎟️GitHubToken sentinel. This means
// pages can do:
//
//   const { default: GH } = await import('.../gh-api.js');
//   window.GH = GH;
//   const gh = new GH({ repo: 'foo/bar' });
//   await gh.load('gh-auth.js');           // anonymous load (small)
//   await gh.load('something-else.js');    // authenticated if a token is saved
//
// without plumbing a token through the constructor on every page. The
// 🎟️GitHubToken sentinel is preserved so pages embedded in iOS Shortcut
// data: URLs (where the shortcut substitutes a real token in for the
// sentinel before launching) keep working — if the substitution
// happened, this.token won't contain 🎟 and the patched getter is a
// no-op; if it didn't, the localStorage fallback fires.
//
// Also patches GH.prototype.req so that a 401/403 from the GitHub API
// automatically takes over the page with a token-entry form. This is
// what makes a stale token recoverable on mobile — without it, pages
// just die mid-load with no UI to paste a new token. The prompt is
// idempotent: a cascade of failed requests won't thrash the DOM.
//
// Also installs a window 'unhandledrejection' handler that renders a
// generic "Boot failed" UI when a page's boot chain rejects. Gated by
// document.readyState === 'loading' so it only fires for failures that
// happen before the module top-level await settles; late rejections
// from click handlers etc. don't replace a running page. Pages whose
// boot doesn't fit that model (e.g. classic-script IIFEs that finish
// after DCL) can call ghAuth.bootDone() at the end of their chain to
// explicitly suppress the handler from that point on.
//
// Also exposes a small window.ghAuth helper for pages that want to
// manage the saved token explicitly (e.g. a paste-and-reload form, or
// raising the prompt before any failure).
//
// A PAGE WITH A BETTER PLACE FOR THE FAILURE CAN CLAIM IT. ghAuth.onFail(fn)
// registers a handler that receives the failure (status, GitHub's message,
// the rate figure, the path and repo it was reading) before the takeover
// runs; a truthy return means the page took it and the takeover stays away.
// The Web Tools app registers one and routes to its This browser view, where
// the failure can be explained beside the token, the browser note and what
// the origin stores. A page that registers nothing keeps the takeover, which
// is also what still renders when the boot chain itself broke.
//
// And a small record beside the token, wt:tokenMeta: when this browser saved
// it, when GitHub last accepted it and as whom, and its last four characters,
// which tie the record to one token. The token itself is never copied there.

(() => {
  if (!window.GH) {
    throw new Error('gh-auth.js requires window.GH (load gh-api.js first)');
  }

  const proto = window.GH.prototype;
  const desc  = Object.getOwnPropertyDescriptor(proto, 'headers');
  const orig  = desc && desc.get;
  if (!orig) {
    throw new Error('gh-auth.js could not find GH.prototype.headers getter');
  }

  const readSaved = () => {
    try { return localStorage.getItem('ghToken') || ''; } catch { return ''; }
  };

  // One credential mutation path for the prompt, the app account control, and
  // any smaller page that uses ghAuth directly. Notification carries no token.
  const announceToken = (token) => {
    window.TOKEN = token;
    window.GH.memoClear?.();
    window.TextCollection?.clear?.();
    dropKept();
    if (!token) dropPrivate();
    window.dispatchEvent(new CustomEvent('web-tools:token-changed'));
  };
  // The record is keyed to the token by its tail, so a token that arrived some
  // other way (another tab, a hand edit in devtools) reads as having no record
  // rather than inheriting the previous token's dates.
  const META_KEY = 'wt:tokenMeta';
  const tailOf = (t) => String(t || '').slice(-4);
  // The files kits/kept-files.js keeps on this device go with the token that
  // read them, which wt:kept names by its tail: when a token is saved or removed
  // here or in another tab, and at the first load after another page did it.
  const KEPT = 'wt:kept';
  const dropKept = () => {
    try {
      if (localStorage.getItem(KEPT) == null) return;
      indexedDB.deleteDatabase('web-tools-kept-files');
      localStorage.removeItem(KEPT);
    } catch {}
  };
  // Signing out also deletes every other store of private text and images, each
  // a database named web-tools- (UserCalls.shaStore's, the app's thumbnails),
  // and the two below that are not. A new token leaves them: they are read again
  // by the names it can see. The names here go at once, and are all there is
  // where a browser does not list its databases. The page is often reloaded
  // before the list answers, so OWED says until the end that the next load is to
  // do it again.
  const PRIVATE = ['wt-session-topics-slim', 'wt-program-paths',
    ...['user-calls', 'inquiry-records', 'doc-releases', 'matters', 'propositions', 'looks', 'thumbs', 'errand-files', 'traffic-store'].map((n) => 'web-tools-' + n)];
  const OWED = 'wt:signedOut';
  const gone = (name) => new Promise((ok) => { try { const q = indexedDB.deleteDatabase(name); q.onsuccess = q.onerror = ok; } catch { ok(); } });
  const dropPrivate = async () => {
    const first = PRIVATE.map(gone);
    try {
      localStorage.setItem(OWED, '1');
      const names = (await indexedDB.databases?.() || []).map((d) => d.name);
      await Promise.all([...first, ...names.filter((n) => /^web-tools-/.test(n)).map(gone)]);
      localStorage.removeItem(OWED);
    } catch {}
  };
  try {
    const token = readSaved().trim(), kept = localStorage.getItem(KEPT);
    if (kept !== tailOf(token)) dropKept();
    if ((kept && !token) || localStorage.getItem(OWED)) dropPrivate();
  } catch {}
  const readMeta = () => {
    const token = readSaved();
    if (!token) return null;
    try {
      const m = JSON.parse(localStorage.getItem(META_KEY) || 'null');
      return m && m.tail === tailOf(token) ? m : null;
    } catch { return null; }
  };
  const writeMeta = (m) => {
    try {
      if (m) localStorage.setItem(META_KEY, JSON.stringify(m));
      else localStorage.removeItem(META_KEY);
    } catch {}
  };

  const writeSaved = (value) => {
    const token = String(value || '').trim();
    try {
      if (token) localStorage.setItem('ghToken', token);
      else localStorage.removeItem('ghToken');
    } catch {}
    writeMeta(token ? { tail: tailOf(token), savedAt: Date.now() } : null);
    announceToken(token);
    return token;
  };

  Object.defineProperty(proto, 'headers', {
    configurable: true,
    get() {
      if (!this.token || this.token.includes('🎟')) {
        const saved = readSaved();
        if (saved) this.token = saved;
      }
      return orig.call(this);
    }
  });

  let promptShown = false;
  let failHandler = null;
  let handedOff = false;
  let lastFail = null;
  const showPrompt = (msg, info) => {
    lastFail = info || { message: String(msg || ''), at: Date.now() };
    if (failHandler) {
      let taken = false;
      try { taken = !!failHandler(lastFail); }
      catch (e) { console.warn('ghAuth.onFail handler threw; falling back to the takeover:', e); }
      if (taken) { handedOff = true; return; }
    }
    if (promptShown || typeof document === 'undefined' || !document.body) return;
    promptShown = true;
    // Escaped inline, NOT through window.esc, and that is deliberate. These two
    // screens are what a page shows when the boot chain has broken, and
    // vanilla-bundle.js (which carries window.esc) is a link in that chain. A
    // failure screen that reads a helper out of the thing that may have failed
    // is a failure screen that fails. Both interpolations below land in a text
    // node, so < and & are the whole obligation here.
    // Exempted by name in node/test/one-escape-helper.test.mjs.
    const safe = String(msg || '').replace(/[<&]/g, c => c === '<' ? '&lt;' : '&amp;');
    document.body.innerHTML = `
      <form id="__ghAuthForm" class="max-w-md mx-auto mt-10 p-4">
        <h2 class="font-semibold text-lg mb-2">GitHub token needed</h2>
        <p class="text-sm opacity-70 mb-4 break-words">${safe}</p>
        <div class="flex flex-wrap gap-2 mb-2">
          <input name="t" type="password" placeholder="GitHub token"
            class="input input-bordered input-sm flex-1 min-w-56 font-mono"
            autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false">
          <button class="btn btn-sm">Save &amp; retry</button>
        </div>
        <div class="flex items-center gap-3">
          <a href="https://github.com/settings/tokens/new?scopes=repo&description=web-tools"
             target="_blank" rel="noopener" class="link link-primary text-xs flex items-center gap-1">
            <i class="ph ph-arrow-square-out"></i>Get a token</a>
          <button name="clear" class="btn btn-link btn-xs opacity-60 px-0">Retry without token</button>
        </div>
      </form>
    `;
    const f = document.getElementById('__ghAuthForm');
    f.onsubmit = (e) => {
      e.preventDefault();
      const clear = e.submitter?.name === 'clear';
      const t = clear ? '' : f.querySelector('[name=t]').value.trim();
      writeSaved(t);
      location.reload();
    };
  };

  // opts.quiet suppresses the prompt takeover for that one request: callers
  // doing optional/background work (e.g. populating a picker after the page
  // already painted) catch the rethrow themselves instead of losing the page.
  //
  // The failure travels as a record rather than a bare message, so a handler
  // can say which read failed and why without parsing the message back apart.
  // detail and rateRemaining are set on the error by gh-api.js.
  const origReq = proto.req;
  proto.req = async function (path, opts = {}) {
    try {
      return await origReq.call(this, path, opts);
    } catch (e) {
      if (e && (e.status === 401 || e.status === 403) && !opts.quiet) {
        let hadToken = false;
        try { hadToken = !!this.headers.Authorization; } catch {}
        showPrompt(e.message, {
          status: e.status, message: e.message, detail: e.detail || '',
          rateRemaining: e.rateRemaining ?? null,
          method: String(opts.method || 'GET').toUpperCase(),
          path: String(path || ''), repo: this.repo || '', hadToken, at: Date.now(),
        });
      }
      throw e;
    }
  };

  let bootFailedShown = false;
  let bootDoneCalled  = false;
  const showBootFailed = (reason) => {
    if (bootFailedShown || typeof document === 'undefined' || !document.body) return;
    bootFailedShown = true;
    const msg = reason && reason.message ? reason.message : String(reason || '');
    // Inline for the same reason as showPrompt above: this is the screen the
    // boot chain's own failure paints.
    const safe = msg.replace(/[<&]/g, c => c === '<' ? '&lt;' : '&amp;');
    document.body.innerHTML = `
      <div class="mx-auto p-4 font-mono text-sm">
        <h2 class="font-semibold text-lg text-error mb-2">Boot failed</h2>
        <pre class="opacity-70 whitespace-pre-wrap break-words">${safe}</pre>
      </div>
    `;
  };

  window.addEventListener('unhandledrejection', (ev) => {
    if (bootDoneCalled) return;
    if (promptShown)    return; // 401/403 prompt already took over
    if (handedOff)      return; // or a page's onFail handler took it
    if (typeof document !== 'undefined' && document.readyState !== 'loading') return;
    showBootFailed(ev.reason);
  });

  // A token changed in another same-origin tab is the same account boundary.
  // Reload atomically rather than trying to enumerate every mounted private
  // component and every in-flight request that could repaint from the old one.
  // key === null is another tab calling localStorage.clear(), which takes the
  // saved token with it. Reading the value back covers both shapes without
  // trusting the event to carry it.
  window.addEventListener('storage', (e) => {
    if (e.key !== null && e.key !== 'ghToken') return;
    announceToken(readSaved());
    location.reload();
  });

  window.ghAuth = {
    resolve()   { return readSaved(); },
    save(t)     { return writeSaved(t); },
    clear()     { return writeSaved(''); },
    prompt(msg) { showPrompt(msg); },
    bootDone()  { bootDoneCalled = true; },
    // GitHub's own prefixes, plus the 40-hex classic token. A string that does
    // not match, saved anyway, fails later as a 401 on some unrelated read.
    looksLikeToken(t) {
      return /^(gh[pousr]_|github_pat_)[A-Za-z0-9_]{10,}$/.test(t) || /^[a-f0-9]{40}$/.test(t);
    },
    // One handler per page; a second registration replaces the first.
    onFail(fn)  { failHandler = typeof fn === 'function' ? fn : null; },
    get lastFail() { return lastFail; },
    // The saved token's record, or null when no token is saved or the record
    // belongs to a different token.
    meta()      { return readMeta(); },
    // Called where GitHub has just answered /user. `auth` is the Authorization
    // header that call carried, so a client holding some other token (one a
    // page passed in, or a shortcut substituted) cannot stamp the saved one.
    // A token saved before the record existed gets one here, with no saved date.
    noteAccepted(login, auth) {
      const token = readSaved();
      if (!token || (auth != null && auth !== `Bearer ${token.trim()}`)) return;
      writeMeta({ ...(readMeta() || { tail: tailOf(token), savedAt: null }), okAt: Date.now(), login: String(login || '') });
    }
  };
})();
