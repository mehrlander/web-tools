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
// Also patches GH.prototype.req so that a refused token (401), or a 403 where
// none was sent, puts a token form over the page, which is how a stale token is
// replaced on a phone. The page under it is left as it was, and closing the form
// goes back to it. A 403 with a token is about that one request (the hourly
// limit, a write the token may not make), so no form comes and the caller hears
// the error. One form stands at a time, however many reads failed, and once it is
// closed only a refused write brings it back.
//
// Also says on the page that it did not start, or that a library file did not
// load, where nothing caught the error ("A page that did not start", below).
// ghAuth.bootDone() says that a page without Alpine has started.
//
// Also exposes a small window.ghAuth helper for pages that want to
// manage the saved token explicitly (e.g. a paste-and-reload form, or
// raising the prompt before any failure).
//
// A PAGE WITH A BETTER PLACE FOR THE FAILURE CAN CLAIM IT. ghAuth.onFail(fn)
// registers a handler that receives the failure (status, GitHub's message,
// the rate figure, the path and repo it was reading) before the form comes;
// a truthy return means the page took it and the form stays away.
// The Web Tools app registers one and routes to its This browser view, where
// the failure can be explained beside the token, the browser note and what
// the origin stores. A page that registers nothing keeps the form, which is
// also what still renders when the boot chain itself broke.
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
  // Signing out also deletes every other store of text and images read from GitHub, each
  // a database named web-tools- (UserCalls.shaStore's, the app's thumbnails),
  // and the three below that are not. A new token leaves them: they are read again
  // by the names it can see. The names here go at once, and are all there is
  // where a browser does not list its databases. The page is often reloaded
  // before the list answers, so OWED says until the end that the next load is to
  // do it again. What the reader has written and not saved stays (DRAFTS, below).
  const PRIVATE = ['wt-session-topics-slim', 'wt-program-paths', 'usage',
    ...['user-calls', 'inquiry-records', 'doc-releases', 'matters', 'propositions', 'looks', 'thumbs', 'thumbs-2', 'errand-files', 'traffic-store', 'load-timing'].map((n) => 'web-tools-' + n)];
  const OWED = 'wt:signedOut';
  const gone = (name) => new Promise((ok) => { try { const q = indexedDB.deleteDatabase(name); q.onsuccess = q.onerror = ok; } catch { ok(); } });
  const dropPrivate = async () => {
    const first = PRIVATE.map(gone);
    try {
      localStorage.removeItem('loadTiming:days');   // failures by day (gh-boot.js), whose messages name files
      window.__keptForget?.();                      // and those it has yet to write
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

  // The token as saved, or '' where this browser would not store it, and then
  // nothing else has changed.
  const writeSaved = (value) => {
    const token = String(value || '').trim(), was = readSaved().trim();
    try {
      if (token) localStorage.setItem('ghToken', token);
      else localStorage.removeItem('ghToken');
    } catch (e) { if (token) { window.__note?.(e, { where: 'gh-auth.js', why: 'The token is not saved' }); return ''; } }
    if (was) replaced.add(was);
    replaced.delete(token);
    writeMeta(token ? { tail: tailOf(token), savedAt: Date.now() } : null);
    announceToken(token);
    return token;
  };
  // The reader's own unsaved words, and what they quote, by the key each page keeps
  // them under. There is no other copy, so no page that empties the token deletes
  // them. A control that signs out says that they stay, and offers to (signOut).
  const DRAFTS = /^(dictate:(draft$|aside$|file:)|diffTool\.v2$|mdEdit:.+@|map:call-answer:|sidecar-draft-|inspection:draft:|turn-notes:|shortcut-errand:|links:|audit:edits)/;
  const signOut = () => {
    let drafts = [];
    try { drafts = Object.keys(localStorage).filter((k) => DRAFTS.test(k)); } catch {}
    const n = drafts.length, them = n === 1 ? 'The unsaved draft' : 'The ' + n + ' unsaved drafts';
    if (!window.confirm('Remove the saved GitHub token from this browser?' + (n ? ' ' + them + ' on this device will stay.' : ''))) return false;
    if (n && window.confirm(them + ' can be deleted too. There is no other copy. Delete ' + (n === 1 ? 'it' : 'them') + '?')) for (const k of drafts) localStorage.removeItem(k);
    writeSaved('');
    return true;
  };
  // The saved tokens another has taken the place of while this page was open. A
  // client made before that holds its own copy, and goes on with the new one.
  const replaced = new Set();

  Object.defineProperty(proto, 'headers', {
    configurable: true,
    get() {
      if (!this.token || this.token.includes('🎟') || replaced.has(this.token.trim())) {
        const saved = readSaved();
        if (saved || !String(this.token).includes('🎟')) this.token = saved;
      }
      return orig.call(this);
    }
  });

  // Escaped here and not through window.esc: the form and the notice are what a page
  // shows when the boot chain has broken, and vanilla-bundle.js, which has it, is
  // a link of that chain. Both land in a text node, so < and & are enough.
  // Exempted by name in node/test/one-escape-helper.test.mjs.
  const plain = (s) => String(s || '').replace(/[<&]/g, c => c === '<' ? '&lt;' : '&amp;');

  // Whether the reader can have left anything on this page. The browser's own answer
  // (navigator.userActivation) counts the tap that opened it from another page here,
  // so it stands only for the time before this file, where the page was drawn by then.
  let touched = !!window.Alpine && navigator.userActivation?.hasBeenActive !== false;
  for (const on of ['pointerdown', 'keydown', 'drop', 'paste']) window.addEventListener(on, (e) => { touched ||= !form?.contains(e.target); }, true);

  // The form stands over the page, which stays as it is and can still be used.
  // Where the reader has done nothing there yet, nothing can be lost, and a saved
  // token reloads it, so that it reads again. Otherwise the page goes on with the
  // new token (`replaced`, above), and reloading is theirs to choose.
  let form = null;
  let closed = false;
  let failHandler = null;
  let handedOff = false;
  let lastFail = null;
  const showPrompt = (msg, info, { title = '', required = false } = {}) => {
    lastFail = info || { message: String(msg || ''), at: Date.now() };
    if (failHandler) {
      let taken = false;
      try { taken = !!failHandler(lastFail); }
      catch (e) { console.warn('ghAuth.onFail handler threw; the form comes instead:', e); }
      if (taken) { handedOff = true; return; }
    }
    if (info && info.status !== 401 && info.hadToken) return;
    if (form || (closed && info?.method === 'GET') || typeof document === 'undefined' || !document.body) return;
    if (info) msg = 'GitHub refused ' + (info.hadToken ? 'the saved token' : 'a request without a token') + (info.detail ? ': ' + info.detail : '') + '.';
    const stay = touched;
    form = document.createElement('dialog');
    form.dataset.slot = 'token-form';
    form.className = 'fixed top-2 bottom-auto inset-x-2 z-[130] mx-auto w-auto max-w-md rounded-box border border-base-300 bg-base-100 text-base-content shadow-lg p-4';
    form.innerHTML = `
      <form id="__ghAuthForm">
        <h2 class="font-semibold text-lg mb-2">${plain(title) || 'GitHub token needed'}</h2>
        <p class="text-base mb-4 break-words"><span data-slot="says">${plain(msg)}</span>${info && stay ? ' <span>The page is as you left it.</span>' : ''}</p>
        <div class="flex flex-wrap gap-2 mb-2">
          <input name="t" type="password" placeholder="GitHub token"
            class="input input-bordered input-sm flex-1 min-w-56 font-mono"
            autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false">
          <button class="btn btn-sm">${stay ? 'Save token' : 'Save &amp; retry'}</button>
        </div>
        <div class="flex flex-wrap items-center gap-3">
          <a href="https://github.com/settings/tokens/new?scopes=repo&description=web-tools"
             target="_blank" rel="noopener" class="link link-primary text-sm flex items-center gap-1">
            <i class="ph ph-arrow-square-out"></i>Get a token</a>
          ${required ? '' : `<button name="clear" class="btn btn-link btn-sm px-0">${stay ? 'Go on' : 'Retry'} without token</button>
          <button name="close" class="btn btn-ghost btn-sm ml-auto">Close</button>`}
        </div>
      </form>
    `;
    const f = form.firstElementChild, says = f.querySelector('[data-slot=says]');
    // A page that never started has nothing under the form, and says so.
    const close = () => {
      form?.remove(); form = null;
      if (!started) bootFailed(lastFail);
    };
    form.addEventListener('close', () => { if (form) { closed = true; close(); } });   // Escape, over a page's own dialog
    f.onsubmit = (e) => {
      e.preventDefault();
      const by = e.submitter?.name;
      if (by === 'close') { closed = true; close(); return; }
      const t = by === 'clear' ? '' : f.querySelector('[name=t]').value.trim();
      if (touched && !t && readSaved()) heldFrames();
      if (!writeSaved(t) && t) { says.textContent = NOT_SAVED; return; }
      if (!touched) { location.reload(); return; }
      form.changed(t);
    };
    form.changed = (t) => {
      f.innerHTML = `
        <h2 class="font-semibold text-lg mb-2">${t ? 'Token saved' : 'Token removed'}</h2>
        <p class="text-base mb-4">The page is as you left it. Save or open again what was refused. Reloading loses what is not saved yet.</p>
        <button name="back" type="button" class="btn btn-sm">Back to the page</button>
        <button name="reload" type="button" class="btn btn-sm btn-ghost">Reload</button>`;
      f.elements.reload.onclick = () => location.reload();
      f.elements.back.onclick = () => { closed = false; close(); };
    };
    document.documentElement.insertBefore(form, document.body);
    // Nothing outside a dialog the page holds open can be reached, so over one the
    // form is a dialog of the same kind.
    let held = null;
    try { held = document.querySelector('dialog:modal'); } catch { /* a browser without :modal */ }
    if (held && form.showModal) form.showModal(); else form.setAttribute('open', '');
  };
  // A page in a frame keeps its edits only while the pages around it stay: each
  // hears that the token went (`storage`, below), and is told that it was from here.
  const heldFrames = () => {
    try { for (let w = window; w !== w.parent;) { w = w.parent; w.__signedOutInFrame = true; } } catch { /* another site's page */ }
  };

  // opts.quiet keeps the form away for that one request: callers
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

  const NOT_SAVED = 'This browser would not store the token. Private browsing or full storage can be the cause.';
  // ── A page that did not start ──
  // The boot chain is a module script. Chromium reports the error that ends it
  // as an 'error' event, and a promise nothing awaits as an 'unhandledrejection',
  // so both are heard. An uncaught error is said on the page until Alpine starts.
  // A library file that did not load is said at any time, since part of the page
  // is then missing. document.readyState cannot tell the two apart: it leaves
  // 'loading' before a module script runs. The notice stands above the page and
  // replaces nothing. One that says a file is slow to come (`slow`, from
  // gh-boot.js) goes when the page starts, or gives way to the failure.
  let started = !!window.Alpine, notice = null;   // a page with an Alpine of its own may have started already
  const bootDone = () => { started = true; if (notice && 'slow' in notice.dataset) { notice.remove(); notice = null; } };
  window.document?.addEventListener('alpine:initialized', bootDone);
  const bootFailed = (reason, slow = false) => {
    if (slow && started) return;
    if (notice && !slow && 'slow' in notice.dataset) { notice.remove(); notice = null; }
    if (notice || form || handedOff) return;
    if (!document.body) { document.addEventListener('DOMContentLoaded', () => bootFailed(reason, slow), { once: true }); return; }
    if (document.querySelector('body > [role=alert]')) return;   // the page said so itself
    notice = document.createElement('div');
    notice.setAttribute('role', 'alert');
    notice.dataset.slot = 'boot-failed';
    if (slow) notice.dataset.slow = '';
    notice.className = 'fixed top-2 inset-x-2 z-[130] mx-auto max-w-xl rounded-box border border-error bg-base-100 text-base-content shadow-lg p-4 text-base';
    notice.innerHTML = `
      <h2 class="font-semibold text-error">${slow ? 'This page is still loading' : started ? 'Part of this page did not load' : 'This page did not start'}</h2>
      <p class="my-2 break-words" data-slot="says">${plain(reason?.message || reason)}</p>
      <button class="btn btn-sm" name="reload">Reload</button>
      <button class="btn btn-sm btn-ghost" name="close">Close</button>`;
    notice.onclick = (e) => {
      if (e.target.name === 'reload') location.reload();
      if (e.target.name === 'close') { notice.remove(); notice = null; }
    };
    document.documentElement.insertBefore(notice, document.body);
  };
  const uncaught = (reason) => { if (reason && (!started || reason.loading)) bootFailed(reason); };
  window.addEventListener('error', (ev) => uncaught(ev.error));
  window.addEventListener('unhandledrejection', (ev) => uncaught(ev.reason));

  // The token changed in another same-origin tab. One saved there does not reload
  // this page, whose edits would go: it goes on with the new token (`replaced`), and
  // a form standing here says that it is saved. One removed there is a sign-out, and
  // the page reloads rather than trying to enumerate every mounted private component
  // and every in-flight request that could repaint from the old one.
  // key === null is another tab calling localStorage.clear(), which takes the
  // saved token with it. Reading the value back covers both shapes without
  // trusting the event to carry it.
  window.addEventListener('storage', (e) => {
    if (e.key !== null && e.key !== 'ghToken') return;
    const token = readSaved(), held = window.__signedOutInFrame;
    delete window.__signedOutInFrame;
    if (e.oldValue && e.oldValue.trim() !== token.trim()) replaced.add(e.oldValue.trim());
    replaced.delete(token.trim());
    announceToken(token);
    if (token) { closed = false; form?.changed(token); }
    else if (!held) location.reload();
  });

  window.ghAuth = {
    resolve()   { return readSaved(); },
    save(t)     { return writeSaved(t); },   // '' where it was not stored
    NOT_SAVED,
    clear()     { return writeSaved(''); },
    signOut,                                 // false where the reader thought better of it
    // opts.title names the page in the form's head. opts.required says the
    // page reads nothing without a token, so the form offers no way on without one.
    prompt(msg, opts) { showPrompt(msg, null, opts); },
    bootDone,
    bootFailed,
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
