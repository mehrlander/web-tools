// gh-boot.js — auto-loaded by gh-api.js's bootstrap. The list of scripts
// pulled at startup lives here, not in gh-api.js, so adding new entries
// leaves the loader's root untouched. It is declared
// as the BOOT manifest below, as data, so what a page pays to start can be
// read without reading the boot function.
//
// gh.load() awaits its loaded script's return value, so we return the
// async IIFE's promise to make the boot chain awaitable.
//
// Also wraps GH.prototype.load so each load pushes an entry onto
// window.__loadedScripts ({path, t, endT, status, error}). The FAB's
// Scripts tab reads that registry to answer "is X actually loaded?"
// without dev tools. Seeded with gh-api.js (loaded via <script
// type=module>) and gh-boot.js itself, since both arrived before the
// wrapper was installed.

// ── The boot manifest ─────────────────────────────────────────────────────
// What every page pays to start, declared as data so the cost can be read
// without reading the boot function below. BOOT is the unconditional
// sequence, in load order; an entry's `init` runs right after its load
// resolves. FAB_BOOT is the conditional standing equipment the FAB block
// loads: fab where wantsFab below says so, alpine-bundle only when the page
// brought no Alpine of its own.
const BOOT = [
  // Ambient DOM utilities for every page: ea, el, ids, ui, grab, html, esc,
  // fill, attr, cls, listen, data, tpl, on, route, plus window.copy().
  //
  // FIRST, and that is the point of its position rather than an accident of
  // ordering. It depends on nothing (every reference to document, navigator
  // and console is inside a function body), and since 2026-08-26 it carries
  // window.esc, the one escape helper the kits below interpolate through. A
  // helper that arrives LAST in this list is a helper every earlier entry has
  // to reason about, which is the shape of the load race gh-api's _loading
  // tally exists to guard. Ambient equipment goes in before anything that
  // might read it.
  { path: 'vanilla-bundle.js' },
  // Token handling and the request layer, on the prototype.
  { path: 'gh-auth.js' },
  { path: 'gh-fetch.js' },
  // The owner/repo[@ref]:path address grammar. Standing equipment because it
  // is the module the estate's parsers converge on: the peek parses with it,
  // and a component that read a stage link during init would otherwise find
  // it undefined.
  { path: 'kits/repo-address.js' },
  // What kind of document a path names (window.DocKinds). Standing equipment
  // because the FAB's watch feed labels files through it on every page.
  { path: 'kits/doc-kinds.js' },
  // What a dropped or pasted link names, read over the grammar above. Standing
  // equipment because the FAB, on every page, takes a link drop through it.
  { path: 'kits/link-route.js' },
  // The hover card behind an exact-file GitHub jump-over. Standing equipment
  // for the same reason the FAB is: it belongs wherever such a link renders,
  // and a page shell is served from main even under ?use=, so a page-owned
  // load left branch previews with no SourcePeek behind their :data-peek.
  // The kit used to install its own document listeners on load, which is a
  // kit deciding where it lives; the manifest owns that call now.
  { path: 'kits/source-peek.js', init: () => window.SourcePeek?.install?.() },
  // The read over the traffic ledger this file collects. Some twenty files call
  // its fmtBytes as they draw. Pure functions, no side effects on load.
  { path: 'kits/traffic.js' },
  // The Claude logomark, the estate's standard "this goes to a session" mark.
  // Standing equipment because its consumers are: the FAB's branch list draws
  // it, and the FAB is itself standing equipment on every page here, so no
  // page chain can be the owner of it. estate.js and branch-brief.js draw it
  // too and would each need it in their own chains otherwise.
  //
  // Its consumers read it at RENDER time (`x-html`), never while building a
  // template string, which is what makes a BOOT entry sufficient: the FAB
  // block above runs before this loop, so a load-time read would race the
  // deferred Alpine start. At render time the load has long resolved, and the
  // worst a slow one could do is leave the mark blank rather than throw
  // inside a template.
  { path: 'kits/claude-mark.js' },
  // A branch's sessions as one mark, with a count and a menu past one session.
  // The takeover and the Activity list both draw it; read at render time, like
  // claude-mark, so this entry is sufficient.
  { path: 'kits/session-marks.js' },
  // Assistant logomarks and attribution classifier for Claude, Gemini, Codex, Grok
  { path: 'kits/assistant-mark.js' },
  // A repository's mark (its manifest's icon, mark, tone and weight), for the
  // same reason as the two above: the shell's sidebar, the estate's rows and
  // the session brief all draw it, so no one page chain owns it. Read at
  // render time through x-html, like claude-mark.
  { path: 'kits/repo-mark.js' },
  // Console retention layer — extends console.* with history/subscribe/filter
  // on top of gh-api.js's wrapper, so any page can render captured logs.
  { path: 'kits/console.js' },
  // Each view's search and refreshes, declared once
  // (window.ViewDeclarations). Standing equipment because the FAB lists the page's
  // refreshes on every page, and a page declares before the FAB opens.
  { path: 'kits/view-declarations.js' },
];
const FAB_BOOT = {
  fab: 'alpineComponents/fab.js',
  alpine: 'alpine-bundle.js',
};
// Whether this document gets the standing FAB. Not one that opts out with
// data-no-fab, and not one a window above already serves: a page rendered under
// a hosting shell (toss-render stamps __fabHosted into the HTML it renders), or
// any framed page. The fab declines to mount in both (alpineComponents/fab.js,
// init), so loading it there read and ran a megabyte to draw nothing. A page
// that mounts its own fab() in a frame, data-allow-framed included, loads
// fab.js in its own chain and is not decided here.
function wantsFab(win) {
  const doc = win.document;
  if (!doc || win.__fabHosted === true) return false;
  if (doc.documentElement.hasAttribute('data-no-fab') || doc.body?.hasAttribute('data-no-fab')) return false;
  try { return win.self === win.top; } catch (e) { return false; }
}

// LOOK_BOOT is paid only when asked. A fragment carrying a look key (show=,
// tap=, walkthrough=, steps=, intro=, look=; kits/look.js) loads Land and then Look, at boot or on
// the address change that brings one, so a look link works on every page that
// boots here and costs nothing on a page that never gets one. Declared apart
// from BOOT because it is not what a page pays to start. An address change is
// a hashchange, a popstate, or a history.pushState or replaceState, which
// fire no event: the app routes a dropped link with pushState, and before
// these were watched the walkthrough it carried never loaded (2026-12-08).
const LOOK_BOOT = [{ path: 'kits/land.js' }, { path: 'kits/look.js' }];

