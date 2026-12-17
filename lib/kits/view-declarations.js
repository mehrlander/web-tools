// kits/view-declarations.js — one declaration per view: its search and its refreshes.
//
// window.ViewDeclarations, and window.__shell.declareView as its short name.
// A view says once what its search box is and what "refresh" means for it,
// and every surface that needs either reads it here instead of keeping a
// table of its own: the sidebar finder's view prefixes (quick-find.js), the
// FAB's Refresh section (fab.js, About tab), and the Ctrl or Cmd+R shortcut
// (onKey below, wired here on every page that loads this file). Inquiry
// view-search-9l12tr, question 5, and inquiry refresh-shortcut-k8qopw, both
// in web-tools-private.
//
//   declare(id, {
//     search:  { kind: 'filter'|'find'|'query'|'none', prefix: [...], seed, inline,
//                title, icon, sub, go(S, q), seeds },
//     refresh: [{ label, kind, run, last?, default? }],
//   })
//
// A second declare for the same id MERGES: a `search` given replaces the one
// held, and a refresh replaces the held one with the same label. That lets the
// app declare a view's search from its table while the view's own component
// adds the refresh its load(true) offers when it mounts.
//
// REFRESH KINDS, from the refresh-shortcut inventory: 're-read' reads this
// view's source again and is what the shortcut runs; 'crawl' runs a crawl that
// may write, and is only ever a named control; 'reload' reloads the page;
// 'recompute' and 'retry' stay with the view. The shortcut takes the first
// re-read (or the one marked `default`); a view with none leaves the key to
// the browser. A second press within RELOAD_MS, or Shift with it, is also left
// to the browser, so a real reload is always one more press away.
//
// A page outside the app registers the same way, or by an event, which needs
// no reference to this file:
//   document.dispatchEvent(new CustomEvent('web-tools:declare-view',
//     { detail: { id: 'page', entry: { refresh: [...] } } }));
// A page that declares before this file has loaded can push [id, entry] pairs
// onto window.__viewDeclarationQueue; they are declared on load.
//
// Loaded as standing equipment (gh-boot.js BOOT), since the FAB that lists the
// refreshes is on every page. No import/export; the one global is the API.
(function () {
  // Loaded twice (BOOT and a page's own chain) is loaded once: a second run
  // would drop every declaration already made.
  if (window.ViewDeclarations) return;
  const KINDS = ['re-read', 'crawl', 'reload', 'recompute', 'retry'];
  const SEARCH_KINDS = ['filter', 'find', 'query', 'none'];
  const RELOAD_MS = 1500;
  const views = new Map();
  let order = 0;
  let lastPress = 0;

  const emit = () => {
    try { document.dispatchEvent(new CustomEvent('web-tools:views-declared')); } catch {}
  };

  const normSearch = (s) => {
    if (!s) return null;
    const prefix = [].concat(s.prefix || []).map(p => String(p).toLowerCase());
    return { ...s, kind: SEARCH_KINDS.includes(s.kind) ? s.kind : 'filter', prefix };
  };
  const normRefresh = (r) => ({ ...r, busy: false, kind: KINDS.includes(r.kind) ? r.kind : 're-read' });

  const api = {
    KINDS, SEARCH_KINDS, RELOAD_MS,

    declare(id, entry = {}) {
      id = String(id || 'page');
      const held = views.get(id) || { id, search: null, refresh: [], at: 0 };
      if (entry.search !== undefined) held.search = normSearch(entry.search);
      for (const r of [].concat(entry.refresh || [])) {
        if (!r || !r.label || typeof r.run !== 'function') continue;
        const n = normRefresh(r);
        const i = held.refresh.findIndex(x => x.label === n.label);
        if (i >= 0) held.refresh[i] = { ...n, lastRun: held.refresh[i].lastRun };
        else held.refresh.push(n);
      }
      held.at = ++order;
      views.set(id, held);
      emit();
      return held;
    },
    // Drop one refresh (a view's component leaving) or the whole entry.
    forget(id, label) {
      const held = views.get(String(id));
      if (!held) return;
      if (label == null) views.delete(String(id));
      else held.refresh = held.refresh.filter(r => r.label !== label);
      emit();
    },
    get(id) { return views.get(String(id)) || null; },
    all() { return [...views.values()]; },

    // The views with a search prefix, in declaration order: quick-find's lane.
    prefixed() { return api.all().filter(v => v.search && v.search.prefix.length); },
    byPrefix(p) {
      p = String(p || '').toLowerCase();
      return api.prefixed().find(v => v.search.prefix.includes(p)) || null;
    },

    // Which view is on screen. The app sets `current` to read its own view;
    // elsewhere it is the most recently declared entry that has a refresh.
    current: null,
    currentId() {
      if (typeof api.current === 'function') { try { return api.current(); } catch { return null; } }
      const withRefresh = api.all().filter(v => v.refresh.length).sort((a, b) => b.at - a.at);
      return withRefresh[0]?.id || null;
    },
    refreshes(id = api.currentId()) { return id == null ? [] : (api.get(id)?.refresh || []); },
    defaultRefresh(id = api.currentId()) {
      const rs = api.refreshes(id).filter(r => r.kind === 're-read');
      return rs.find(r => r.default) || rs[0] || null;
    },
    // When a refresh last ran: the view's own reading if it gives one, else
    // the last time it was run from here.
    lastAt(r) {
      try { const v = typeof r.last === 'function' ? r.last() : r.last; if (v) return +new Date(v) || 0; } catch {}
      return r.lastRun || 0;
    },
    async run(r) {
      if (!r) return;
      r.busy = true; emit();
      try { return await r.run(); }
      finally { r.busy = false; r.lastRun = Date.now(); emit(); }
    },

    // Ctrl or Cmd+R. Returns true when it took the key.
    onKey(e, now = Date.now()) {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || !(e.key === 'r' || e.key === 'R')) return false;
      if (e.shiftKey) return false;
      const r = api.defaultRefresh();
      if (!r) return false;
      if (now - lastPress < RELOAD_MS) { lastPress = 0; return false; }
      lastPress = now;
      e.preventDefault();
      api.run(r);
      return true;
    },
    // Whether a key press belongs to something in front of the view rather
    // than the view: a deck takeover or an open dialog. The app and a page
    // may replace it.
    skip() {
      try { return !!(window.swipeDeck?.stack?.length || document.querySelector?.('dialog[open]')); } catch { return false; }
    },
    _reset() { views.clear(); order = 0; lastPress = 0; api.current = null; },
  };

  window.ViewDeclarations = api;
  window.__shell = window.__shell || {};
  window.__shell.declareView = (id, entry) => api.declare(id, entry);
  try {
    document.addEventListener('web-tools:declare-view', (e) => {
      const d = e.detail || {};
      api.declare(d.id, d.entry || {});
    });
  } catch {}
  // THE KEY, on every page that loads this file: the app (gh-boot's BOOT and
  // the app's own chain) and a page outside it alike, so a page that declares
  // a re-read takes Ctrl or Cmd+R with no wiring of its own. One listener per
  // window, since this file runs once per window; a framed page has its own
  // window and so its own listener, which hears the keys pressed inside it.
  // A key another handler already took is left alone.
  try {
    if (typeof window.addEventListener === 'function') {
      window.addEventListener('keydown', (e) => {
        if (e.defaultPrevented) return;
        let skip = false;
        try { skip = api.skip(e); } catch {}
        if (!skip) api.onKey(e);
      });
    }
  } catch {}
  const queued = window.__viewDeclarationQueue;
  if (Array.isArray(queued)) for (const [id, entry] of queued.splice(0)) api.declare(id, entry);
})();