// ── The page's own files, read from its boot block ────────────────────────
// A page lists its files as `await gh.load('…')` lines after its entry.js
// import (docs/loader.md, the page pattern). pageLoads returns those paths,
// so the boot can request them while its own files are still loading. It takes
// only lines at the import's own indentation: a deeper one sits in a branch or
// a function and may not run. A path it misses is fetched by its own load.
function pageLoads(doc) {
  const out = [];
  for (const s of (doc && doc.scripts) || []) {
    const text = s.type === 'module' && !s.src ? s.textContent : '';
    const at = /^([ \t]*)await import\([^\n]*\/entry\.js\b/m.exec(text);
    if (!at) continue;
    for (const m of text.slice(at.index).matchAll(/^([ \t]*)await gh\.load\((['"])([\w./-]+)\2\)/gm))
      if (m[1] === at[1] && !out.includes(m[3])) out.push(m[3]);
  }
  return out;
}

// ── The page chain: which loads a tap cost, in this tab ─────────────────────
// A link handed to the owner can pass through pages that only forward it
// (session.html leaving for the app's Docs view, data-view.html for
// toss-render.html), and on a phone nothing else says how many loads a tap
// cost or where each came from. So every top-level load that boots here adds
// one entry to a chain in sessionStorage: the address, the address it came
// from, the navigation type, and, when the page left by script, how and where
// to. That is one bounded write per load: no listener, no request, no timer.
// Request counts and bytes are not kept here; they are the Traffic ledger's
// (kits/traffic.js), which the Probe tab's snapshot reads beside the chain.
//
// A page that leaves by script calls window.__pageChain.leaving(href) just
// before it does. A page that leaves before this file runs (the inline
// redirects in data-view.html, show-repo.html, shortcut-run.html) is inferred
// from the next page's referrer. A framed page (a toss's subject) is part of
// the load around it, so it writes nothing.
//
// Addresses are scrubbed before they are stored: a parameter named like a
// credential loses its value, a token-shaped string anywhere is replaced, and
// a long value (a #gz= payload) is cut to its head and length. Nothing here
// reads a token. kits/probe.js formats the chain for the Probe tab.
const PAGE_CHAIN = { key: 'wt-page-chain', max: 20 };
// A text without the GitHub tokens in it, for every record this file keeps.
const redact = (s) => s.replace(/\b(?:gh[a-z]_|github_pat_)\w+/g, '(token)');
function pageChain(win) {
  const SECRET = /^(token|access_token|gh_?token|auth|authorization|password|secret|key|api_?key|pat|sig|signature|code)$/i;
  const cut = (v) => (v.length > 60 ? v.slice(0, 40) + '\u2026(' + v.length + ')' : v);
  const tidy = (s) => s.split('&').map((kv) => {
    const i = kv.indexOf('=');
    if (i < 0) return cut(kv);
    const k = kv.slice(0, i);
    return SECRET.test(k) ? k + '=\u2039redacted\u203a' : k + '=' + cut(kv.slice(i + 1));
  }).join('&');
  const here = win.location;
  function scrub(href) {
    let u = null;
    try { u = new URL(href, here.href); } catch (e) { return ''; }
    const base = u.origin === here.origin ? u.pathname : u.origin + u.pathname;
    const q = u.search ? '?' + tidy(u.search.slice(1)) : '';
    const h = u.hash ? '#' + tidy(u.hash.slice(1)) : '';
    return redact(base + q + h);
  }
  const store = () => { try { return win.sessionStorage || null; } catch (e) { return null; } };
  function read() {
    try { const a = JSON.parse(store()?.getItem(PAGE_CHAIN.key) || '[]'); return Array.isArray(a) ? a : []; }
    catch (e) { return []; }
  }
  const write = (a) => { try { store()?.setItem(PAGE_CHAIN.key, JSON.stringify(a.slice(-PAGE_CHAIN.max))); } catch (e) {} };
  const newId = () => Math.random().toString(36).slice(2, 8);
  const bare = (s) => String(s || '').split('#')[0];
  let mine = null;

  let top = false;
  try { top = win === win.top; } catch (e) {}
  if (top) {
    const chain = read();
    const prev = chain[chain.length - 1] || null;
    let type = '';
    try { type = (win.performance.getEntriesByType('navigation')[0] || {}).type || ''; } catch (e) {}
    const ref = (win.document && win.document.referrer) || '';
    let refOrigin = '';
    try { refOrigin = ref ? new URL(ref).origin : ''; } catch (e) {}
    const e = { id: newId(), at: new Date().toISOString(), url: scrub(here.href), ref: ref ? scrub(ref) : '', type };
    if (!ref) e.start = 'no referrer';
    else if (refOrigin !== here.origin) e.start = 'from ' + refOrigin.replace(/^https?:\/\//, '');
    else if (prev && bare(prev.url) === bare(e.ref)) e.via = prev.exit || 'navigation';
    else if (type !== 'reload' && type !== 'back_forward') {
      chain.push({ id: newId(), at: e.at, url: e.ref, inferred: true });
      e.via = 'redirect before boot';
    } else e.via = type;
    mine = e.id;
    chain.push(e);
    write(chain);
  }

  return {
    key: PAGE_CHAIN.key,
    read,
    scrub,
    // The hop stamp. What this page had cost by then rides along from the
    // Traffic ledger, when it has loaded.
    leaving(href, how) {
      if (!mine) return;
      const chain = read();
      const e = chain.find((x) => x.id === mine);
      if (!e) return;
      e.exit = how || 'replace';
      e.to = scrub(href);
      try { e.goneMs = Math.round(win.performance.now()); } catch (x) {}
      try {
        const b = win.Traffic && win.Traffic.readBoot();
        if (b) { e.loads = b.count; e.wire = b.wire; }
        const t = win.__trafficTotals;
        if (t) e.calls = t.calls;
      } catch (x) {}
      write(chain);
    },
  };
}

// The keys are read as the kit reads them, so a toss shell, whose own fragment
// carries a page's look keys inside its #gh= address, loads nothing for itself.
// Only the part before a nested '#' is this document's: URLSearchParams splits
// on '&' before it reads a key, so a page fragment with two keys inside the
// address (#data=o/r:a.md#intro=…&show=x) surfaced show= as the shell's own and
// ran a second marker on the shell, reporting "Not on this page" over the page
// that had it (2026-10-16, the first intro link).
// Each kit is tried on its own: Look still lands without Land, less precisely.
function lookOnDemand(gh, win) {
  const asked = () => {
    const p = new URLSearchParams(win.location.hash.slice(1).split('#')[0]);
    return ['show', 'tap', 'walkthrough', 'steps', 'intro', 'look'].some(k => p.has(k));
  };
  let done = false, later = 0;
  const bring = async () => {
    try {
      if (done || !asked()) return;
      done = true;
      win.removeEventListener('hashchange', bring);
      win.removeEventListener('popstate', soon);
      for (const step of LOOK_BOOT) await gh.load(step.path, { retry: true }).catch(e => {
        done = false;   // the next look link asks for it again
        window.__note?.(e, { where: 'gh-boot.js', why: 'A look link is shown without ' + step.path });
      });
      if (!done) { win.addEventListener('hashchange', bring); win.addEventListener('popstate', soon); }
    } catch (e) { console.warn('gh-boot: look-on-demand failed:', e); }
  };
  // After the call returns, so a page that rewrites its address twice in one
  // move is read once, as it stands. The wrappers stay, inert once the kit is
  // asked for, since the kit may have wrapped them in turn.
  const soon = () => { if (!done) { clearTimeout(later); later = setTimeout(bring, 0); } };
  const h = win.history;
  for (const m of ['pushState', 'replaceState']) {
    const was = h && h[m];
    if (typeof was !== 'function') continue;
    h[m] = function () { const out = was.apply(this, arguments); soon(); return out; };
  }
  win.addEventListener('hashchange', bring);
  win.addEventListener('popstate', soon);
  bring();
}

// A page whose Tailwind and daisyUI come prebuilt (dist/pages.css,
// node/build/build-pages-css.mjs) marks that stylesheet with
// data-app-css="<the probe's vocabulary>", and this starts the class probe
// over it (kits/app-css-probe.js), which loads the browser compiler on the
// first class the stylesheet lacks. Under a link-asked Web Tools ref (?use=,
// refs=) the deployed stylesheet is first swapped for that ref's, as
// app/index.html swaps dist/app.css: raw serves text/plain, which a <link>
// refuses, so its text goes into a <style> in the link's place, and on a
// failure the deployed one stays. A stylesheet toss-render already inlined is
// a <style> at the page's own ref and is left as it is. The app's link carries
// an empty data-app-css, and app/index.html starts the probe itself.
function prebuiltCss(gh, win) {
  const doc = win.document;
  const el = doc && doc.querySelector('[data-app-css]');
  const vocab = el && el.getAttribute('data-app-css');
  if (!vocab) return;
  (async () => {
    let sheet = el, vocabUrl = vocab;
    const ref = (win.__refs || {})['mehrlander/web-tools'];
    const file = el.tagName === 'LINK' && ((el.getAttribute('href') || '').match(/(?:^|\/)dist\/([\w-]+\.css)$/) || [])[1];
    if (ref && file && !/\.\.|%/.test(ref)) {
      const raw = `https://raw.githubusercontent.com/mehrlander/web-tools/${ref}/dist/`;
      try {
        const r = await fetch(raw + file, { cache: 'no-store' });
        if (r.ok) {
          const style = doc.createElement('style');
          for (const a of el.attributes) if (a.name !== 'href' && a.name !== 'rel') style.setAttribute(a.name, a.value);
          style.textContent = await r.text();
          el.replaceWith(style);
          sheet = style;
          vocabUrl = raw + vocab.split('/').pop();
        }
      } catch (e) { /* the deployed stylesheet stays */ }
    }
    await gh.load('kits/app-css-probe.js');
    win.AppCssProbe && win.AppCssProbe.start({ link: sheet, vocabUrl });
  })().catch((e) => console.warn('gh-boot: prebuilt css failed:', e));
}

return (async () => {
  if (!window.gh) throw new Error('gh-boot.js requires window.gh');

  // The page chain, written first so a page that forwards early is still in it.
  try { window.__pageChain = pageChain(window); } catch (e) {}

  const now = Date.now();
  window.__loadedScripts = [
    { path: 'gh-api.js',  t: now, endT: now, status: 'ok', auto: true, by: new Set() },
    { path: 'gh-boot.js', t: now, endT: now, status: 'ok', auto: true, by: new Set() }
  ];
  const fire = () => window.dispatchEvent(new CustomEvent('loadedscripts'));
  fire();

  const loadCache = new Map(); // path -> { promise, entry }
  window.__loadedScripts.forEach(e => loadCache.set(e.path, { entry: e }));

  // One 'traffic' event for both ledgers below, coalesced: a crawl fires
  // hundreds of these, and every one would otherwise re-render the drawer
  // mid-scroll.
  let trafficPending = null;
  const fireTraffic = () => {
    if (trafficPending) return;
    trafficPending = setTimeout(() => {
      trafficPending = null;
      window.dispatchEvent(new CustomEvent('traffic'));
    }, 250);
  };
  // The stack as it stands. Chrome keeps ten frames of its own accord, and a read
  // through the library has that many before the code that asked for it.
  const stackNow = () => {
    const limit = Error.stackTraceLimit;
    try { Error.stackTraceLimit = 100; return String(new Error().stack || ''); } catch (e) { return ''; }
    finally { try { Error.stackTraceLimit = limit; } catch (e) {} }
  };
  const hiddenNow = () => { try { return typeof document !== 'undefined' && !!document && !!document.hidden; } catch (e) { return false; } };

  // ── Framed pages: the ledgers go up to the host ───────────────────────────
  // A page the app frames (an app view, through toss-render and then a blob
  // frame) boots its own copy of this file and keeps its own ledgers, which
  // nothing in the frame reads: the FAB stays off there (__fabHosted). So a
  // framed window hands what it records UP to the nearest same-origin ancestor
  // that declares itself a ledger host (`window.__ledgerHost = true`, set by
  // the app before it frames anything): each call once it has settled
  // (__adoptTraffic) and each timing row (__adoptTiming). The host files them
  // in its own ledgers, so its Traffic pane, its stores and its logs count
  // them, each tagged with the frame it came from.
  //
  // A host never forwards its own rows, so an app framed inside another app
  // is counted by itself and not twice. A cross-origin parent (a payload
  // toss) throws on access, which ends the walk: nothing goes up.
  const ledgerHost = () => {
    if (window.__ledgerHost) return null;
    let w = window;
    for (let i = 0; i < 8; i++) {
      try {
        const p = w.parent;
        if (!p || p === w) return null;
        if (p.__ledgerHost) return p;
        w = p;
      } catch (e) { return null; }
    }
    return null;
  };
  // The frame's name on the host: the subject toss-render says it is showing
  // (repo name and path), else this document's file name.
  const frameName = () => {
    try {
      const s = window.parent && window.parent !== window && window.parent.__tossSubject;
      if (s && s.repo) return String(s.repo).split('/').pop() + ':' + (s.path || '');
    } catch (e) {}
    try { return String(location.pathname || '').split('/').pop() || 'frame'; } catch (e) { return 'frame'; }
  };
  const upTo = (kind, row) => {
    const host = ledgerHost();
    if (!host) return;
    try { host[kind] && host[kind](row, frameName()); } catch (e) {}
  };

  // ── What is kept past the page ──────────────────────────────────────────
  // The ledgers below end with the page. What a person met with goes on to
  // localStorage (loadTiming:days), from every page of this site, so that one
  // closed or reloaded at once still counts. kits/traffic-log.js files each
  // day (logs/load-timing/) and the Traffic pane's Live page shows the week.
  // window.__keptDays() reads it: by local day, the last 7,
  //   failures  the first 40 different failures of the day (window.__note and
  //             failed jobs, below), { where, why, message, count, first, last,
  //             after, views, visits }: `after` is how long the page had been
  //             open the first time, `views` where the reader was, and `visits`
  //             how often on each kind of visit (visit, below)
  //   leftOut   how many more times a failure past those 40 was met
  //   loads     the ten slowest page loads, each with what it waited on
  //   openings  the ten slowest views, tabs and files opened, of a second or more
  //   pages     the pages opened
  // At most 60,000 characters. Past that, or where the browser has no room, the
  // oldest day goes first and today last. A browser that refuses even today is
  // noted once, and this page keeps nothing more.
  const KEPT = { key: 'loadTiming:days', days: 7, chars: 60000, failures: 40, slowest: 10, slowMs: 1000, mostMs: 300000 };
  const localDay = (t) => { const d = new Date(t), two = (n) => String(n).padStart(2, '0'); return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()); };
  const sinceOpen = () => { try { return Math.round(performance.now()); } catch (e) { return 0; } };
  // The page by its path, or in a frame by the frame's name; never its query.
  const pageName = () => {
    try { if (window.parent && window.parent !== window) return frameName(); } catch (e) {}
    try { return location.pathname.replace(/^\//, '').replace(/(^|\/)$/, '$1index.html'); } catch (e) { return ''; }
  };
  const viewName = () => { try { return String((window.__trafficWhere && window.__trafficWhere()) || pageName()); } catch (e) { return ''; } };
  let keeping = true, visit = '';
  // A day that is not in this shape is left out, so the next write mends the record.
  const sound = (d) => !!d && ['failures', 'loads', 'openings', 'pages'].every((k) => Array.isArray(d[k])) && Number.isFinite(d.leftOut)
    && d.failures.every((f) => f && [f.where, f.why, f.message].every((x) => typeof x === 'string') && Array.isArray(f.views) && f.visits && f.count > 0)
    && [...d.loads, ...d.openings].every((r) => r && r.ms >= 0);
  const keptDays = window.__keptDays = () => {
    let kept = null;
    try { kept = JSON.parse(localStorage.getItem(KEPT.key)); } catch (e) { /* not JSON: kept anew */ }
    return Object.fromEntries(Object.entries(kept || {}).filter(([k, d]) => /^\d{4}-\d\d-\d\d$/.test(k) && sound(d)));
  };
  const keepToday = (change) => {
    if (!keeping) return;
    try {
      if (typeof localStorage === 'undefined') { keeping = false; return; }
      const now = Date.now(), today = localDay(now), from = localDay(now - (KEPT.days - 1) * 86400000), page = pageName(), kept = keptDays();
      for (const d of Object.keys(kept)) if (d < from) delete kept[d];
      // 'refresh', or 'again' where this browser opened the page in these days, or 'first'.
      if (!visit) {
        let type = '';
        try { type = performance.getEntriesByType('navigation')[0].type; } catch (e) {}
        visit = type === 'reload' ? 'refresh' : type === 'back_forward' || Object.values(kept).some((d) => d.pages.includes(page)) ? 'again' : 'first';
      }
      const day = kept[today] ||= { failures: [], leftOut: 0, loads: [], openings: [], pages: [] };
      if (!day.pages.includes(page)) day.pages.push(page);
      change(day);
      for (;;) {
        const text = JSON.stringify(kept), oldest = Object.keys(kept).sort()[0];
        try { if (text.length <= KEPT.chars || oldest === today) return localStorage.setItem(KEPT.key, text); }
        catch (e) { if (oldest === today) throw e; }
        delete kept[oldest];
      }
    } catch (e) {
      keeping = false;
      window.__note?.(e, { where: 'gh-boot.js', why: 'Failures and slow openings are not kept past this page' });
    }
  };
  // One of a day's ten slowest, in place of the row it had for the same moment.
  const keepSlow = (list, row) => keepToday((day) => {
    day[list] = [...day[list].filter((r) => r.t !== row.t || r.page !== row.page), { ...row, visit }]
      .sort((a, b) => b.ms - a.ms).slice(0, KEPT.slowest);
  });
  // The figures in a message are left out of the comparison, since GitHub's
  // carries the calls remaining.
  const sameFailure = (n) => [n.where, n.why, n.message.replace(/\d+/g, '#')].join('\n');
  // A failure new to this page is written at once; one met again, a second
  // later with the others, or as the page is left.
  let waiting = [], keepT = 0, failures = 0;
  const met = new Set();
  const keepFailures = () => {
    clearTimeout(keepT); keepT = 0;
    const rows = waiting.splice(0);
    if (rows.length) keepToday((day) => {
      for (const { t, view, after, instead, ...f } of rows) {
        const key = sameFailure(f), job = instead && day.failures.find((x) => sameFailure(x) === sameFailure(instead));
        if (job) {
          if (!--job.visits[visit]) delete job.visits[visit];
          if (!--job.count) day.failures.splice(day.failures.indexOf(job), 1);
        }
        let was = day.failures.find((x) => sameFailure(x) === key);
        if (!was && day.failures.length >= KEPT.failures) { day.leftOut++; continue; }
        if (!was) day.failures.push(was = { ...f, count: 0, first: t, last: t, after, views: [], visits: {} });
        was.count++; was.last = t; was.message = f.message;
        was.visits[visit] = (was.visits[visit] || 0) + 1;
        if (!was.views.includes(view) && was.views.length < 5) was.views.push(view);
      }
    });
  };
  const keepFailure = (f) => {
    failures++;
    if (!keeping) return;
    waiting.push({ ...f, t: Date.now(), view: viewName(), after: sinceOpen() });
    const key = sameFailure(f);
    if (!met.has(key) && met.size < KEPT.failures) { met.add(key); keepFailures(); }
    else keepT ||= setTimeout(keepFailures, 1000);
  };
  const leaving = (fn) => {
    try { document.addEventListener('visibilitychange', () => { if (document.hidden) fn(); }); } catch (e) {}
    try { window.addEventListener('pagehide', fn); } catch (e) {}
  };
  leaving(keepFailures);
  // Signing out (gh-auth.js) drops the kept days, and what waits here to be written.
  window.__keptForget = () => {
    waiting = [];
    try { localStorage.removeItem(KEPT.key); } catch (e) { /* nothing was kept */ }
  };

  // ── The load-timing ledger ──────────────────────────────────────────────
  // window.__loadTiming records WHEN this page painted and when each of its
  // views was drawn: time only, in milliseconds from navigation start
  // (performance.now). The traffic ledger below records the requests; the two
  // share nothing but the clock. lib/kits/load-timing.js reads this one.
  //
  //   paint   the browser's first-paint, first-contentful-paint and, where the
  //           browser reports it (Chrome, Edge), largest-contentful-paint,
  //           which moves until the reader first acts.
  //   views   one row per view drawn: `ask` is when the view was asked for
  //           (__loadAsk), or 0 for the view the page opened on, so `ms` is
  //           a cold time from navigation start or a warm time from a switch.
  //   hidden  when the tab was first hidden, or null. A tab in the background
  //           paints late or never, so a paint after it is not a load time.
  //           A view row is `hidden` when the tab was hidden at any moment
  //           between its ask and its drawing (lastHidden), for the same
  //           reason.
  //
  // A page can be out of sight while document.hidden says false, so two more count
  // as hidden. One opened behind a locked screen can run its timers and read its files on
  // time, and be painted when somebody next looks: a second in which a timer keeps time
  // and no frame comes says the page is on no screen (seeFrames). A phone that sleeps
  // before this file runs leaves only the clock to tell, so nothing over five minutes
  // (KEPT.mostMs, LoadTiming.MOST_MS) is a time somebody waited.
  //
  // __loadReady(view, kind) records the first time a view is drawn for each
  // ask: a second call for the same ask is ignored. `kind` defaults to
  // 'drawn', the pane on screen, which says nothing of what is in it. Its
  // first content is a second row, of kind 'content', whose `outcome` says what
  // came: 'content', or the message that stands in its place, 'empty' or
  // 'failed'. Bounded to the newest LOAD_CAP rows.
  //
  // __loadPlace(place, root) times that content for a place: a view, or a tab,
  // the ring or a file, named 'map: tests'. It asks for the place at the tap
  // being handled, else now (`asked` leaves an ask already made), and then looks
  // on each frame, in the element root() gives, for the first thing in sight
  // that what draws there has marked:
  //   data-part="item"   content, one row or card of a list, which most views
  //                      mark already (data/ui-units/codes.csv), or a row of a
  //                      Tabulator table, or what `rows` selects
  //   data-shown="…"     content that is no list, or a message: its value is the outcome
  //   a frame            once the page in it has said what its own first content is
  // An error's text or box counts as 'failed' once a failure has been noted since
  // the ask and nothing there still loads. What the last place drew is still up for
  // a frame or two: a view (`asked`) is looked at from the third, and a tab
  // (`fresh`) counts nothing that was in sight at the tap. Looking takes at most
  // an eighth of the page's time: where one look is slow the next waits, and the
  // reading is late by as much. One place of a kind is timed at a time, the newest,
  // for up to a minute. A place that marks nothing leaves no row
  // (docs/unmarked-content.csv lists them).
  //
  // In a framed window each row also goes up to the ledger host, above, with
  // `t`, its wall time; and the page's paints go up once, as one `page` row,
  // a few seconds after its first contentful paint so the largest has
  // usually landed. A host takes them with __adoptTiming as rows of its own,
  // tagged `frame`.
  if (!window.__loadTiming) {
    const LOAD_CAP = 200;
    const LT = window.__loadTiming = { paint: {}, views: [], asked: {}, hidden: null, lastHidden: null, n: 0 };
    const clock = () => { try { return performance.now(); } catch (e) { return 0; } };
    if (hiddenNow()) LT.hidden = LT.lastHidden = 0;
    // Hidden and shown again before this file ran, where the browser keeps that (Chrome).
    try {
      const was = performance.getEntriesByType('visibility-state').findLast((e) => e.name === 'hidden');
      if (was) LT.hidden = LT.lastHidden = Math.round(was.startTime);
    } catch (e) {}
    try {
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) return;
        LT.lastHidden = Math.round(clock());
        if (LT.hidden == null) LT.hidden = LT.lastHidden;
      });
    } catch (e) {}
    const watch = (type, take) => {
      try { new PerformanceObserver((list) => list.getEntries().forEach(take)).observe({ type, buffered: true }); } catch (e) {}
    };
    // Read once: Safari gives a page's start some milliseconds apart from one read to the
    // next, and a load kept twice, as it settles and as it is left, is one by this time.
    const began = (() => { try { return performance.timeOrigin || (Date.now() - clock()); } catch (e) { return Date.now(); } })();
    watch('paint', (e) => {
      if (LT.paint[e.name] != null) return;
      LT.paint[e.name] = Math.round(e.startTime);
      if (e.name !== 'first-contentful-paint') return;
      loadSoon();
      setTimeout(() => {
        const fcp = LT.paint['first-contentful-paint'], lcp = LT.paint['largest-contentful-paint'] ?? null;
        upTo('__adoptTiming', { page: true, t: Math.round(began + fcp), fcp, lcp,
                                hidden: fcp > KEPT.mostMs || (LT.hidden != null && LT.hidden <= (lcp ?? fcp)) });
      }, 3000);
    });
    watch('largest-contentful-paint', (e) => { LT.paint['largest-contentful-paint'] = Math.round(e.startTime); });
    window.__loadAsk = (view, at = clock()) => { if (view) LT.asked[view] = at; };
    window.__loadReady = (view, kind = 'drawn', outcome = kind === 'content' ? kind : undefined, at = clock()) => {
      if (!view) return null;
      const ask = LT.asked[view] ?? 0;
      if (LT.views.some((r) => !r.frame && r.view === view && r.kind === kind && r.ask === Math.round(ask))) return null;
      const row = { n: ++LT.n, view: String(view), kind, ...(outcome && { outcome }), ask: Math.round(ask), at: Math.round(at),
                    ms: Math.round(at - ask), cold: ask === 0,
                    hidden: hiddenNow() || at - ask > KEPT.mostMs || (LT.lastHidden != null && LT.lastHidden >= Math.round(ask)) };
      LT.views.push(row);
      if (LT.views.length > LOAD_CAP) LT.views.splice(0, LT.views.length - LOAD_CAP);
      upTo('__adoptTiming', { ...row, t: Math.round(began + at) });
      if (kind === 'content') window.dispatchEvent(new CustomEvent('web-tools:content', { detail: view }));
      if (row.cold) loadSoon();
      else if (outcome && !row.hidden && row.ms >= KEPT.slowMs) {
        keepSlow('openings', { t: Math.round(began + ask), page: pageName(), view: row.view, outcome, ms: row.ms, ...readsIn(began + ask, began + at) });
      }
      return row;
    };
    // The calls under way in a stretch of time, and how much of it they filled.
    const readsIn = (from, to) => {
      let reads = 0, readMs = 0, upTo = from;
      for (const e of [...(window.__traffic || [])].sort((a, b) => a.t - b.t)) {
        const end = Math.min(to, e.status || e.error ? e.t + e.ms : to);
        if (e.t >= to || end <= from) continue;
        reads++;
        if (end > upTo) { readMs += end - Math.max(upTo, e.t); upTo = end; }
      }
      return { reads, readMs: Math.round(readMs) };
    };
    // When the tap being handled was made, which is before its handler ran where the page was busy.
    const tapped = () => {
      const now = clock(), e = window.event, at = e && e.isTrusted ? e.timeStamp : now;
      return at > 0 && at <= now && now - at < 30000 ? at : now;
    };
    // What a selector finds in a box and nothing has put away. checkVisibility alone is
    // slow to answer for an element in a hidden part, and a view keeps every tab it has
    // drawn, so the selector leaves out what x-show hides and is asked first.
    const inSight = (box, sel) => [...box.querySelectorAll(sel.split(', ').map((s) => s + ':not([hidden], [hidden] *, [style*="display: none"], [style*="display: none"] *)').join(', '))];
    const seen = (el) => !el.checkVisibility || el.checkVisibility({ checkVisibilityCSS: true });
    // What a page in a frame said of its own first content, '' until it has or where it is another site's.
    const framed = (el) => { try { return el.contentWindow.__loadTiming.views.find((r) => r.kind === 'content' && !r.frame)?.outcome || ''; } catch (e) { return ''; } };
    const looking = new Map();
    // Whether a screen shows this page: five timers in a row on time, 200 ms apart, with
    // no frame since the first was set. A page too busy to draw keeps no time either.
    let frameDue = false;
    const seeFrames = () => {
      if (frameDue || hiddenNow()) return;
      let calm = 0, was = clock();
      frameDue = true;
      requestAnimationFrame(() => { frameDue = false; });
      const tick = () => {
        if (!frameDue || hiddenNow()) { frameDue = false; return; }
        const now = clock();
        calm = now - was < 300 ? calm + 1 : 0; was = now;
        if (calm < 5) { setTimeout(tick, 200); return; }
        frameDue = false;
        LT.lastHidden = Math.round(now);
        LT.hidden ??= LT.lastHidden;
      };
      setTimeout(tick, 200);
    };
    window.__loadPlace = (place, root, { rows = '[data-part="item"], .tabulator-row', asked = false, fresh = false } = {}) => {
      if (!place) return;
      if (!asked) window.__loadAsk(place, tapped());
      const ask = LT.asked[place], kind = asked || fresh ? 'view' : place.split(':')[0], from = clock(), was = failures;
      let before = null, frames = 0;
      const says = (box) => {
        const shown = (el) => !before?.has(el) && seen(el);
        let said = '';
        for (const el of inSight(box, rows + ', [data-shown], iframe')) {
          const one = shown(el) && (el.dataset.shown || (el.nodeName === 'IFRAME' ? framed(el) : 'content'));
          if (one) said = one;
          if (one && one !== 'empty') return one;
        }
        const err = failures > was && inSight(box, '.text-error:not(:empty), .alert-error, [role="alert"]').some(shown);
        return err && !inSight(box, '.loading').some(shown) ? 'failed' : said;
      };
      const look = () => {
        if (looking.get(kind) !== look) return;
        const t = clock();
        let said = '';
        try { const box = asked && ++frames < 3 ? null : root(); said = box && says(box); } catch (e) { /* looked for again */ }
        if (said) {
          // The frame that shows it, though the page may be too busy to write it down for a while after.
          const at = clock();
          looking.delete(kind);
          setTimeout(() => { if (LT.asked[place] === ask) window.__loadReady(place, 'content', said, at); }, 0);
          return;
        }
        if (t - from > 60000) { looking.delete(kind); return; }
        const rest = Math.max((clock() - t) * 8, t - from > 5000 ? 100 : 0);
        if (rest < 16) requestAnimationFrame(look); else setTimeout(() => requestAnimationFrame(look), rest);
      };
      look.opening = asked && ask === undefined;   // the view this page opened on
      looking.set(kind, look);
      try {
        if (fresh) before = new Set(inSight(root(), rows + ', [data-shown]'));
        requestAnimationFrame(look);
        seeFrames();
      } catch (e) { looking.delete(kind); }
    };
    // A framed window's row, as above: kept with this window's numbering and
    // the frame's name. Its `t` stays the frame's own wall time.
    window.__adoptTiming = (row, from) => {
      if (!row) return;
      LT.views.push({ ...row, n: ++LT.n, frame: String(from || 'frame') });
      if (LT.views.length > LOAD_CAP) LT.views.splice(0, LT.views.length - LOAD_CAP);
    };

    // What this load waited on, for the kept days above: the wait before each
    // moment a reader waited through, in the order they came.
    //   first byte, page   the document's answer began, and was all in
    //   library   the pre-build (dist/) was in, or on a page with none the last file
    //             it loaded before Alpine. `library` says where it came from: the
    //             network, this browser's cache, a kept copy GitHub Pages said was
    //             current ('checked'), or 'unknown'
    //   code      the library began to run, here
    //   Alpine    Alpine started
    //   drawn     the view the page opened on was drawn, and `content`, its first
    //             content, or `empty` or `failed` for the message there instead;
    //             else `painted`, the largest paint
    //   left      the reader left or reloaded with none of those yet, or with the
    //             view drawn and still waiting for its content. A page that marks no
    //             content and was not waiting is `painted`, and `open` is how long the
    //             reader stayed
    // A moment the browser does not report is 'unknown', last, and its wait falls
    // into the next. A browser gives no size for a file from another site, and
    // Safari none for one of this site's that it held in its cache.
    // `on` is the file under way for most of the longest wait. A load whose tab
    // was hidden before it ended is not one anybody waited for, and is left out.
    LT.ran = Math.round(clock());
    try { document.addEventListener('alpine:init', () => { LT.alpine ??= Math.round(clock()); }); } catch (e) {}
    const entries = (type) => { try { return performance.getEntriesByType(type); } catch (e) { return []; } };
    const whole = (v) => (v > 0 ? Math.round(v) : null);
    const library = () => {
      const r = entries('resource').find((e) => /^(?!https:..(cdn\.|unpkg|esm\.))[^?]*\/dist\/[\w-]+\.js(\?|$)/.test(e.name));
      if (r) {
        const bytes = r.encodedBodySize || r.decodedBodySize || 0, says = r.transferSize != null && (bytes || new URL(r.name).origin === location.origin);
        return { at: whole(r.responseEnd), bytes: bytes || 'unknown', from: r.deliveryType === 'cache' ? 'cache' : !says ? 'unknown'
          : r.transferSize === 0 ? 'cache' : r.transferSize < bytes ? 'checked' : 'network' };
      }
      const files = (window.__loadedScripts || []).filter((f) => f.status === 'ok' && !(f.endT - began > LT.alpine));
      const bytes = files.reduce((n, f) => n + (window.__ghFiles?.['lib/' + f.path]?.bytes || 0), 0);
      return { at: whole(Math.max(0, ...files.map((f) => f.endT - began))), files: files.length, bytes: bytes || 'unknown', from: 'unknown' };
    };
    const fileOf = (url) => {
      const u = new URL(url), name = u.pathname.split('/').pop();
      return u.host === 'api.github.com' ? u.host : [u.host, name].filter(Boolean).join(' ');
    };
    const loadOf = (leaving) => {
      const nav = entries('navigation')[0] || {}, { at: libAt, ...lib } = library();
      const at = { 'first byte': whole(nav.responseStart), page: whole(nav.responseEnd), library: libAt, code: LT.ran };
      if (LT.alpine != null) at.Alpine = LT.alpine;
      const cold = LT.views.filter((r) => r.cold && !r.frame);
      for (const r of cold) at[r.outcome || r.kind] ??= r.at;
      const paint = LT.paint['largest-contentful-paint'] ?? LT.paint['first-contentful-paint'];
      // A page that marks nothing was left waiting only where it had drawn nothing, or still
      // loads. One that shows another page in a frame has drawn that, and the framed page
      // keeps a load of its own.
      const framing = () => inSight(document, 'iframe').some((f) => { try { return seen(f) && f.contentDocument?.readyState !== 'loading'; } catch (e) { return true; } });
      const waited = () => !framing() && (looking.size || paint == null || (LT.alpine == null && document.querySelector('[x-data]')) || inSight(document, '.loading').some(seen));
      const left = leaving && !cold.some((r) => r.kind === 'content') && !!(cold.length ? looking.get('view')?.opening : waited());
      if (left) at.left = Math.round(clock());
      else if (!cold.length) { if (paint == null) return null; at.painted = paint; }
      const waits = {}, ends = Object.entries(at).filter(([, v]) => v != null).sort((a, b) => a[1] - b[1]);
      let ms = 0, longest = null, on = null;
      for (const [name, v] of ends) {
        waits[name] = v - ms;
        if (!longest || v - ms > longest.ms) longest = { name, ms: v - ms, from: ms };
        ms = v;
      }
      for (const name of Object.keys(at)) waits[name] ??= 'unknown';
      if (ms > KEPT.mostMs || (LT.hidden != null && LT.hidden < ms - (left ? 100 : 0))) return null;
      for (const r of entries('resource')) {
        const under = Math.min(longest.from + longest.ms, r.responseEnd) - Math.max(longest.from, r.startTime);
        if (/^http/.test(r.name) && under > (on ? on.ms : longest.ms / 2)) on = { file: fileOf(r.name), ms: Math.round(under) };
      }
      return { t: Math.round(began), page: pageName(), view: cold[0]?.view || viewName(), ms, waits, longest: longest.name, on, library: lib,
               ...(leaving && at.painted != null && { open: Math.round(clock()) }) };
    };
    window.__loadOf = () => loadOf(false);   // for the Traffic pane (kits/traffic-openings.js)
    // Written two seconds after the last of these moments, and as the page is left.
    let loadT = 0, loadDone = '';
    const keepLoad = (leaving) => {
      clearTimeout(loadT);
      try {
        const load = loadOf(leaving), now = JSON.stringify(load);
        if (!load || now === loadDone || (load.waits.left != null && load.ms < KEPT.slowMs)) return;
        loadDone = now;
        keepSlow('loads', load);
      } catch (e) { window.__note?.(e, { where: 'gh-boot.js', why: 'What this load waited on is not kept' }); }
    };
    const loadSoon = () => { clearTimeout(loadT); loadT = setTimeout(keepLoad, 2000); };
    leaving(() => keepLoad(true));
  }

  // An error's message without what it can quote: the text of a file that is
  // not JSON, which V8 prints between double quotes, a URL's query, a token.
  const plain = (e) => {
    let s = String((e && e.message) || e || 'no reason given');
    if (/JSON/.test(s)) s = s.replace(/(?:\.\.\.)?"[\s\S]*"(?:\.\.\.)?/, 'the file');
    if (window.TOKEN && String(window.TOKEN).length > 7) s = s.split(String(window.TOKEN)).join('(token)');
    return redact(s).replace(/\b(bearer|basic|token)\s+[\w.~+/=-]{8,}/gi, '$1 (token)')
      .replace(/(https?:\/\/[^\s?#]+)[?#][^\s)]*/g, '$1')
      .replace(/\s+/g, ' ').trim().slice(0, 200);
  };
  // A job that fails is kept at once. The caller usually catches the same error and
  // notes it, at once or after a read of its own, and that note is then kept in the
  // job's place, with the job's name. The two are joined by the error, or by what it
  // says where the caller made one of its own.
  const untold = [], told = new WeakSet();
  const jobFailed = (job, error) => {
    try {
      const f = { where: 'job', why: plain(job.name), message: plain(error) };
      if (error && typeof error === 'object') told.add(error);
      untold.push({ f, error });
      if (untold.length > 60) untold.shift();
      keepFailure(f);
    } catch (e) { /* its message cannot be read */ }
  };
  const jobOf = (error, message) => {
    const said = (x) => x.replace(/\d+/g, '#');
    const u = untold.findLast((u) => u.error === error) || untold.findLast((u) => said(u.f.message) === said(message));
    return u ? untold.splice(untold.indexOf(u), 1)[0].f : null;
  };

  // ── The job ledger ──────────────────────────────────────────────────────
  // window.__jobs records the work a page starts on its own: a cache check on
  // arrival, a poll on a timer, a crawl a tap began. The traffic ledger below
  // says what went over the wire and cannot say why (lib/kits/traffic.js, "What
  // it does NOT give"); this is the why. The app's Traffic pane reads both.
  //
  // A job is a NAMED FRAME, and that frame is the whole attribution mechanism.
  // window.__job(name, opts, fn) runs fn inside an async function named
  // `__job_<id>`. V8 (Chrome, Edge) appends every awaiting async caller to
  // Error.stack, so a fetch made anywhere down fn's await chain finds that name
  // in its own stack, and two jobs running at once each claim their own calls.
  // The frame is named here because a file's name (`caller`, below) cannot tell
  // two jobs of one file apart.
  //
  // Where it does not reach, a call stays unattributed rather than guessed: a
  // `.then` chain or a timer inside a job breaks the await chain, and Safari
  // and Firefox put no async frames in a stack at all. In such an engine, and
  // only there, a call made while exactly one job runs is credited to it with
  // jobBy 'time', a weaker claim the pane marks as one.
  //
  // Bounded: the newest JOBS_CAP jobs, each holding counters and primitives,
  // never a reference, so the ledger cannot keep a crawl's document alive.
  // window.__jobArmed holds what is scheduled to run next, keyed by its owner.
  if (!window.__job) {
    const JOBS_CAP = 200;
    window.__jobs = window.__jobs || [];
    window.__jobArmed = window.__jobArmed || {};
    // When the tab went into and out of the background, so the pane can shade
    // the hidden stretches of its timeline. One row per change, capped.
    window.__visibility = window.__visibility || [{ t: Date.now(), hidden: hiddenNow() }];
    try {
      document.addEventListener('visibilitychange', () => {
        window.__visibility.push({ t: Date.now(), hidden: hiddenNow() });
        if (window.__visibility.length > 200) window.__visibility.splice(1, window.__visibility.length - 200);
        fireTraffic();
      });
    } catch (e) { /* no document: nothing to shade */ }
    const running = new Map();
    let seq = 0;
    let asyncStacks = false;
    (async function __jobProbe() {
      await (async () => { await null; asyncStacks = /__jobProbe/.test(String(new Error().stack || '')); })();
    })().catch(() => {});

    // A crawl answers with { committed, changed } or { skipped, reason } or
    // { error }, beside the whole document it built. Only the primitives stay.
    const outcome = (v) => {
      if (!v || typeof v !== 'object') return null;
      const o = {};
      for (const k of ['committed', 'changed', 'skipped', 'reason', 'error']) {
        const x = v[k];
        if (x == null || typeof x === 'object') continue;
        o[k] = typeof x === 'string' ? x.slice(0, 200) : x;
      }
      return Object.keys(o).length ? o : null;
    };

    window.__job = function (name, opts, fn) {
      if (typeof opts === 'function') { fn = opts; opts = {}; }
      opts = opts || {};
      const id = ++seq;
      const job = { id, name: String(name || 'job'), cause: String(opts.cause || ''), t: Date.now(), end: 0,
                    state: 'running', error: null, result: null, hidden: hiddenNow(),
                    calls: 0, wire: 0, unknown: 0, errors: 0, writes: 0, hiddenCalls: 0, hiddenWire: 0 };
      window.__jobs.push(job);
      if (window.__jobs.length > JOBS_CAP) window.__jobs.splice(0, window.__jobs.length - JOBS_CAP);
      running.set(id, job);
      fireTraffic();
      const mark = '__job_' + id;
      const run = { async [mark]() { return await fn(); } }[mark];
      const settle = (state) => { job.end = Date.now(); job.state = state; running.delete(id); fireTraffic(); };
      return run().then((v) => {
        job.result = outcome(v);
        settle(job.result && job.result.error ? 'failed' : 'done');
        if (job.state === 'failed') jobFailed(job, job.result.error);
        return v;
      }, (e) => {
        job.error = String((e && e.message) || e).slice(0, 300);
        settle('failed');
        jobFailed(job, e);
        throw e;
      });
    };

    // The job a call belongs to, read at the moment it goes out. Free while no
    // job runs, which is most of a tab's life: the stack is captured only then.
    window.__jobOf = function () {
      if (!running.size) return null;
      const m = stackNow().match(/__job_(\d+)/);
      if (m) return { id: +m[1], job: running.get(+m[1]) || null, by: 'stack' };
      if (!asyncStacks && running.size === 1) {
        const job = running.values().next().value;
        return { id: job.id, job, by: 'time' };
      }
      return null;
    };

    window.__jobArm = function (key, name, at) {
      window.__jobArmed[key] = { name: String(name), at: +at || 0 };
      fireTraffic();
    };
    window.__jobDisarm = function (key) {
      if (!(key in window.__jobArmed)) return;
      delete window.__jobArmed[key];
      fireTraffic();
    };
  }

  // ── Failures the page went on without ───────────────────────────────────
  // window.__notes records an error the code caught and survived: a list that
  // could not be read and was left out, a kit that did not load. The view tells
  // the reader; this keeps the reason, and the Traffic pane's Live page shows
  // it beside the jobs. Each is kept past the page too (keepFailure, above).
  //
  // window.__note(error, { where, why }): `where` is the file that caught it,
  // `why` what the page goes without, as in 'lists/a.json is left out'. It
  // returns nothing, never throws and never waits. A caller writes
  // `window.__note?.(e, ...)`, since a page may run before this file does.
  //
  // One entry a failure: { id, where, why, message, job, t, last, count }, `t`
  // the first time and `last` the latest. The same failure again raises
  // `count`; figures are left out of the comparison, since GitHub's message
  // carries the calls remaining. The list keeps the NOTES_CAP seen last.
  if (!window.__note) {
    const NOTES_CAP = 60;
    window.__notes = window.__notes || [];
    let noted = 0;
    window.__note = function (error, about) {
      try {
        const where = String((about && about.where) || ''), why = String((about && about.why) || '').slice(0, 200);
        const message = plain(error), now = Date.now(), list = window.__notes;
        const owner = window.__jobOf ? window.__jobOf() : null, ended = jobOf(error, message);
        const job = (owner && owner.job && owner.job.name) || (ended && ended.why) || '';
        if (error && typeof error === 'object') told.add(error);
        const key = sameFailure({ where, why, message }), at = list.findIndex((n) => sameFailure(n) === key);
        const was = at < 0 ? null : list.splice(at, 1)[0];
        list.push(was ? { ...was, message, job: job || was.job, last: now, count: was.count + 1 }
                      : { id: ++noted, where, why, message, job, t: now, last: now, count: 1 });
        if (list.length > NOTES_CAP) list.splice(0, list.length - NOTES_CAP);
        fireTraffic();
        keepFailure({ where, why: plain(why), message, ...(job && { job: plain(job) }), ...(ended && { instead: ended }) });
      } catch (e) { /* the record is never what breaks the page */ }
    };
    // And an error nothing caught, such as a binding that names something not
    // loaded yet, unless a note or a failed job has told it already.
    const uncaught = (e) => {
      if (e && !told.has(e)) window.__note?.(e, { where: (window.__trafficCallerOf && window.__trafficCallerOf(e.stack)) || pageName(), why: 'Nothing caught this error' + (e.expression ? ', in ' + e.expression : '') });
    };
    try {
      window.addEventListener('error', (ev) => uncaught(ev.error));
      window.addEventListener('unhandledrejection', (ev) => uncaught(ev.reason));
    } catch (e) { /* no window to listen on */ }
  }

  // ── No script behind a link ─────────────────────────────────────────────
  // A page may take its content whole from the address that opened it, so a link in
  // that content is whatever its author wrote. One that is a script would run with the
  // reader's saved token, so a click on it goes nowhere. A bookmarklet offered to be
  // dragged says draggable="true".
  if (typeof document !== 'undefined' && !window.__scriptLinks) {
    window.__scriptLinks = true;
    document.addEventListener('click', (e) => {
      const a = e.composedPath().find((n) => n.localName === 'a'), href = a && (a.getAttribute('href') || a.getAttribute('xlink:href'));
      if (!href || a.getAttribute('draggable') === 'true') return;
      let to = ''; try { to = new URL(href, document.baseURI).protocol; } catch { return; }
      if (to !== 'javascript:') return;
      e.preventDefault();
      window.__note?.(new Error('The link is a script'), { where: 'gh-boot.js', why: 'A link in this page is not followed' });
    }, true);
  }

  // ── The traffic ledger ──────────────────────────────────────────────────
  // window.__traffic records every programmatic request the page makes, so the
  // FAB's Traffic tab can answer "what is this thing pulling" without dev
  // tools, the way __loadedScripts answers "is X loaded". lib/kits/traffic.js holds
  // the analysis; this is only the collection, and it is deliberately the
  // cheapest thing that is still accurate.
  //
  // The wrap point is window.fetch rather than GH.prototype.req, and the choice
  // decides what the tab can see. req() returns parsed JSON, so a wrapper there
  // could only re-stringify and guess at a byte count (GitHub pretty-prints its
  // JSON, so the guess runs low). fetch sees the Response, where content-length
  // is the compressed body as sent, and it is CORS-safelisted, so it reads
  // cross-origin with no cooperation from the server. One wrap point also
  // catches the GraphQL path in gh-fetch.js, the raw loads in gh-api.js, the
  // jsDelivr calls, and anything a page fetches on its own, none of which a
  // req() wrapper would see.
  //
  // We never touch the body. No clone(), no text(): the response stream is
  // handed back exactly as it arrived, so nothing downstream can be starved by
  // the instrument. That is also why decoded size is absent here and comes from
  // the get() wrapper below, which is handed the text anyway.
  //
  // Resource Timing covers what happened BEFORE this wrapper (the document, the
  // CDN tags, gh-api.js itself) and is read separately by the Boot band. The
  // two do not double count: Boot describes one page load, this describes the
  // calls made since.
  if (!window.__trafficWrapped && typeof window.fetch === 'function') {
    window.__trafficWrapped = true;
    window.__traffic = window.__traffic || [];
    // Trimming keeps a long activity crawl from growing the array without
    // bound, so the running totals live apart from the rows they came from: the
    // count and the byte figure stay honest after the rows scroll off.
    window.__trafficTotals = { calls: 0, wire: 0, unknown: 0, errors: 0, ms: 0, trimmed: 0, writes: 0, sent: 0 };
    const CAP = 400;
    // As Traffic.isFailed has it (kits/traffic.js, which this file loads): a 404
    // is usually the page looking for a file a repository does not keep.
    const isFailed = (row) => !!row.error || (row.status >= 400 && row.status !== 404);
    // A call as it goes out: its row, its place in the tab's sequence (`n`, a key
    // that survives trimming), and what it sends.
    const file = (row) => {
      const T = window.__traffic, totals = window.__trafficTotals;
      T.push(row);
      if (T.length > CAP) { T.splice(0, T.length - CAP); totals.trimmed++; }
      row.n = ++totals.calls;
      if (row.method !== 'GET' && row.method !== 'HEAD') totals.writes++;
      if (typeof row.sent === 'number') totals.sent += row.sent;
    };
    // One that has its answer already, from a frame or from before this file.
    const addRow = (row) => {
      const totals = window.__trafficTotals;
      file(row);
      if (typeof row.wire === 'number') totals.wire += row.wire; else if (!row.error) totals.unknown++;
      if (isFailed(row)) totals.errors++;
      totals.ms += row.ms || 0;
    };

    // The one hook into the ledger from above: gh-api reads an error body it
    // already had to parse, and names the row it belongs to. Newest match wins,
    // since a crawl can have the same URL in flight more than once and the one
    // that just failed is the one that just settled.
    window.__noteApiError = (url, status, message) => {
      if (!message) return;
      for (let i = window.__traffic.length - 1; i >= 0; i--) {
        const e = window.__traffic[i];
        if (e.url === url && e.status === status) { e.msg = message; return; }
      }
    };

    // ── Which code made a call ──────────────────────────────────────────
    // `caller` names the file whose code asked for the call, so the Traffic
    // page can say which code spends the GitHub budget. A caller may name
    // itself: gh-api's _send puts an explicit `caller` option, and any code
    // may set window.__ghCaller around a fetch. Otherwise it is read off the
    // stack: the first frame in a lib/ file or a page, skipping the library's
    // own plumbing (the loader, this file, auth, GraphQL, the store, the kept
    // files) and the pre-build's module body (dist/). Loaded files carry a sourceURL
    // (gh-api.js, load()), which is what gives their frames a name; where a
    // browser does not honour it the frames are anonymous, nothing matches,
    // and the call is filed by its job or view instead (Traffic.callerOf).
    // Each frame line is parsed once.
    const CALLER_SKIP = /^(?:gh-api|gh-boot|gh-auth|gh-fetch|gh-store|build|kits\/kept-files)\.js$/;
    const frameMemo = new Map();
    const fileOfLine = (line) => {
      let v = frameMemo.get(line);
      if (v !== undefined) return v;
      v = '';
      const m = /([^\s()@]+?)(?::\d+){1,2}\)?\s*$/.exec(line);
      if (m) {
        const file = m[1].replace(/[?#].*$/, '');
        const lib = /(?:^|\/)lib\/(.+\.js)$/.exec(file);
        if (lib) v = CALLER_SKIP.test(lib[1]) ? '' : lib[1];
        else {
          const page = /(?:^|\/)((?:pages|app)\/.+\.html)$/.exec(file);
          if (page) v = page[1];
        }
      }
      if (frameMemo.size > 2000) frameMemo.clear();
      frameMemo.set(line, v);
      return v;
    };
    const callerOf = (stack) => {
      const lines = String(stack || '').split('\n');
      for (let i = 0; i < lines.length; i++) { const v = fileOfLine(lines[i]); if (v) return v; }
      return '';
    };
    window.__trafficCallerOf = callerOf;

    // ── Until the counter resets ────────────────────────────────────────
    // How long, in ms, a poller should wait before its next GitHub call:
    // until the core counter's reset when the last reading says nothing is
    // left, else 0. The reading is this tab's newest core headers
    // (__trafficRates, below), or the minute sample the traffic log keeps
    // in localStorage for every app tab (traffic:counter). A wait, not a
    // block: nothing here stops a call; a poller that asks skips its turn.
    window.__ghRateWait = () => {
      const now = Date.now();
      const r = (window.__trafficRates || {}).core;
      if (r && r.remaining === 0 && r.reset > now) return r.reset - now + 1000;
      try {
        const c = JSON.parse(localStorage.getItem('traffic:counter') || '{}') || {};
        const k = Object.keys(c).filter(k => typeof c[k].used === 'number').sort().pop();
        const s = k && c[k];
        if (s && s.limit && s.used >= s.limit && s.reset * 1000 > now && (!r || r.at < s.at)) return s.reset * 1000 - now + 1000;
      } catch (e) {}
      return 0;
    };

    const origFetch = window.fetch;
    window.fetch = function (input, init) {
      let url = '', method = 'GET';
      try { url = typeof input === 'string' ? input : (input && input.url) || String(input); } catch (e) {}
      // The method, because without it a WRITE is indistinguishable from a read.
      // gh-store PUTs to the same contents/ endpoint gh.load() GETs from, so the
      // single most consequential thing this library does over the network was
      // rendering as an ordinary row. Read from init first, then a Request
      // object, since either carries it.
      try { method = (init && init.method) || (input && input.method) || 'GET'; } catch (e) {}
      // `via` is the repo path a gh.load()/read() was fetching when this call
      // went out, set synchronously by the get() wrapper below. It is what
      // separates the library pulling its own code from a page reading a file,
      // two things that share the contents/ endpoint exactly.
      // `job` is the job ledger's id for the work that made this call, and
      // `where` the view on screen when it went out, which is all the pane can
      // say about a call no job claims. `hidden` is whether the tab was in the
      // background, the state Chrome judges a tab's work in.
      let owner = null;
      try { owner = window.__jobOf ? window.__jobOf() : null; } catch (e) {}
      let where = '';
      try { where = typeof window.__trafficWhere === 'function' ? String(window.__trafficWhere() || '') : ''; } catch (e) {}
      const entry = { url, method: String(method).toUpperCase(), via: window.__ghGetPath || null,
                      t: Date.now(), ms: 0, status: 0, wire: null, error: null, rate: null,
                      hidden: hiddenNow(), job: owner ? owner.id : null, jobBy: owner ? owner.by : null, where,
                      sent: null, op: null, caller: null };
      try { entry.caller = window.__ghCaller || callerOf(stackNow()) || null; } catch (e) {}
      // What went UP, which a response's content-length never shows: a write's
      // body, in bytes, where the body is text or bytes. And for GraphQL, which
      // every query reaches at one URL, the operation's name with a short hash
      // of its variables, so the same query with the same variables is the
      // repeat and two different queries are not.
      try {
        const body = init && init.body;
        if (typeof body === 'string') entry.sent = new TextEncoder().encode(body).length;
        else if (body && typeof body.byteLength === 'number') entry.sent = body.byteLength;
        else if (body && typeof body.size === 'number') entry.sent = body.size;
        if (typeof body === 'string' && /\/graphql(?:$|\?)/.test(url)) {
          const q = JSON.parse(body), name = /\b(?:query|mutation)\s+([A-Za-z_]\w*)/.exec(q.query || '');
          const vars = JSON.stringify(q.variables || {});
          let h = 5381;
          for (let i = 0; i < vars.length; i++) h = ((h << 5) + h + vars.charCodeAt(i)) >>> 0;
          entry.op = (name ? name[1] : 'anonymous') + '#' + h.toString(36);
        }
      } catch (e) {}
      const job = owner && owner.job, totals = window.__trafficTotals;
      const t0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
      file(entry);
      if (job) {
        job.calls++;
        if (entry.hidden) job.hiddenCalls++;
        if (entry.method !== 'GET' && entry.method !== 'HEAD') job.writes++;
      }

      const settle = () => {
        entry.ms = Math.round(((typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now()) - t0);
        totals.ms += entry.ms;
        fireTraffic();
        // Up to the ledger host, once settled, with its job by name: a job's
        // id means nothing in the host's ledger.
        upTo('__adoptTraffic', { ...entry, jobName: job ? job.name : null });
      };

      let res;
      try { res = origFetch.apply(this, arguments); } catch (e) {
        entry.error = (e && e.message) || String(e);
        totals.errors++;
        if (job) job.errors++;
        settle();
        throw e;
      }
      return Promise.resolve(res).then(r => {
        try {
          entry.status = r.status;
          const cl = r.headers && r.headers.get('content-length');
          if (cl != null && cl !== '') {
            entry.wire = Number(cl); totals.wire += entry.wire;
            if (job) { job.wire += entry.wire; if (entry.hidden) job.hiddenWire += entry.wire; }
          }
          else { totals.unknown++; if (job) job.unknown++; }
          // GitHub exposes the rate-limit headers to CORS readers; other hosts
          // send nothing and leave the reading untouched, which is why this is
          // a null-check rather than a per-host branch.
          const rem = r.headers && r.headers.get('x-ratelimit-remaining');
          const used = r.headers && r.headers.get('x-ratelimit-used');
          const resName = r.headers && r.headers.get('x-ratelimit-resource');
          const reset = r.headers && r.headers.get('x-ratelimit-reset');
          // Per row as well as globally: a run that failed halfway wants to say
          // whether the quota was gone at that moment, and a running total
          // cannot answer that after the fact.
          if (rem != null && rem !== '') entry.rate = Number(rem);
          if (used != null && used !== '') entry.rateUsed = Number(used);
          if (resName) entry.rateResource = resName;
          // GitHub keeps one counter per resource (core, graphql, search), each
          // with its own limit and reset. Each goes to window.__trafficRates by
          // name; the two globals a reader quotes follow core alone, or a
          // graphql reply would make the figure jump between two counters.
          if (entry.rate != null) {
            const k = resName || 'core';
            const rates = (window.__trafficRates ||= {});
            rates[k] = { remaining: entry.rate, used: entry.rateUsed ?? null,
                         reset: reset != null && reset !== '' ? Number(reset) * 1000 : null, at: Date.now() };
            if (k === 'core') {
              window.__trafficRate = entry.rate;
              if (rates[k].reset) window.__trafficRateReset = rates[k].reset;
            }
          }
          if (isFailed(r)) { totals.errors++; if (job) job.errors++; }
        } catch (e) {}
        settle();
        return r;
      }, e => {
        entry.error = (e && e.message) || String(e);
        totals.errors++;
        if (job) job.errors++;
        settle();
        throw e;
      });
    };

    // A framed window's settled call, as above: a row of this ledger with its
    // own place in the sequence, no job here, and `where` naming the frame,
    // so the pane lists a frame's calls the way it lists a view's.
    window.__adoptTraffic = (e, from) => {
      if (!e) return;
      const frame = String(from || 'frame');
      addRow({ ...e, job: null, jobBy: null, where: 'frame ' + frame, frame });
      fireTraffic();
    };

    // Calls a page made before this ledger existed (app/index.html resolves
    // a ?use= branch to its commit before it imports the bundle), filed as
    // its first rows with the caller the page gave them.
    for (const e of (window.__preTraffic || []).splice(0)) {
      addRow({ via: null, wire: null, rate: null, hidden: false, job: null, jobBy: null, where: '', sent: null, op: null, ...e });
    }

    // The default Resource Timing buffer is 250 entries and drops silently once
    // full, which on an icon-heavy page would make the Boot band understate the
    // load it is there to measure.
    try { performance.setResourceTimingBufferSize(600); } catch (e) {}
  }

  // ── Register daisyUI's colours with Tailwind ──────────────────────────────
  // WITHOUT THIS, A THEME COLOUR CARRYING AN OPACITY MODIFIER GENERATES NOTHING
  // UNDER A VARIANT. `bg-primary/10` paints and `hover:bg-primary/10` does not;
  // so do hover:bg-base-200/60, hover:text-base-content/70,
  // hover:border-primary/50 and every group-hover: form. Measured in Chromium
  // with getComputedStyle either side of a real hover.
  //
  // The cause is this stack rather than either library. Pages here load daisyUI
  // as a PREBUILT stylesheet next to Tailwind's browser JIT, so the two share no
  // theme registry: daisyUI ships each colour's `hover:` rule at full opacity
  // only and no group-hover: rules at all, and Tailwind, never having been told
  // that `primary` names a colour, cannot compose one with an opacity modifier
  // itself. In a compiled build `@plugin "daisyui"` would do this registration;
  // over a CDN nothing does.
  //
  // `@theme inline` is what makes the self-reference safe. Inline means Tailwind
  // uses the var() in the utilities it generates and emits no :root value of its
  // own, so daisyUI's per-theme values keep winning and `bg-primary` is still
  // the theme's primary. A plain @theme would publish these names at :root and
  // fight the theme it is trying to describe.
  //
  // It is here rather than in 79 page heads because every page pays for gh-boot
  // and almost every dead class lives in a component that renders into whichever
  // page hosts it. Injecting after Tailwind's own script has run still registers;
  // that was measured too, and is why this can be a boot step at all.
  try {
    if (typeof document !== 'undefined' && document.head &&
        !document.getElementById('gh-daisy-theme')) {
      const NAMES = ['primary', 'secondary', 'accent', 'neutral',
                     'base-100', 'base-200', 'base-300', 'base-content',
                     'info', 'success', 'warning', 'error',
                     'primary-content', 'secondary-content', 'accent-content',
                     'neutral-content', 'info-content', 'success-content',
                     'warning-content', 'error-content'];
      const style = document.createElement('style');
      style.id = 'gh-daisy-theme';
      style.setAttribute('type', 'text/tailwindcss');
      style.textContent = '@theme inline {\n'
        + NAMES.map((n) => '  --color-' + n + ': var(--color-' + n + ');').join('\n')
        + '\n}';
      document.head.appendChild(style);
    }
  } catch (e) { /* a page with no Tailwind loses nothing by this failing */ }

  // Default favicon: give every library page the web-tools project mark (the
  // slot-split hex nut) UNLESS the page already declares its own icon — so a
  // page's bespoke favicon (e.g. toss-render's 🥏) always wins, and pages that
  // set none inherit the brand instead of a blank tab. Inlined as a data URI so
  // it needs no network and works offline; lib/favicon.svg is the canonical twin.
  // Best-effort: a favicon is cosmetic and must never break the boot chain.
  try {
    if (typeof document !== 'undefined' && document.head &&
        !document.querySelector('link[rel~="icon"]')) {
      const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="4.5 4.5 23 23">'
        + '<mask id="s" maskUnits="userSpaceOnUse" x="0" y="0" width="32" height="32">'
        + '<rect width="32" height="32" fill="#fff"/>'
        + '<rect x="14.6" y="4" width="2.8" height="24" fill="#000"/>'
        + '<circle cx="16" cy="16" r="4.5" fill="#000"/></mask>'
        + '<path fill="#2563eb" mask="url(#s)" d="M10.5 6.474 21.5 6.474 27 16 21.5 25.526 10.5 25.526 5 16Z"/></svg>';
      const link = document.createElement('link');
      link.rel = 'icon';
      link.type = 'image/svg+xml';
      link.href = 'data:image/svg+xml,' + encodeURIComponent(svg);
      document.head.appendChild(link);
    }
  } catch (e) { /* favicon is cosmetic; ignore */ }

  // A load whose underlying fetch never returns leaves its entry on
  // 'pending' forever — a silent spinner in the Scripts tab with no signal.
  // After STALL_MS, flip a still-pending row to a visible 'error' with the
  // elapsed time so the stall surfaces. It's diagnostic, not fatal: the
  // original promise stays alive, so if the load later settles the try/catch
  // below overwrites this with the real ok/error outcome (self-healing).
  // It is noted, and a page that has not started yet says that it waits.
  const STALL_MS = 15000;
  const proto = window.gh.constructor.prototype;
  const origLoad = proto.load;
  proto.load = async function(path, opts) {
    // Attribution rides on the scoped `gh` each loaded script is handed:
    // gh-api.js's load() proxy stamps opts.by = the loading script's path, so
    // a script that pulls children via its own `gh` records who pulled them.
    // Absent an explicit by, it's direct.
    const requester = opts?.by || '(direct)';
    let cached = loadCache.get(path);
    // A load that failed answers every later ask with the same failure, unless
    // the caller asks for another try (opts.retry): the same row, loaded again.
    const again = !!opts?.retry && cached?.entry.status === 'error';
    if (cached && !again) {
      cached.entry.by.add(requester);
      fire();
      return cached.promise;
    }

    const entry = cached?.entry || { path, auto: requester === 'gh-boot.js', by: new Set() };
    Object.assign(entry, { t: Date.now(), status: 'pending', error: null });
    entry.by.add(requester);
    if (!cached) window.__loadedScripts.push(entry);
    loadCache.set(path, { entry });
    fire();

    const promise = (async () => {
      const stallTimer = setTimeout(() => {
        if (entry.status !== 'pending') return;
        entry.status = 'error';
        entry.error = `stalled: no response in ${STALL_MS}ms`;
        entry.endT = Date.now();
        fire();
        const e = new Error('lib/' + path + ' has not come in ' + STALL_MS / 1000 + ' seconds');
        window.__note?.(e, { where: 'gh-boot.js', why: 'The page waits for one of its files' });
        window.ghAuth?.bootFailed?.(e, true);
      }, STALL_MS);
      try {
        const r = await origLoad.call(this, path);
        clearTimeout(stallTimer);
        entry.status = 'ok';
        entry.error = null;
        entry.endT = Date.now();
        fire();
        return r;
      } catch (e) {
        clearTimeout(stallTimer);
        entry.status = 'error';
        entry.error = (e && e.message) || String(e);
        entry.endT = Date.now();
        fire();
        throw e;
      }
    })();

    loadCache.set(path, { entry, promise });
    return promise;
  };

  // Mirror the load registry for read(): record each resolved data read on
  // window.__reads ({ path, value, t }, newest value per path) and fire a
  // 'reads' event. The export kit (kits/export.js) reads this to assemble
  // "page + the data it read()s" zips, and the FAB surfaces the count. Lives
  // here, not in gh-api.js, so the loader itself changes rarely.
  if (!proto.__readWrapped) {
    proto.__readWrapped = true;
    window.__reads = window.__reads || [];
    const fireReads = () => window.dispatchEvent(new CustomEvent('reads'));
    const origRead = proto.read;
    proto.read = async function(path) {
      const value = await origRead.call(this, path);
      const entry = { path, value, t: Date.now() };
      const i = window.__reads.findIndex(e => e.path === path);
      if (i >= 0) window.__reads[i] = entry; else window.__reads.push(entry);
      fireReads();
      return value;
    };
  }

  // Per-file byte counts, and the one fact the Scripts list could not tell you:
  // whether a load cost anything. get() is the single door every load() and
  // read() goes through, and the pre-build (lib/build.js) overrides it to
  // serve own code from an inlined cache, stamping sha 'build:<ref>' on what it
  // serves. So the sha is the tell: a page importing dist/web-tools.js pulls
  // thirty modules and spends network on none of them, and until now the
  // Scripts tab reported that identically to thirty real fetches.
  //
  // Recorded here rather than derived from the traffic ledger because a
  // correlation by time window would misattribute under concurrency, and
  // because get() is handed the decoded text anyway: its length is exact, where
  // content-length on the wire is compressed and per-request.
  if (!proto.__getWrapped) {
    proto.__getWrapped = true;
    window.__ghFiles = window.__ghFiles || {};
    const origGet = proto.get;
    proto.get = async function (p, opts) {
      // Caller attribution for the one case that needed it, bought without a
      // caller registry and without touching gh-api.js.
      //
      // From entering get() to the fetch() call there is NO await: get() calls
      // this.req(...) synchronously, req() runs synchronously as far as
      // `await fetch(url, ...)`, and the fetch(...) invocation itself is
      // synchronous. A marker set here and cleared the moment the call
      // expression returns is therefore read by the fetch wrapper for exactly
      // this request, and a concurrent get() cannot steal it, because
      // interleaving happens at awaits and there is none inside that window.
      // Proved under concurrency in node/test/traffic.test.mjs rather than
      // argued: this reasoning is exactly the kind that quietly stops holding.
      //
      // The >1 MB git/blobs fallback is a second req AFTER an await, so it
      // lands unattributed. That is honest and rare.
      let pending;
      window.__ghGetPath = p;
      // `opts` rides through: it carries GH.FRESH for a read that feeds a
      // write, and `ref` for a read pinned to a write branch. This wrapper
      // dropped it until 2026-09-29, so every such read on a booted page went
      // through the HTTP cache at the client's own ref.
      try { pending = origGet.call(this, p, opts); }
      finally { window.__ghGetPath = null; }
      const res = await pending;
      try {
        const sha = String((res && res.sha) || '');
        // The row is the copy that RAN. A viewer reading the same path gets the
        // repository's copy (lib/build.js, `bare`), which ran nowhere.
        if (window.__ghFiles[p]?.inlined && !(opts && opts.run) && !sha.startsWith('build:')) return res;
        window.__ghFiles[p] = {
          path: p,
          bytes: (res && typeof res.size === 'number') ? res.size : ((res && res.text) || '').length,
          inlined: sha.startsWith('build:'),
          sha,
          t: Date.now(),
        };
        window.dispatchEvent(new CustomEvent('ghfiles'));
      } catch (e) {}
      return res;
    };
  }

  // Alpine can reach a page's own mount before fab.js is in: Toss starts Alpine to draw
  // a document while its launcher is still on the way. This answers `fab()` until fab.js
  // registers the component of that name, which comes first from then on and starts the mount.
  if (typeof window !== 'undefined') window.fab = () => ({});

  // The FAB is standing equipment: every page that boots this chain gets one
  // unless it mounts its own or opts out with data-no-fab on <html>/<body>.
  // A page with no Alpine gets it pulled in, which is a real cost paid for a
  // real capability; data-no-fab is the way out for a page that must stay
  // framework-free. (The bundle demos are not that case: their shells are
  // Alpine, and only the proof frames they render are framework-free.) The
  // load is deduped by the registry above, so a page that pulls fab.js itself
  // is unaffected. Best-effort: nothing in here may break the boot chain.
  try {
    if (typeof document !== 'undefined' && wantsFab(window)) {
      // gh-boot runs before alpine-bundle can load Alpine, so this listener
      // can't miss the start event.
      let alpineStarted = false;
      document.addEventListener('alpine:initialized', () => { alpineStarted = true; });

      // The fab is loaded in the mount step below, after the page's own chain
      // has gone quiet, so it stands in front of none of it. It registers on
      // load when Alpine is already running, and asks for its own parts.
      const loaded = (path, why) => gh.load(path).then(() => true, e => { window.__note?.(e, { where: 'gh-boot.js', why }); return false; });
      (async () => {
        const sleep = ms => new Promise(r => setTimeout(r, ms));
        if (document.readyState === 'loading')
          await new Promise(r => document.addEventListener('DOMContentLoaded', r, { once: true }));
        await sleep(1500);
        // The load-race guard, two layers. A page whose own chain is slower
        // than this timer (measured live: shorter.html on a phone through a
        // #gh= toss, four sequential API round trips) would get our Alpine
        // started against helpers that have not loaded, throwing from its
        // inline x-data. A page may publish its chain as window.__pageBoot
        // (see the canonical boot block in README.md) and we await it
        // outright; every page that publishes nothing is covered by
        // QUIESCENCE instead: gh-api.js counts in-flight load()s on the GH
        // class, so wait until nothing has loaded for a beat before
        // concluding the page brought no Alpine of its own. Bounded, so a
        // page that trickles loads indefinitely still gets its FAB; a failed
        // chain still gets it too.
        try { if (window.__pageBoot) await window.__pageBoot; } catch (e) {}
        const GHC = window.GH;
        for (let t = 0; t < 12000; t += 100) {
          if (!GHC || (!(GHC._loading > 0) && Date.now() - (GHC._loadQuietAt || 0) >= 400)) break;
          await sleep(100);
        }
        if (document.querySelector('[x-data^="fab"]')) return;
        // Now the fab itself. The registry dedupes it against a page that
        // pulled it in its own chain.
        if (!await loaded(FAB_BOOT.fab, 'This page has no floor button')) return;
        // A page that loads Alpine itself is waited for however long its files take:
        // Alpine started before they are in draws the page against names it does not
        // have, and the page stays so. It is given up on once one of them has failed,
        // or gh-auth.js says it did not start, and nothing more is on its way.
        const own = pageLoads(document), brings = !window.__pageBoot && [...document.scripts].some((s) => s.type === 'module' && s.textContent.includes("gh.load('" + FAB_BOOT.alpine));
        const over = () => (document.querySelector('[data-slot="boot-failed"]:not([data-slow])')
          || window.__loadedScripts.some((f) => f.status === 'error' && own.includes(f.path) && !/^stalled/.test(f.error))) && !(GHC?._loading > 0);
        while (brings && !window.Alpine && !over()) await sleep(500);
        // Pages without Alpine get it via alpine-bundle (deduped, and it
        // no-ops the load if Alpine is already present).
        if (!window.Alpine) await loaded(FAB_BOOT.alpine, 'This page has no floor button');
        for (let t = 0; t < 10000 && !alpineStarted; t += 100) await sleep(100);
        if (!window.Alpine || document.querySelector('[x-data^="fab"]')) return;
        const mount = document.createElement('div');
        mount.setAttribute('x-data', 'fab()');
        document.body.appendChild(mount);
        if (alpineStarted) window.Alpine.initTree(mount);
      })();
    }
  } catch (e) { console.warn('gh-boot: FAB mount failed:', e); }

  // The declared sequence, from the BOOT manifest at the top of this file.
  // Use the scoped `gh` handed to this script (not window.gh) so each child
  // is stamped by: 'gh-boot.js' and flagged auto in the Scripts registry.
  //
  // FETCHED TOGETHER, RUN IN ORDER. Each load is one contents-API round trip,
  // and awaiting them one by one put about 200 ms per entry on every chain
  // page's boot (measured 2026-12-12: about 2 s for the eleven entries, paid
  // twice by a page tossed inside the app). Once gh-auth.js has loaded, the
  // client sends the saved token, so the remaining entries are requested at
  // once; gh-api's shared in-flight read hands each load() the request
  // already under way, and the loop still runs the files in manifest order.
  // The page's own files (pageLoads) go out in the same moment, and the page
  // still runs them one after another once this boot resolves.
  // Not before gh-auth.js: an earlier read would go out anonymous, spend the
  // anonymous quota, and miss the authenticated load's memo key. Under the
  // pre-build, get() answers from the frozen cache, so this costs nothing.
  for (const step of BOOT) {
    await gh.load(step.path);
    if (step.init) step.init();
    if (step.path === 'gh-auth.js') {
      const next = BOOT.slice(BOOT.indexOf(step) + 1).map((s) => s.path);
      let own = [];
      try { own = pageLoads(document).filter((p) => !BOOT.some((s) => s.path === p)); } catch (e) {}
      for (const p of [...next, ...own]) gh.get(gh.loadBase + p, { run: true }).catch(() => {});
    }
  }
  // Optional equipment: a failure here must not reject the boot every page awaits.
  try { lookOnDemand(gh, window); } catch (e) { console.warn('gh-boot: look-on-demand failed:', e); }
  try { prebuiltCss(gh, window); } catch (e) { console.warn('gh-boot: prebuilt css failed:', e); }
})();
