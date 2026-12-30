// The Web Tools launcher, carried onto pages that have none of their own.
//
// WHAT IT IS. The launcher alpineComponents/fab.js mounts, plus a drawer of the
// same shape, holding what a page that is not ours can honestly answer for.
// Tap opens the drawer, a held finger opens the short menu, a drag moves it:
// the fab's three gestures, in the fab's order.
//
// WHAT THE DRAWER IS NOT is the fab's. Two of that drawer's four tabs cannot
// mean anything off our origin: Render reads the GitHub API through a token
// held in localStorage on the web-tools origin, which a foreign origin does not
// have and must not be given, and Inspect lists the modules gh.load() fetched,
// of which a foreign page has none. What a foreign page DOES hold is its own
// content, so most slides here (ALL_SLIDES) are answers it can give: what this
// page is, what it links to, what it says. The Sandbox holds text pasted from
// elsewhere, and Shortcuts the links of userscripts/links.json.
//
// THREE WAYS OUT, because no one of them carries everything. The Log-Repo
// shortcut lands a capture in the repo, but it rides inside a shortcuts:// URL,
// and a URL has a ceiling nobody has measured exactly (14,190 characters is
// known to work; the failure past it would be a truncated payload that arrives
// looking complete). So it is capped well under that (SEND_MAX). The app's Stage
// takes what packs into GZ_MAX. Copy takes anything, since the clipboard has no
// such limit. The caps are on the delivery, never on the selection: a capture
// too big to send is still one you can copy.
//
// SO IT YIELDS. On a page that already carries a fab this must not mount, or
// every web-tools page grows a second launcher beside the real one, which is
// how it read on 2026-09-05 before this rule existed. The fab may not have
// mounted yet at document-end, so the decision is made twice: the synchronous
// tells below, then an observer that removes this one if the real launcher
// appears within a few seconds.
//
// WHY IT IS HAND-STYLED. The house style (skills/html-style) governs pages
// built here; this is markup injected into someone else's document, where
// Tailwind has nothing to compile against and every CDN tag is the first thing
// a Content-Security-Policy refuses. So the winter theme's tokens are written
// out below as literals and the opacity steps go through color-mix, which is
// how Tailwind 4 renders `/10` anyway. Everything sits in a SHADOW ROOT behind
// a CONSTRUCTED stylesheet: a <style> element answers to the page's style-src
// and a constructed sheet is CSSOM, which does not. Measured against
// `script-src 'self'; style-src 'self'`, where the bookmarklet route is refused
// outright and this one mounts intact.
// The build stamp, written here by python/userscript-stub.py from a hash of
// this file's own contents. It lives in the body rather than the stub because
// the stub is pinned to a BRANCH and never changes again: that is what removes
// the reinstall, and it costs the one thing a SHA pin gave for free, namely
// knowing which copy ran. The stamp buys that back, and the drawer shows it.
const BUILD = '9b8d2b6';
const BUILT = '2026-12-29T23:30:41Z';
const REF = 'main';

// Where the current build id is published. The launcher compares its own stamp
// against this and says so when they differ, which is the only way a reader
// learns that the copy they got is behind: any cache between a push and the
// device (GitHub Pages holds the bookmarklet's copy ten minutes) can serve the
// previous body for a while after a push.
//
// It is read from raw.githubusercontent with a cache-buster rather than from
// the CDN, because a manifest served from the same cache as the thing it
// describes can be stale in exactly the case it exists to detect. And it stays
// SILENT on failure: a strict connect-src refuses this fetch, and an
// unlooked-up answer reading as a good one is worse than no verdict, which is
// the rule the shortcut library already runs on its own build manifest.
const MANIFEST = `https://raw.githubusercontent.com/mehrlander/web-tools/${REF}/userscripts/builds.json`;
const SHORTCUT_LINKS_URL = `https://raw.githubusercontent.com/mehrlander/web-tools/${REF}/userscripts/links.json`;
const SHORTCUT_LINKS_CACHE_KEY = 'wt_shortcut_links';
const STAGE = 'https://mehrlander.github.io/web-tools/app/';
const GZ_MAX = 24 * 1024;

// The launcher's own failures, the last twenty, for the Details slide. They go in
// the extension's storage, which no site can read. What went wrong and why, and
// never an address: the page's, the Bridge's or a token could be in one.
const FAILURES = 'wt_launcher_failures';
const keepFailure = async (gm, what, err) => {
  try {
    const kept = JSON.parse(await gm.getValue(FAILURES) || '[]');
    const why = String(err?.message || err || 'no reason given').replace(/\S*:\/\/\S*/g, '(address)').slice(0, 120);
    await gm.setValue(FAILURES, JSON.stringify([...kept, { at: new Date().toISOString(), build: BUILD, what, why }].slice(-20)));
  } catch {}
};

// `stored` is true for a copy the stub fetched after it was installed.
const mountLauncher = ({ app = 'https://mehrlander.github.io/web-tools/app/', gm = null } = {}, stored = false) => {
  if (typeof window === 'undefined' || window.top !== window.self) return;

  const ID = 'wt-launcher';
  if (document.getElementById(ID) || window.__wtLauncherMounting || window.__wtLauncherMounted) return;
  window.__wtLauncherMounting = true;

  const BRIDGE_KEY = 'wt_bridge_url';
  const GH_TOKEN_KEY = 'wt_gh_token';
  const PROPS_CACHE_KEY = 'wt_props_cache_v1';
  const PROPS_REPO = 'mehrlander/web-tools-private';
  const isGhToken = s => /^(ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|[0-9a-f]{40})$/i.test(String(s || '').trim());
  const gmGetFn = (gm && typeof gm.getValue === 'function') ? gm.getValue
    : ((typeof GM !== 'undefined' && typeof GM.getValue === 'function') ? GM.getValue.bind(GM)
      : (typeof GM_getValue === 'function' ? k => Promise.resolve(GM_getValue(k)) : null));
  const gmSetFn = (gm && typeof gm.setValue === 'function') ? gm.setValue
    : ((typeof GM !== 'undefined' && typeof GM.setValue === 'function') ? GM.setValue.bind(GM)
      : (typeof GM_setValue === 'function' ? (k, v) => Promise.resolve(GM_setValue(k, v)) : null));
  const gmXhrFn = (gm && typeof gm.xmlHttpRequest === 'function') ? gm.xmlHttpRequest
    : ((typeof GM !== 'undefined' && typeof GM.xmlHttpRequest === 'function') ? GM.xmlHttpRequest.bind(GM)
      : (typeof GM_xmlhttpRequest === 'function' ? GM_xmlhttpRequest : null));
  const hasRealGm = !!(gmGetFn && gmSetFn);

  // Kept in memory too, for the bookmarklet and for the slide.
  let failures = [];
  const noteFailure = (what, err) => {
    failures = [...failures, { at: new Date().toISOString(), build: BUILD, what, why: String(err?.message || err || 'no reason given') }].slice(-20);
    if (hasRealGm) keepFailure({ getValue: gmGetFn, setValue: gmSetFn }, what, err);
  };

  // What was gathered here outlives a reload the launcher itself asks for. It
  // waits in the extension's storage, where no site can read it, and is taken out
  // at the next opening of the drawer, wherever that is.
  const CARRIED = 'wt_launcher_carried';
  const reloadPage = async () => {
    const typed = q('.paste-input').value;
    if (hasRealGm && (state.pastedItems.length || state.blocks.length || typed.trim())) {
      try {
        await gmSetFn(CARRIED, JSON.stringify({ href: location.href, at: Date.now(), units: state.pastedItems, blocks: state.blocks, typed }));
      } catch (err) { noteFailure('keeping the Sandbox over a reload', err); }
    }
    location.reload();
  };
  const takeCarried = async () => {
    if (!hasRealGm) return;
    try {
      const raw = await gmGetFn(CARRIED);
      if (!raw) return;
      await gmSetFn(CARRIED, '');
      const kept = JSON.parse(raw);
      if (kept.href !== location.href || Date.now() - kept.at > 10 * 60 * 1000) return;
      state.pastedItems = [...kept.units.map(u => ({ ...u, uid: nextSandboxUid++ })), ...state.pastedItems];
      for (const b of kept.blocks) if (!state.seen.has(b)) { state.seen.add(b); state.blocks.push(b); state.blockChars += b.length; }
      if (kept.typed.trim() && !q('.paste-input').value.trim()) {
        q('.paste-input').value = kept.typed;
        state.sandboxOpen = state.pasteComposerOpen = true;
      }
      updatePasteUI();
      updateMergeUI();
      syncSlideUI(state.slide);
    } catch (err) { noteFailure('taking the Sandbox back after a reload', err); }
  };

  const readGm = key => {
    if (gmGetFn) return Promise.resolve(gmGetFn(key));
    try { return Promise.resolve(localStorage.getItem(key)); } catch { return Promise.resolve(null); }
  };
  const writeGm = (key, val) => {
    if (gmSetFn) return Promise.resolve(gmSetFn(key, val));
    try {
      if (val) localStorage.setItem(key, String(val));
      else localStorage.removeItem(key);
    } catch {}
    return Promise.resolve();
  };
  const normalizeBridgeUrl = raw => {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return '';
    const withScheme = (!trimmed.includes('://') && /^[a-z0-9.-]+\.[a-z]{2,}(\/|$)/i.test(trimmed))
      ? 'https://' + trimmed
      : trimmed;
    let parsed;
    try { parsed = new URL(withScheme); } catch { return ''; }
    const isLocal = parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost';
    if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && isLocal)) return '';
    if (parsed.username || parsed.password) return '';
    return parsed.origin + (parsed.pathname === '/' ? '/' : parsed.pathname);
  };
  // The Bridge address is private. Without the extension's storage, as in the
  // bookmarklet, it stays in memory: the only other storage is the site's own.
  let bridgeHere = '';
  const readBridge = async () => hasRealGm ? gmGetFn(BRIDGE_KEY) : bridgeHere;
  const writeBridge = async url => { if (hasRealGm) await gmSetFn(BRIDGE_KEY, url); else bridgeHere = url; };
  // A pending read must not restore the address a later edit or clear replaced.
  // Serializing this window's writes also keeps a Bridge visit's registration
  // ahead of the first drawer read, even when GM.setValue is asynchronous.
  let bridgeEpoch = 0;
  let bridgeWrite = Promise.resolve();
  const rememberBridgeUrl = url => {
    bridgeEpoch++;
    bridgeWrite = bridgeWrite.catch(() => {}).then(() => writeBridge(url));
    return bridgeWrite;
  };
  const normalizeShortcutLink = item => {
    if (!item || typeof item !== 'object') return null;
    const label = clean(item.label || item.name || '');
    const url = String(item.url || item.href || '').trim();
    if (!label || !/^(shortcuts:\/\/|https:\/\/)/i.test(url)) return null;
    const note = clean(item.note || item.description || '');
    return note ? { label, note, url } : { label, url };
  };
  const parseShortcutLinks = raw => {
    let parsed = raw;
    if (typeof raw === 'string') {
      try { parsed = JSON.parse(raw); } catch { throw new Error('the list came broken'); }
    }
    const list = Array.isArray(parsed) ? parsed : parsed?.links;
    if (!Array.isArray(list)) throw new Error('the answer was not the list');
    return list.map(normalizeShortcutLink).filter(Boolean);
  };
  const detectBridgeOrigin = () => {
    const host = (location.hostname || '').toLowerCase();
    if (location.protocol !== 'https:' || !host.endsWith('.ts.net') || host.length <= 7) return '';
    const isBridgeDom = !!document.querySelector('meta[name="wt-bridge"]') ||
      !!(document.getElementById('web-tools-link') && document.getElementById('view-menu') && document.getElementById('panel-now'));
    return isBridgeDom ? (location.origin + '/') : '';
  };
  const detectedBridge = detectBridgeOrigin();
  if (detectedBridge) rememberBridgeUrl(detectedBridge).catch(() => {});

  // Detect Web Tools app origin or pages
  const isWebToolsOrigin = () => {
    try {
      const u = new URL(app);
      if (location.origin === u.origin && location.pathname.startsWith(u.pathname.replace(/\/app\/?$/, ''))) return true;
    } catch {}
    if (location.hostname === 'mehrlander.github.io' && location.pathname.startsWith('/web-tools')) return true;
    return false;
  };

  // Detect real Web Tools FAB or scripts in DOM (which cross the Isolated World barrier)
  const realFab = () => document.querySelector('[aria-label="Web-tools panel"], [data-web-tools-fab], [x-data*="fab"][data-fab-root], [x-data*="fab"].fab-root');
  const hasWebToolsScript = () => !!document.querySelector(
    'script[src*="alpineComponents/fab.js"], ' +
    // Not this file's own tag: the bookmarklet route injects it from Pages, and
    // counting it made the launcher stand down on every site (2026-10-13).
    'script[src*="mehrlander.github.io/web-tools"]:not([src*="/userscripts/"]), ' +
    'script[src*="/web-tools/app/"], ' +
    'script[src*="lib/gh-api.js"], ' +
    'link[href*="mehrlander.github.io/web-tools"]'
  );
  const noFab = () => document.documentElement.hasAttribute('data-no-fab') ||
    document.body?.hasAttribute('data-no-fab');
  // The two globals are tested for what they hold: on any page, window.gh is also
  // the element with that id, and it may not have the Bridge address.
  const normalFabHost = () => isWebToolsOrigin() || realFab() || hasWebToolsScript() ||
    typeof window.gh?.load === 'function' || window.__fabHosted === true;

  // One strip for both drawers. Only the installed launcher reads Bridge. Keep
  // Now's activity out of page storage, events and the host's light DOM.
  const allowanceStrip = host => {
    if (!hasRealGm || !gmXhrFn) return () => {};
    const box = host.attachShadow({ mode: 'closed' });
    const styles = new CSSStyleSheet();
    styles.replaceSync(`
        :host([hidden]){display:none}:host{display:block;min-width:0;flex:none;--ink:#273c59;--dim:#5c708c;--line:#dfe6ef;--pale:#e5ebf3;--paper:#fff}
        @media(prefers-color-scheme:dark){:host{--ink:#eef4fc;--dim:#b5c1d3;--line:#374860;--pale:#3b4959;--paper:#1e293b}}
        *{box-sizing:border-box}button{border:none;cursor:pointer;background:none;color:inherit;font:inherit;text-align:left;padding:0}
        section {font:11px/1.1 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;font-variant-numeric:tabular-nums; color:var(--ink); background:var(--paper)}
        .meters{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));padding:0 3px;border-top:1px solid var(--line)}
        .meter{min-width:0;display:flex;flex-direction:column;gap:5px;justify-content:center;height:31px;padding:0 9px;position:relative}
        .meter+.meter:before{content:'';width:1px;background:var(--line);height:19px;position:absolute;left:0}
        .meter[aria-expanded=true],button:hover{background:color-mix(in srgb, var(--color) 7%,transparent)}
        .row{display:flex;align-items:baseline;gap:4px;font-size:11px;white-space:nowrap}
        .issue{font-size:10px;color:#92400e}
        @media(prefers-color-scheme:dark){.issue{color:#fcd34d}}
        b{font-weight:600}strong{font-weight:700;margin-left:auto}small{font-size:9.5px;color:var(--dim)}
        .rail,.fill,.extra,.tick{display:block;border-radius:5px;height:4px}
        .rail{position:relative;background:var(--pale);width:100%}
        .fill{background:var(--color)}.extra,.tick{position:absolute;top:0}.extra{background:#e7a01b;border-radius:0 4px 4px 0}
        .tick{background:var(--ink);width:1.5px;top:-2px;height:8px;box-shadow:0 0 0 .5px var(--paper)}
        .panel{max-height:35dvh;overflow:auto;overscroll-behavior:contain;padding:10px 12px 11px;border-top:1px solid var(--line);font-size:12px;line-height:1.35}
        header,.info{display:flex;align-items:center;gap:5px}header{font-size:13px;font-weight:600}
        .close{margin-left:auto;display:grid;place-items:center;width:24px;height:22px;font-size:20px;color:var(--dim)}
        .info{flex-wrap:wrap;overflow-wrap:anywhere;margin:7px 0 5px}.info span{color:var(--dim);font-size:11px;margin-left:auto}
        .note{font-size:11px;color:var(--dim);margin-top:6px}
        @container (max-width:339px){.meter{padding:0 5px}.row{gap:2px;font-size:10px}.row small{font-size:9px}}
        .short{display:none}
        @container (max-width:316px){.long{display:none}.short{display:inline}.meter{padding:0 4px}.row{gap:3px}.row small{font-size:9px}}
        section{container-type:inline-size;--color:var(--ink)}
        @media(pointer:coarse){button{-webkit-tap-highlight-color:transparent}}
        .retry{border-top:1px solid var(--line);text-align:center;width:100%;height:31px;color:var(--dim)}
    `);
    box.adoptedStyleSheets = [styles];
    box.innerHTML = `<section>
      <div id="limits" class="panel" role="region" aria-label="Allowance details" hidden></div>
      <div class="meters" role="group" aria-label="Subscription allowances used"></div>
    </section>`;
    const panel = box.querySelector('.panel'), meters = box.querySelector('.meters');
    const names = { claude: 'Claude', codex: 'Codex', gemini: 'Gemini' };
    const colors = { claude: '#e57944', codex: '#079b78', gemini: '#4184ed' };
    const clock = t => new Date(t).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' });
    const period = m => m === 10080 ? 'Week' : !m ? 'Quota'
      : m % 1440 === 0 ? m / 1440 + 'd' : m % 60 === 0 ? m / 60 + 'h' : m + 'm';
    const add = (parent, tag, cls, text) => {
      const el = document.createElement(tag);
      el.className = cls;
      if (text != null) el.textContent = text;
      parent.append(el);
      return el;
    };
    const draw = (parent, row) => {
      const rail = add(parent, 'span', 'rail');
      rail.setAttribute('aria-hidden', 'true');
      if (!row || row.expired) {
        rail.style.background = 'repeating-linear-gradient(110deg,var(--pale),var(--pale) 3px,transparent 3px,transparent 5px)';
        return;
      }
      const fill = add(rail, 'span', 'fill');
      fill.style.width = row.used + '%';
      if (row.old) fill.style.background = '#a2aec0';
      else if (row.used >= 90) fill.style.background = '#dc4658';
      if (row.tick == null) return;
      if (row.used > row.tick && row.used < 90) {
        const extra = add(rail, 'span', 'extra');
        extra.style.left = row.tick + '%';
        extra.style.width = (row.used - row.tick) + '%';
      }
      add(rail, 'span', 'tick').style.left = 'calc(' + row.tick + '% - .75px)';
    };
    // Prefer a current weekly allowance, then the shortest active window.
    // Within that period prefer an account total, otherwise the fullest model.
    const reading = (key, p, now, maxAgeMs = 600000) => {
      const at = Date.parse(p?.observedAt);
      const old = p?.status !== 'available' || !Number.isFinite(at) || now - at > maxAgeMs || at > now + 60000;
      const rows = [];
      for (const w of Array.isArray(p?.windows) ? p.windows.slice(0, 20) : []) {
        const used = w?.usedPercent, reset = Date.parse(w?.resetsAt);
        if (!Number.isFinite(used) || used < 0 || used > 100 || !Number.isFinite(reset)) continue;
        const m = Number.isFinite(w.durationMinutes) && w.durationMinutes > 0 ? w.durationMinutes : null;
        const expired = reset <= now, start = reset - m * 60000;
        const tick = old || expired || !m || at < start ? null : (now - start) * 100 / (reset - start);
        const label = typeof w.label === 'string' ? w.label.slice(0, 100) : '';
        const account = !label || [key, 'all models'].includes(label.toLowerCase());
        rows.push({ m, used, reset, expired, account, tick, old, label, period: period(m) });
      }
      rows.sort((a, b) => a.expired - b.expired || (b.m === 10080) - (a.m === 10080)
        || (a.m || Infinity) - (b.m || Infinity) || b.account - a.account || b.used - a.used);
      // The collector can keep a previous window alongside a sign-in notice.
      const notice = typeof p?.notice === 'string' ? p.notice.trim() : '';
      const signIn = p?.status === 'signin_required' || /^sign in\b/i.test(notice);
      const issue = signIn ? 'Sign in' : !rows.length ? 'No data' : old ? 'Stale' : rows[0].expired ? 'Waiting' : '';
      const detail = !issue ? '' : notice || (signIn ? 'Sign in to refresh usage.'
        : issue === 'Waiting' ? 'The limit reset. Waiting for a new reading.' : 'Could not get a recent usage reading.');
      const last = issue && rows.length && Number.isFinite(at) && at <= now
        ? 'Last reading · ' + new Date(at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
      return { rows: issue ? [] : rows.filter(row => !row.expired), issue, detail, last };
    };

    let selected = '', readings = {};
    const buttons = {};
    const show = key => {
      selected = key;
      panel.replaceChildren();
      panel.hidden = !key;
      for (const id of Object.keys(buttons)) buttons[id].setAttribute('aria-expanded', String(id === key));
      if (!key) return;
      panel.style.setProperty('--color', colors[key]);
      const head = add(panel, 'header', '', names[key] + ' allowance');
      const close = add(head, 'button', 'close', '×');
      close.setAttribute('aria-label', 'Close details');
      close.onclick = () => { show(''); buttons[key].focus(); };
      const { rows, detail, last } = readings[key];
      if (detail) add(panel, 'div', 'info', detail);
      if (last) add(panel, 'div', 'note', last);
      for (const row of rows) {
        const line = add(panel, 'div', 'info');
        add(line, 'b', '', row.period + (row.account ? '' : ' · ' + row.label));
        add(line, 'div', '', +row.used.toFixed(1) + '% used');
        add(line, 'span', '', 'Resets ' + clock(row.reset));
        draw(panel, row);
        if (row.tick != null) add(panel, 'div', 'note', Math.round(row.tick) + '% of the period has elapsed.');
      }
    };
    box.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || !selected) return;
      event.stopPropagation();
      buttons[selected].focus();
      show('');
    });
    for (const key of Object.keys(names)) {
      const button = buttons[key] = add(meters, 'button', 'meter');
      button.setAttribute('aria-controls', 'limits');
      button.style.setProperty('--color', colors[key]);
      button.onclick = () => { show(selected === key ? '' : key); panel.scrollTop = 0; };
    }
    const render = (usage, maxAgeMs = 600000) => {
      const now = Date.now();
      for (const [key, title] of Object.entries(names)) {
        const { rows, issue } = readings[key] = reading(key, usage.find(p => p?.provider === key), now, maxAgeMs);
        const button = buttons[key];
        button.replaceChildren();
        const line = add(button, 'span', 'row');
        add(line, 'b', '', title);
        if (issue) {
          add(line, 'strong', 'issue', issue);
          button.setAttribute('aria-label', title + ', ' + issue + '. Show details');
          continue;
        }
        const first = rows[0], value = Math.round(first.used) + '%';
        add(line, 'small', 'long', first.period);
        add(line, 'small', 'short', first.period === 'Week' ? '7d' : first.period);
        add(line, 'strong', '', value);
        button.setAttribute('aria-label', title + ', ' + first.period + ', ' + value + ' used');
        draw(button, first);
      }
      const focused = panel.contains(box.activeElement), scroll = panel.scrollTop;
      show(selected);
      panel.scrollTop = scroll;
      if (focused) panel.querySelector('button')?.focus({ preventScroll: true });
    };

    let address = '', cachedGhToken = '', activeStrip = false, generation = 0, timer, request;
    const retry = add(box.querySelector('section'), 'button', 'retry', 'Usage unavailable · Retry');
    const visible = on => {
      host.hidden = !on;
      host.toggleAttribute('data-ready', on);
    };
    const clear = () => {
      generation++;
      clearTimeout(timer);
      request?.abort?.();
      request = null;
      visible(false);
      show('');
      readings = {};
      for (const button of Object.values(buttons)) {
        button.replaceChildren();
        button.removeAttribute('aria-label');
      }
    };
    const finishUsage = (id, usage, maxAgeMs) => {
      if (generation !== id) return;
      generation++;
      request = null;
      retry.disabled = false;
      retry.hidden = Array.isArray(usage);
      meters.style.display = retry.hidden ? '' : 'none';
      if (retry.hidden) render(usage, maxAgeMs);
      else show('');
      visible(true);
      timer = setTimeout(load, 60000);
    };
    const loadFromGitHub = async id => {
      let token = '';
      try { token = String(await gmGetFn(GH_TOKEN_KEY) || '').trim(); } catch {}
      if (generation !== id) return;
      if (!isGhToken(token)) {
        if (address) finishUsage(id, null, 600000);
        else clear();
        return;
      }
      try {
        const job = gmXhrFn({
          method: 'GET',
          url: `https://api.github.com/repos/${PROPS_REPO}/contents/state/account-usage.json?ref=background`,
          headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github.raw+json' },
          timeout: 10000,
          anonymous: true,
          onload: resp => {
            if (generation !== id) return;
            let list = null;
            try {
              if (resp?.status === 200) {
                const parsed = JSON.parse(resp.responseText);
                const raw = Array.isArray(parsed?.providers) ? parsed.providers
                  : (Array.isArray(parsed?.usage) ? parsed.usage : null);
                if (raw) {
                  list = raw.map(p => ({ ...p, observedAt: p?.observedAt || (p?.status === 'available' ? parsed?.observedAt : null) }));
                }
              }
            } catch {}
            finishUsage(id, list, 35 * 60000);
          },
          onerror: () => finishUsage(id, null, 35 * 60000),
          ontimeout: () => finishUsage(id, null, 35 * 60000),
          onabort: () => finishUsage(id, null, 35 * 60000),
        });
        job?.catch?.(() => finishUsage(id, null, 35 * 60000));
        if (generation === id) request = job;
      } catch { finishUsage(id, null, 35 * 60000); }
    };
    const load = () => {
      if (!activeStrip || !host.isConnected || document.hidden) return;
      const id = ++generation;
      clearTimeout(timer);
      retry.disabled = true;
      if (!address) { loadFromGitHub(id); return; }
      const finish = response => {
        if (generation !== id) return;
        let usage;
        try {
          if (response?.status === 200) usage = JSON.parse(response.responseText).usage;
        } catch { /* A login page or an incomplete snapshot has no readings. */ }
        if (Array.isArray(usage)) {
          finishUsage(id, usage, 600000);
        } else if (isGhToken(cachedGhToken)) {
          // Fall back to the published web-tools-private snapshot when Bridge is unreachable.
          loadFromGitHub(id);
        } else {
          finishUsage(id, null, 600000);
        }
      };
      try {
        const job = gmXhrFn({
          method: 'GET', url: address + 'api/v1/now', timeout: 10000, anonymous: true,
          onload: finish, onerror: () => finish(), ontimeout: () => finish(), onabort: () => finish(),
        });
        job?.catch?.(() => finish());
        if (generation === id) request = job;
      } catch { finish(); }
    };
    retry.onclick = load;
    const sync = (url, forceActive) => {
      // Never fetch an app-provided address, a bookmarklet preference or an
      // arbitrary link entered for the Bridge shortcut.
      const next = /^https:\/\/[a-z0-9.-]+\.ts\.net\/$/i.test(url) ? url : '';
      const nextActive = typeof forceActive === 'boolean' ? forceActive : !!next;
      if (next === address && nextActive === activeStrip) return;
      clear();
      address = next;
      activeStrip = nextActive;
      if (activeStrip) {
        try {
          Promise.resolve(gmGetFn?.(GH_TOKEN_KEY)).then(v => { cachedGhToken = String(v || '').trim(); }).catch(() => {});
        } catch {}
        load();
      }
    };
    const resume = () => { if (document.hidden) clear(); else load(); };
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('pagehide', clear);
    window.addEventListener('pageshow', e => { if (e.persisted) resume(); });
    visible(false);
    return sync;
  };

  // Registration comes from real GM storage. A bookmarklet's origin-local
  // fallback, and the app's cached or private-board address, cannot supply it.
  // Bind before yielding the UI so the normal FAB can request the address later.
  const bindBridgeRegistration = () => {
    if (!hasRealGm || noFab() || !normalFabHost()) return;
    if (window.__wtBridgeRegistrationBound) return;
    window.__wtBridgeRegistrationBound = true;
    const root = document.documentElement;
    let appHost, appStrip, registered = '';
    // The app builds its drawer on first open, sometimes after registration.
    let syncedToken = null;
    const syncHubToken = () => {
      if (location.origin !== 'https://mehrlander.github.io' || !location.pathname.startsWith('/web-tools/')) return;
      try {
        const tok = String(localStorage.getItem('ghToken') || '').trim();
        if (isGhToken(tok) && tok !== syncedToken) {
          syncedToken = tok;
          Promise.resolve(gmSetFn(GH_TOKEN_KEY, tok)).catch(() => {});
        } else if (!tok && syncedToken) {
          syncedToken = '';
          Promise.resolve(gmSetFn(GH_TOKEN_KEY, '')).catch(() => {});
        }
      } catch {}
    };
    const syncApp = () => {
      if (location.origin !== 'https://mehrlander.github.io' || !location.pathname.startsWith('/web-tools/')) return;
      syncHubToken();
      const slot = document.querySelector('[data-fab-allowances]');
      if (slot?.hasAttribute('data-native')) {
        appStrip?.('', false);
        appHost = slot;
        appStrip = null;
        return;
      }
      if (slot !== appHost) {
        appStrip?.('', false);
        appHost = slot;
        appStrip = slot && allowanceStrip(slot);
      }
      appStrip?.(slot?.hasAttribute('data-active') ? registered : '', !!(slot?.hasAttribute('data-active') && registered));
    };
    window.addEventListener('wt:allowance-drawer', syncApp);
    window.addEventListener('storage', e => { if (e.key === 'ghToken') syncHubToken(); });
    syncHubToken();
    const publish = url => {
      if (noFab()) url = '';
      registered = url;
      syncApp();
      if (url) root.setAttribute('data-wt-bridge-registered-url', url);
      else root.removeAttribute('data-wt-bridge-registered-url');
      window.dispatchEvent(new Event('wt:bridge-registration'));

      // Older app rails can still report a matching registration. Reading an
      // app address never creates or changes the GM registration.
      const candidate = normalizeBridgeUrl(root.getAttribute('data-wt-bridge-url'));
      if (url && candidate === url) root.setAttribute('data-wt-bridge-synced', url);
      else root.removeAttribute('data-wt-bridge-synced');
      window.dispatchEvent(new Event('wt:bridge-synced'));
    };
    const refresh = async () => {
      const epoch = ++bridgeEpoch;
      try {
        await bridgeWrite;
        const url = normalizeBridgeUrl(await gmGetFn(BRIDGE_KEY));
        if (epoch === bridgeEpoch) publish(url);
      } catch {
        if (epoch === bridgeEpoch) publish('');
      }
    };
    window.addEventListener('wt:bridge-registration-request', refresh);
    window.addEventListener('wt:bridge-url', refresh);
    window.addEventListener('pageshow', refresh);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') refresh();
    });
    if (typeof MutationObserver === 'function') {
      new MutationObserver(refresh).observe(root, { attributes: true, attributeFilter: ['data-wt-bridge-url'] });
    }
    refresh();
  };
  bindBridgeRegistration();

  // A page that carries the loader will mount its own fab, and one that has
  // refused a fab has refused this too: data-no-fab is an answer to the
  // question this file is asking, not a web-tools-only setting.
  if (normalFabHost() || noFab()) {
    window.__wtLauncherMounting = false;
    return;
  }

  // Builds before 2026-12-27 kept it in the storage of the site they ran on.
  if (!detectedBridge) { try { localStorage.removeItem(BRIDGE_KEY); } catch {} }

  // Up to this many characters the whole shortcuts:// URL is sent; over it, the
  // menu's row goes to the Stage or copies. See the three ways out, above.
  const SEND_MAX = 8000;

  // ---- What the page can answer for -------------------------------------
  //
  // Read once, when the drawer first opens, rather than at mount: the launcher
  // is on every page and the drawer on few of them, which is the same reason
  // the fab builds its own body on first open.

  const clean = s => String(s || '').replace(/\s+/g, ' ').trim();
  // The same, with the line breaks kept.
  const tidy = s => String(s || '')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  // Code, and the indent of a list in a list, keep their spaces through tidy():
  // they travel as marks it does not touch, and showMarks puts them back.
  const markCode = s => s.replace(/ /g, '\u0003').replace(/\t/g, '\u0004').replace(/^$/gm, '\u0005');
  const showMarks = s => s.replace(/\u0003/g, ' ').replace(/\u0004/g, '\t').replace(/\u0005/g, '');
  const codeOf = pre => markCode((pre.innerText || pre.textContent || '').replace(/^(?:[^\S\n]*\n)+|\s+$/g, ''));
  const quoteMd = s => String(s).split('\n').map(l => l ? '> ' + l : '>').join('\n');

  // "3h ago" is readable without a second number to compare it to, which a hash
  // is not. It is the always-available half of the freshness answer; the
  // manifest below is the definitive half, where the page allows the fetch.
  const age = iso => {
    const mins = Math.floor((Date.now() - Date.parse(iso)) / 60000);
    if (!isFinite(mins)) return '';
    if (mins < 1) return 'just now';
    if (mins < 60) return mins + 'm ago';
    if (mins < 48 * 60) return Math.floor(mins / 60) + 'h ago';
    return Math.floor(mins / 1440) + 'd ago';
  };

  // Shadow DOM Discovery: finds every open shadow root in the page, those inside
  // others too, and passes over the launcher's own host.
  const findShadowRoots = () => {
    const list = [];
    const seen = new Set();
    const walk = node => {
      if (!node || seen.has(node) || node.id === ID || node.closest?.('#' + ID)) return;
      seen.add(node);
      if (node.shadowRoot) {
        list.push({
          tag: node.tagName ? node.tagName.toLowerCase() : 'element',
          mode: node.shadowRoot.mode || 'open',
          host: node,
          root: node.shadowRoot,
        });
        for (const child of node.shadowRoot.querySelectorAll?.('*') || []) {
          walk(child);
        }
      }
      for (const child of node.children || []) {
        walk(child);
      }
    };
    for (const el of document.querySelectorAll('*')) {
      walk(el);
    }
    return list;
  };

  // Frame Discovery: inspects all browsing contexts (iframes and frames) on the
  // page, including those inside open shadow roots. Distinguishes accessible
  // same-origin frames from sealed cross-origin frames blocked by the browser SOP.
  const findFrames = () => {
    const list = [];
    const elements = [];
    for (const f of document.querySelectorAll('iframe, frame')) {
      if (f.id === ID || f.closest?.('#' + ID)) continue;
      elements.push(f);
    }
    for (const s of findShadowRoots()) {
      for (const f of s.root.querySelectorAll('iframe, frame')) {
        if (f.id === ID || f.closest?.('#' + ID)) continue;
        elements.push(f);
      }
    }

    elements.forEach((f, idx) => {
      let accessible = false;
      let doc = null;
      let title = '';
      let href = '';
      let textLen = 0;
      let linksCount = 0;
      let error = '';

      try {
        doc = f.contentDocument || f.contentWindow?.document;
        if (doc) {
          title = doc.title || '';
          href = doc.location?.href || f.src || '';
          accessible = true;
          textLen = (doc.body?.innerText || '').trim().length;
          linksCount = doc.querySelectorAll?.('a[href]')?.length || 0;
        }
      } catch (err) {
        accessible = false;
        error = 'Cross-origin (Same-Origin Policy)';
      }

      if (!href) {
        try { href = f.getAttribute('src') || f.src || '(no src)'; } catch { href = '(inaccessible)'; }
      }

      let label = f.getAttribute('title') || f.getAttribute('name') || f.getAttribute('id') || '';
      if (!label && href && href !== '(no src)') {
        try {
          const u = new URL(href, location.href);
          label = u.pathname.split('/').filter(Boolean).pop() || u.hostname;
        } catch {
          label = href.slice(0, 30);
        }
      }
      if (!label) label = `Frame #${idx + 1}`;

      list.push({
        index: idx,
        el: f,
        accessible,
        doc: accessible ? doc : null,
        title: title || label,
        label,
        href,
        textLen,
        linksCount,
        error,
        name: f.name || f.id || '',
      });
    });

    return list;
  };

  const getActiveDoc = () => {
    if (state.activeFrameIndex >= 0 && state.frames && state.frames[state.activeFrameIndex]?.accessible) {
      const f = state.frames[state.activeFrameIndex];
      if (f.doc) return f.doc;
    }
    return document;
  };

  const getActiveDocTitle = () => {
    if (state.activeFrameIndex >= 0 && state.frames && state.frames[state.activeFrameIndex]?.accessible) {
      return state.frames[state.activeFrameIndex].title || 'Frame';
    }
    return page.title;
  };

  const getActiveDocHref = () => {
    if (state.activeFrameIndex >= 0 && state.frames && state.frames[state.activeFrameIndex]?.accessible) {
      return state.frames[state.activeFrameIndex].href || page.href;
    }
    return page.href;
  };

  // Links, deduped by address. A page repeats its own navigation in a header
  // and a footer, and a list of forty links where fifteen are the same six
  // destinations is a list nobody reads. Anchors with no visible text are kept
  // and labelled by their address, since an image link is still a link; ones
  // that go nowhere a reader could follow are dropped.
  //
  // It MERGES rather than replaces, and that is not an optimisation. A read
  // returns what is in the DOM now, so on a recycling feed a second read would
  // drop everything the first one found, ticks included; the first pass over
  // this returned five links after forty-five had gone by.
  const readLinks = () => {
    const targetDoc = getActiveDoc();
    const processLink = a => {
      const href = a.href;
      if (!/^https?:/.test(href) || href === location.href) return;
      if (state.seenLinks.has(href)) return;
      const text = clean(a.innerText) || clean(a.getAttribute('aria-label')) ||
                   clean(a.querySelector('img')?.alt) || href.replace(/^https?:\/\//, '');
      state.seenLinks.set(href, text.slice(0, 120));
    };
    for (const a of targetDoc.querySelectorAll('a[href]')) processLink(a);
    if (targetDoc === document) {
      for (const s of findShadowRoots()) {
        for (const a of s.root.querySelectorAll('a[href]')) processLink(a);
      }
    }
    const before = state.links.length;
    state.links = [...state.seenLinks].map(([href, text]) => ({ href, text }));
    return state.links.length - before;
  };

  // Shadow-aware text reader: walks light DOM and open shadowRoots while
  // preserving block boundaries as newlines and skipping chrome/script nodes.
  const BLOCK_TAGS = new Set([
    'ADDRESS', 'ARTICLE', 'ASIDE', 'BLOCKQUOTE', 'DD', 'DETAILS', 'DIALOG',
    'DIV', 'DL', 'DT', 'FIELDSET', 'FIGCAPTION', 'FIGURE', 'FOOTER', 'FORM',
    'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'HEADER', 'HGROUP', 'HR', 'LI',
    'MAIN', 'NAV', 'OL', 'P', 'PRE', 'SECTION', 'TABLE', 'TR', 'UL',
  ]);
  const SKIP_TEXT_TAGS = /^(SCRIPT|STYLE|NAV|HEADER|FOOTER|ASIDE|SVG|NOSCRIPT|IFRAME|BUTTON|INPUT|TEXTAREA|SELECT|OPTION)$/;

  // What is left out of a reading of `top`. A <header> in the article or in the
  // container chosen for it holds the headline; one over the whole page does not.
  // Words the page does not show are left out too, but not when Full is on.
  const inArticle = el => !!el.closest('article, main, [role="article"], [role="main"]');
  const leftOut = (el, top) => {
    if (el.id === ID || el.closest?.('#' + ID)) return true;
    const tag = (el.tagName || '').toUpperCase();
    if (tag === 'HEADER') {
      if (/^(BODY|HTML)$/i.test(top?.tagName) && !inArticle(el)) return true;
    } else if (SKIP_TEXT_TAGS.test(tag)) return true;
    if (el === top || state.mdScope === 'full') return false;
    const looks = el.ownerDocument.defaultView?.getComputedStyle(el);
    if (looks?.visibility === 'hidden') return !hiddenAt(el.parentElement); // a closed menu, not a page still hidden whole
    return looks?.display === 'none';
  };
  const hiddenAt = el => el?.ownerDocument.defaultView?.getComputedStyle(el).visibility === 'hidden';

  const extractTextFromTree = rootNode => {
    const walkText = node => {
      if (!node) return '';
      if (node.nodeType === Node.TEXT_NODE) {
        return node.textContent.replace(/[^\S\n]+/g, ' ');
      }
      if (node.nodeType !== Node.ELEMENT_NODE && node.nodeType !== Node.DOCUMENT_FRAGMENT_NODE) return '';
      const tag = (node.tagName || '').toUpperCase();
      if (tag) {
        if (leftOut(node, rootNode)) return '';
        if (tag === 'BR') return '\n';
        if (tag === 'PRE') return `\n\n${codeOf(node)}\n\n`;
      }
      const childNodes = [];
      if (node.shadowRoot) childNodes.push(...Array.from(node.shadowRoot.childNodes));
      childNodes.push(...Array.from(node.childNodes || []));
      const inner = childNodes.map(walkText).join('');
      if (BLOCK_TAGS.has(tag)) {
        const trimmed = inner.trim();
        return trimmed ? `\n\n${trimmed}\n\n` : '';
      }
      return /^T[DH]$/.test(tag) ? inner + ' ' : inner;
    };
    return showMarks(tidy(walkText(rootNode)));
  };

  const isHiddenEl = el => {
    if (!el || el.nodeType !== Node.ELEMENT_NODE) return false;
    if (el.hidden || el.getAttribute?.('aria-hidden') === 'true') return true;
    return false;
  };

  const scoreContainer = (el, textLen) => {
    const links = el.querySelectorAll ? Array.from(el.querySelectorAll('a')) : [];
    const linkTextLen = links.reduce((sum, a) => sum + clean(a.innerText || a.textContent || '').length, 0);
    const linkDensity = linkTextLen / Math.max(textLen, 1);
    return (textLen * (1 - 0.65 * Math.min(linkDensity, 1))) / (1 + links.length * 0.08);
  };

  // Picks the highest-signal readable container on the active document.
  // Evaluates ALL <article>, <main>, [role="main"], [role="article"] candidates
  // (including inside open shadow roots) rather than locking onto a single card on
  // multi-article feeds or shrinking docs with many inline links; then falls back
  // to density scoring across light DOM and open shadow roots, then same-origin
  // iframes, then body. When scope === 'full', returns body directly.
  const pickContentRoot = (targetDoc, scope = state.mdScope) => {
    if (scope === 'full') {
      return targetDoc.body || targetDoc.documentElement;
    }

    const candidates = [];
    const collectCandidates = rootEl => {
      if (!rootEl || !rootEl.querySelectorAll) return;
      for (const el of rootEl.querySelectorAll('article, main, [role="main"], [role="article"]')) {
        if (el.id === ID || el.closest?.('#' + ID) || isHiddenEl(el)) continue;
        candidates.push(el);
      }
    };
    collectCandidates(targetDoc);
    if (targetDoc === document) {
      for (const s of findShadowRoots()) collectCandidates(s.root);
    }

    const scoredNamed = [];
    for (const el of candidates) {
      const t = extractTextFromTree(el);
      if (t.length < 120) continue;
      const tag = (el.tagName || '').toUpperCase();
      const role = (el.getAttribute?.('role') || '').toLowerCase();
      scoredNamed.push({
        el,
        len: t.length,
        score: scoreContainer(el, t.length),
        isArticle: tag === 'ARTICLE' || role === 'article',
        isMain: tag === 'MAIN' || role === 'main',
      });
    }

    const articleCards = scoredNamed.filter(c =>
      c.isArticle && !scoredNamed.some(other => other !== c && other.isArticle && other.el.contains?.(c.el))
    );
    if (articleCards.length >= 2) {
      const totalArticleLen = articleCards.reduce((sum, c) => sum + c.len, 0);
      const bestArticleLen = Math.max(...articleCards.map(c => c.len));
      if (totalArticleLen > bestArticleLen * 2) {
        const mains = scoredNamed
          .filter(c => c.isMain && c.len >= totalArticleLen * 0.6)
          .sort((a, b) => b.score - a.score);
        if (mains.length) return mains[0].el;
        if (targetDoc.body) return targetDoc.body;
      }
    }

    let bestNamed = null;
    let bestNamedScore = 0;
    for (const c of scoredNamed) {
      if (c.len < 200) continue;
      if (c.score > bestNamedScore) {
        bestNamedScore = c.score;
        bestNamed = c.el;
      }
    }
    if (bestNamed) return bestNamed;

    const pool = [];
    if (targetDoc.body) {
      for (const el of targetDoc.querySelectorAll('body *')) {
        if (el.id === ID || el.closest?.('#' + ID) || isHiddenEl(el)) continue;
        pool.push(el);
      }
    }
    if (targetDoc === document) {
      for (const s of findShadowRoots()) {
        for (const el of s.root.querySelectorAll('*')) {
          if (el.id === ID || el.closest?.('#' + ID) || isHiddenEl(el)) continue;
          pool.push(el);
        }
      }
    }

    for (const minChars of [400, 80]) {
      let best = null;
      let bestScore = 0;
      for (const el of pool) {
        if (SKIP_TEXT_TAGS.test((el.tagName || '').toUpperCase())) continue;
        const t = clean(el.innerText || '') || extractTextFromTree(el);
        if (t.length < minChars) continue;
        const s = scoreContainer(el, t.length);
        if (s > bestScore) {
          bestScore = s;
          best = el;
        }
      }
      if (best) return best;
    }

    // Backup: Same-origin iframe harvester if main text is minimal (when reading top document)
    if (targetDoc === document) {
      for (const frame of (state.frames || []).filter(f => f.accessible && f.doc)) {
        const doc = frame.doc;
        if (doc && doc.body) {
          const ft = extractTextFromTree(doc.body);
          if (ft.length > 200) {
            return doc.querySelector('article, main, [role="main"]') || doc.body;
          }
        }
      }
    }

    return targetDoc.body || targetDoc.documentElement;
  };

  // Choosing weighs every candidate's text, so the Text and the Markdown of one
  // reading share the choice. It lasts until the running code ends, no longer: a
  // page that has changed since is chosen from again.
  let chosen = null;
  const contentRoot = (doc, scope) => {
    if (chosen?.doc !== doc || chosen.scope !== scope) {
      chosen = { doc, scope, el: pickContentRoot(doc, scope) };
      queueMicrotask(() => { chosen = null; });
    }
    return chosen.el;
  };

  // The page's own text. The container is asked for by name first, because a
  // page that marks up an <article> has already answered the question better
  // than any heuristic could; the fallback picks the densest block rather than
  // the biggest, so a nav column of eighty short links does not beat the prose.
  const readText = (scope = state.mdScope) => {
    const targetDoc = getActiveDoc();
    const best = contentRoot(targetDoc, scope);
    let txt = extractTextFromTree(best);
    if (txt.length < 80 && targetDoc.body && best !== targetDoc.body) {
      const bodyTxt = extractTextFromTree(targetDoc.body);
      if (bodyTxt.length > txt.length) txt = bodyTxt;
    }
    return txt;
  };

  // Paragraph-level collection, which is what a VIRTUAL SCROLL needs and the
  // extractor above cannot give. readText picks one container and reads it
  // whole; a feed that recycles its rows has already thrown away what you
  // scrolled past, so reading at the end returns the last screen and nothing
  // else. Collecting reads the blocks currently present and keeps the ones it
  // has not seen, so scrolling accumulates rather than replaces.
  const BLOCKS = 'p, li, h1, h2, h3, h4, h5, h6, blockquote, dd, figcaption, td, pre, div';
  const BLOCK_CHILD_SEL = 'p, li, h1, h2, h3, h4, h5, h6, blockquote, dd, figcaption, td, pre, div, section, article, ul, ol, table';
  const COLLECT_MAX = 200000;
  // 25 characters is a paragraph rather than a label.
  const COLLECT_MIN = 25;
  const wordsOf = el => clean(el.innerText || '') || clean(extractTextFromTree(el));
  const standsAlone = el => el.matches(BLOCKS) && !(/^div$/i.test(el.tagName) && el.querySelector(BLOCK_CHILD_SEL)) &&
    wordsOf(el).length >= COLLECT_MIN;
  // The words of a block that no block inside it is collected with: an item's
  // own, over the list inside it, and the parts too short to stand alone.
  const ownWords = el => Array.from(el.childNodes).map(c => {
    if (c.nodeType === Node.TEXT_NODE) return c.textContent;
    if (c.nodeType !== Node.ELEMENT_NODE || leftOut(c, el) || standsAlone(c)) return ' ';
    return c.matches(BLOCKS) ? ` ${ownWords(c)} ` : ownWords(c);
  }).join('');
  const collectBlocks = () => {
    let added = 0;
    const targetDoc = getActiveDoc();
    const process = el => {
      if (el.closest?.('nav, footer, aside') || el.closest?.('#' + ID)) return;
      const header = el.closest?.('header');
      if (header && !inArticle(header)) return;
      if (el.tagName && el.tagName.toUpperCase() === 'DIV') {
        if (el.querySelector?.(BLOCK_CHILD_SEL)) return;
      }
      const whole = wordsOf(el);
      if (whole.length < COLLECT_MIN) return;
      const t = el.querySelector?.(BLOCKS) ? clean(ownWords(el)) : whole;
      if (!t || state.seen.has(t)) return;
      // The cap keeps an infinite feed from becoming an infinite capture.
      if (state.blockChars > COLLECT_MAX) { state.collectFull = true; return; }
      state.seen.add(t);
      // A paragraph that grows, as an answer does while it is written, keeps its
      // place. One with other words is a row the feed has used again.
      const at = state.places.get(el), before = state.blocks[at];
      if (before && t.startsWith(before)) {
        state.blocks[at] = t;
        state.blockChars += t.length - before.length;
      } else {
        state.places.set(el, state.blocks.push(t) - 1);
        state.blockChars += t.length;
      }
      added++;
    };
    for (const el of targetDoc.querySelectorAll(BLOCKS)) process(el);
    if (targetDoc === document) {
      for (const s of findShadowRoots()) {
        for (const el of s.root.querySelectorAll(BLOCKS)) process(el);
      }
    }
    return added;
  };

  // Which page this is. A site can change its address, title and words without a
  // load, so `page` is set again by each reading (readPage), with the words.
  const identity = () => ({
    title: document.title || location.hostname,
    href: location.href,
    description: clean(document.querySelector('meta[name="description"]')?.content ||
                       document.querySelector('meta[property="og:description"]')?.content),
  });
  const page = identity();

  const ALL_SLIDES = [
    { id: 'props', label: 'Props', ext: 'md', icon: 'note' },
    { id: 'md', label: 'Markdown', ext: 'md', icon: 'note' },
    { id: 'sel', label: 'Selection', ext: 'txt', icon: 'cursor' },
    { id: 'sandbox', label: 'Sandbox', ext: 'json', icon: 'clipboardText' },
    { id: 'shortcuts', label: 'Shortcuts', ext: 'json', icon: 'play' },
    { id: 'links', label: 'Links', ext: 'md', icon: 'link' },
    { id: 'html', label: 'HTML', ext: 'html', icon: 'code' },
    { id: 'json', label: 'JSON', ext: 'json', icon: 'tree' },
    { id: 'snap', label: 'Image', ext: 'png', icon: 'camera' },
    { id: 'meta', label: 'Details', ext: 'json', icon: 'info' },
  ];

  const getSlides = () => {
    const hasProps = !!state.ghDoc;
    const hasSel = !!(state.sel && state.sel.trim());
    const hasSandbox = !!(state.sandboxOpen || state.pastedItems.length > 0);
    return ALL_SLIDES.filter(s => {
      if (s.id === 'props' && !hasProps) return false;
      if (s.id === 'sel' && !hasSel) return false;
      if (s.id === 'sandbox' && !hasSandbox) return false;
      return true;
    });
  };

  const getPref = (key, def = true) => {
    try {
      const v = localStorage.getItem('wt_' + key);
      if (v !== null) return v === 'true';
    } catch {}
    return def;
  };
  const getPrefVal = (key, fallback = '') => {
    try {
      const v = localStorage.getItem('wt_' + key);
      if (v !== null) return v;
    } catch {}
    return fallback;
  };
  // One set for every site, in the extension's storage. The site's own is read
  // first, being at hand, and is written only where there is no other.
  const changed = new Set();
  const setPref = (key, val) => {
    changed.add(key);
    if (gmSetFn) { Promise.resolve(gmSetFn('wt_' + key, val)).catch(err => noteFailure('keeping a setting', err)); return; }
    try { localStorage.setItem('wt_' + key, String(val)); } catch {}
  };
  const SETTINGS = {
    autocheck_updates: v => { state.autoCheck = v === 'true'; },
    tts_rate: v => { state.ttsOpts.rate = parseFloat(v) || 1; },
    tts_voice: v => { state.ttsOpts.voice = v; },
    tts_code: v => { state.ttsOpts.codeMode = v || 'skip'; },
    tts_tables: v => { state.ttsOpts.tables = v === 'true'; },
    tts_quotes: v => { state.ttsOpts.quotes = v === 'true'; },
    tts_paths: v => { state.ttsOpts.shortenPaths = v === 'true'; },
  };
  let settings = null;
  const readSettings = () => settings ??= (async () => {
    if (!gmGetFn) return;
    await Promise.all(Object.entries(SETTINGS).map(async ([key, take]) => {
      const v = await Promise.resolve(gmGetFn('wt_' + key)).catch(() => null);
      if (v !== null && v !== undefined && !changed.has(key)) take(String(v));
    }));
    updateAutoCheckUI();
    updateTtsUI();
  })();

  let nextSandboxUid = 1;
  const state = {
    slide: 0, links: [], text: '', picked: new Set(),
    sel: '', selHtml: '', appendMode: false, seen: new Set(),
    blocks: [], blockChars: 0, collectFull: false, places: new WeakMap(), seenLinks: new Map(),
    localMd: null, jinaMd: null, jinaError: '', jinaBusy: false, mdEngine: 'local', mdView: 'preview', mdScope: 'auto',
    formattedHtml: null, htmlLines: 0,
    shadowRoots: [], frames: [], activeFrameIndex: -1,
    fullscreen: false, headMenuOpen: false, autoCheck: getPref('autocheck_updates'),
    bridgeUrl: detectedBridge || '',
    ghDoc: null, propsStatus: 'idle', propsError: '', propsItems: [], propsUrl: '', propsAutoSelected: false, propsPreviewAll: false, propsPreviewIds: new Set(),
    shortcutLinks: [], shortcutLinksLoaded: false, shortcutLinksBusy: false,
    shortcutLinksStatus: '', shortcutLinksError: '',
    pastedItems: [], sandboxOpen: false, sandboxView: 'cards', pasteComposerOpen: false,
    snapEngine: 'canvas', snapDataUrl: '', snapBlob: null, snapMeta: '', snapZoom: false, snapBusy: false,
    lastPageCopy: '', lastPageCopyAt: 0,
    ttsOpen: false, ttsSettingsOpen: false, ttsState: 'idle',
    ttsIdx: -1, ttsTotal: 0, ttsError: '',
    ttsOpts: {
      rate: parseFloat(getPrefVal('tts_rate', '1')) || 1,
      voice: getPrefVal('tts_voice', ''),
      codeMode: getPrefVal('tts_code', 'skip') || 'skip',
      tables: getPref('tts_tables', true),
      quotes: getPref('tts_quotes', true),
      shortenPaths: getPref('tts_paths', true),
    },
  };

  const getSandboxUnitName = (item, idx) => {
    if (item && item.customName && String(item.name || '').trim()) {
      return String(item.name).trim();
    }
    return String(idx + 1);
  };

  const deriveUnitNameFromText = (text, idx, style = 'slug') => {
    const lines = String(text || '').split('\n').map(l => l.replace(/^[#>*\-\d.\s`]+/, '').trim()).filter(Boolean);
    const first = lines[0] || '';
    if (!first) return String(idx + 1);
    if (style === 'title') {
      const words = first.split(/\s+/).slice(0, 6).join(' ').replace(/[.,;:!?]+$/, '');
      return words.slice(0, 42) || String(idx + 1);
    }
    const slug = first.toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .split('-').slice(0, 5).join('-')
      .slice(0, 36);
    return slug || String(idx + 1);
  };

  const getSandboxRecords = () => state.pastedItems.map((item, idx) => ({
    index: idx + 1,
    name: getSandboxUnitName(item, idx),
    text: item.text,
  }));

  const getSandboxJson = () => JSON.stringify(getSandboxRecords(), null, 2);

  const getHeldPasteText = () => state.pastedItems.map((item, idx) =>
    state.pastedItems.length > 1
      ? `## ${getSandboxUnitName(item, idx)}\n\n${item.text}`
      : item.text
  ).join('\n\n---\n\n');

  const escapeMdLabel = s => clean(s)
    .replace(/^(?:#{1,6}|>|[-*+]|\d+\.)\s+/, '')
    .replace(/\[/g, '\\[')
    .replace(/\]/g, '\\]');
  const encodeMdUrl = u => String(u || '')
    .trim()
    .replace(/\s+/g, '%20')
    .replace(/\(/g, '%28')
    .replace(/\)/g, '%29');
  const cleanInlineMd = s => String(s || '').replace(/\s+/g, ' ').trim();

  // DOM-to-Markdown extractor: converts article/main or content dense tree into
  // clean, structured Markdown, preserving headings, quotes, code blocks, lists,
  // tables, bold/italics, links, and images across light DOM and open Shadow DOM.
  const domToMarkdown = (scope = state.mdScope) => {
    const targetDoc = getActiveDoc();
    let target = contentRoot(targetDoc, scope);

    // The lines after an item's first stand under its words, not its mark.
    const itemMd = (mark, md) => {
      const [first, ...rest] = tidy(md).replace(/\n\n(?=\u0003*(?:- |\d+\. ))/g, '\n').split('\n');
      return first && [mark + first, ...rest.map(l => l && '\u0003'.repeat(mark.length) + l)].join('\n');
    };

    let top = target;
    const walk = node => {
      if (!node) return '';
      if (node.nodeType === Node.TEXT_NODE) {
        return node.textContent.replace(/[^\S\n]+/g, ' ');
      }
      if (node.nodeType !== Node.ELEMENT_NODE && node.nodeType !== Node.DOCUMENT_FRAGMENT_NODE) return '';
      if (node.nodeType === Node.ELEMENT_NODE) {
        const tag = node.tagName.toUpperCase();
        if (leftOut(node, top)) return '';

        const kids = () => {
          const childs = [];
          if (node.shadowRoot) childs.push(...Array.from(node.shadowRoot.childNodes));
          childs.push(...Array.from(node.childNodes));
          return childs.map(walk).join('');
        };
        const text = () => clean(node.innerText || '') || clean(extractTextFromTree(node));

        switch (tag) {
          case 'H1': { const t = cleanInlineMd(kids()) || text(); return t ? `\n\n# ${t}\n\n` : ''; }
          case 'H2': { const t = cleanInlineMd(kids()) || text(); return t ? `\n\n## ${t}\n\n` : ''; }
          case 'H3': { const t = cleanInlineMd(kids()) || text(); return t ? `\n\n### ${t}\n\n` : ''; }
          case 'H4': { const t = cleanInlineMd(kids()) || text(); return t ? `\n\n#### ${t}\n\n` : ''; }
          case 'H5': { const t = cleanInlineMd(kids()) || text(); return t ? `\n\n##### ${t}\n\n` : ''; }
          case 'H6': { const t = cleanInlineMd(kids()) || text(); return t ? `\n\n###### ${t}\n\n` : ''; }
          case 'P': {
            const inner = kids().trim();
            return inner ? `\n\n${inner}\n\n` : '';
          }
          case 'DIV':
          case 'HEADER':
          case 'SECTION':
          case 'ARTICLE':
          case 'MAIN': {
            const inner = kids().trim();
            if (!inner) return '';
            const hasBlockChild = node.querySelector?.('p, h1, h2, h3, h4, h5, h6, ul, ol, pre, blockquote, table, div, section, article');
            return hasBlockChild ? `\n\n${inner}\n\n` : `\n${inner}\n`;
          }
          case 'BLOCKQUOTE': {
            const inner = tidy(kids()) || extractTextFromTree(node);
            return inner ? `\n\n${quoteMd(inner)}\n\n` : '';
          }
          case 'PRE': {
            const code = codeOf(node);
            return code ? `\n\n\`\`\`\n${code}\n\`\`\`\n\n` : '';
          }
          case 'CODE': {
            if (node.closest('pre')) return node.innerText || node.textContent || '';
            const code = (node.textContent || '').trim();
            return code ? `\`${code}\`` : '';
          }
          case 'TABLE': {
            // Its own rows and cells: those of a table inside it are that table's.
            const cells = Array.from(node.rows).map(tr => Array.from(tr.cells));
            // One that holds another table is a layout, and its cells are blocks.
            if (node.querySelector('table')) return cells.flat().map(c => `\n\n${walk(c).trim()}\n\n`).join('');
            const rows = cells.map(r => r.map(cell => {
              const cellMd = cleanInlineMd(walk(cell)) || clean(cell.innerText || extractTextFromTree(cell));
              return cellMd.replace(/\|/g, '\\|');
            })).filter(r => r.some(Boolean));
            if (!rows.length) return '';
            const colCount = Math.max(...rows.map(r => r.length));
            const norm = rows.map(r => {
              const copy = r.slice();
              while (copy.length < colCount) copy.push('');
              return `| ${copy.join(' | ')} |`;
            });
            const sep = `| ${Array(colCount).fill('---').join(' | ')} |`;
            norm.splice(1, 0, sep);
            return `\n\n${norm.join('\n')}\n\n`;
          }
          case 'UL':
          case 'OL': {
            let n = node.start ?? 1;
            const items = Array.from(node.children).filter(c => !leftOut(c, top)).map(c => {
              if (c.tagName !== 'LI') return itemMd('\u0003'.repeat(tag === 'OL' ? 3 : 2), walk(c)); // a list set straight in a list
              return itemMd(tag === 'OL' ? `${n++}. ` : '- ', Array.from(c.childNodes).map(walk).join(''));
            }).filter(Boolean);
            return items.length ? `\n\n${items.join('\n')}\n\n` : '';
          }
          case 'LI': {
            const inner = kids().trim();
            return inner ? `- ${inner}\n` : '';
          }
          case 'A': {
            const rawAttr = node.getAttribute?.('href');
            const href = rawAttr ? node.href : '';
            const rawKids = kids().replace(/(?:^|\n)\s*(?:#{1,6}|>|[-*+]|\d+\.)\s+/g, ' ');
            const innerMd = cleanInlineMd(rawKids);
            if (!href || /^(?:javascript|vbscript|data):/i.test(href) || !/^(?:https?:|mailto:)/i.test(href)) {
              return innerMd || text();
            }
            const safeUrl = encodeMdUrl(href);
            const img = node.querySelector?.('img');
            const plainText = clean(node.innerText || node.textContent || '');
            if (img && !plainText) {
              const imgSrc = img.src;
              const alt = clean(img.alt || img.title || node.getAttribute?.('aria-label') || 'image');
              if (imgSrc && /^https?:/i.test(imgSrc)) {
                return `[![${escapeMdLabel(alt)}](${encodeMdUrl(imgSrc)})](${safeUrl})`;
              }
              return `[${escapeMdLabel(alt)}](${safeUrl})`;
            }
            const imgs = [];
            const protectedMd = innerMd.replace(/!\[(?:\\.|[^\]])*\]\([^)]+\)/g, m => {
              imgs.push(m);
              return `\u0001IMG${imgs.length - 1}\u0001`;
            });
            const labelBase = protectedMd
              ? escapeMdLabel(protectedMd).replace(/\u0001IMG(\d+)\u0001/g, (_, idx) => imgs[idx])
              : escapeMdLabel(text() || node.getAttribute?.('aria-label') || img?.alt || clean(node.textContent) || href);
            return `[${labelBase}](${safeUrl})`;
          }
          case 'STRONG':
          case 'B': {
            const inner = kids().trim();
            return inner ? `**${inner}**` : '';
          }
          case 'EM':
          case 'I': {
            const inner = kids().trim();
            return inner ? `*${inner}*` : '';
          }
          case 'HR':
            return '\n\n---\n\n';
          case 'BR':
            return '\n';
          case 'IMG': {
            const src = node.src;
            if (!src || !/^https?:/i.test(src)) return '';
            const alt = clean(node.alt || node.title || '');
            return `![${escapeMdLabel(alt)}](${encodeMdUrl(src)})`;
          }
          default: {
            const inner = kids();
            return BLOCK_TAGS.has(tag) && inner.trim() ? `\n\n${inner.trim()}\n\n` : inner;
          }
        }
      }
      const childs = [];
      if (node.shadowRoot) childs.push(...Array.from(node.shadowRoot.childNodes));
      childs.push(...Array.from(node.childNodes || []));
      return childs.map(walk).join('');
    };

    const out = [`# ${getActiveDocTitle()}`, '', getActiveDocHref()];
    if (page.description && state.activeFrameIndex < 0) out.push('', page.description);
    if (state.sel) out.push('', quoteMd(state.sel));

    let bodyContent = state.blocks.length
      ? state.blocks.join('\n\n')
      : showMarks(tidy(walk(target)));

    if (bodyContent.length < 80 && !state.blocks.length && targetDoc.body && target !== targetDoc.body) {
      top = targetDoc.body;
      const fallbackBody = showMarks(tidy(walk(top)));
      if (fallbackBody.length > bodyContent.length) bodyContent = fallbackBody;
    }

    if (bodyContent) out.push('', '---', '', bodyContent);

    if (state.picked.size) {
      out.push('', '## Links', '');
      for (const { href, text } of state.links) {
        if (state.picked.has(href)) out.push(`- [${escapeMdLabel(text || href)}](${encodeMdUrl(href)})`);
      }
    }
    return out.join('\n');
  };

  const compose = () => domToMarkdown();

  // ---- Read Aloud: Markdown-to-Speech Reduction & Chunking ----------------
  // Ported from lib/kits/read-aloud.js with customizable options for code
  // blocks, tables, blockquotes, and file paths.
  const emojiRe = /[\p{Extended_Pictographic}\u{FE0F}\u{200D}]+/gu;

  const formatCodeSpan = (s, shortenPaths = true) => {
    const t = s.trim();
    if (shortenPaths && (t.includes('/') || /\.[a-z]{1,4}$/i.test(t)) && !/\s/.test(t)) {
      const base = t.replace(/\/+$/, '').split('/').pop() || t;
      const m = base.match(/^(.+?)(?:\:\d+.*)?$/);
      return m ? m[1] : base;
    }
    return t;
  };

  const reduceLineForSpeech = (s, opts = state.ttsOpts) => {
    let out = String(s || '');
    out = out
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/<https?:\/\/[^>]+>/g, '')
      .replace(/https?:\/\/\S+/g, '')
      .replace(/`([^`]+)`/g, (_, c) => formatCodeSpan(c, opts.shortenPaths !== false).replace(/_/g, '\0'))
      // Emphasis, as the kit has it: 4 * 6 keeps its star and max_line its underscore.
      .replace(/(\*\*\*|\*\*|~~|\*)(?=\S)(.*?\S)\1/g, '$2')
      .replace(/(?<![\p{L}\p{N}_])(_{1,3})(?=[^\s_])(.*?[^\s_])\1(?![\p{L}\p{N}_])/gu, '$2')
      .replace(/\0/g, '_')
      .replace(/<[^>]+>/g, '')
      .replace(/&mdash;|---?/g, ', ')
      .replace(/&[a-z]+;/gi, ' ')
      .replace(emojiRe, '')
      .replace(/[ \t]+/g, ' ')
      .trim();
    return out;
  };

  const speechText = (md, opts = state.ttsOpts) => {
    let text = String(md || '').replace(/\r\n?/g, '\n')
      .replace(/^---\n[\s\S]*?\n---\n?/, '');

    if (opts.codeMode === 'announce') {
      text = text.replace(/```([a-zA-Z0-9_-]*)\n[\s\S]*?```/g, (_, lang) =>
        `\n\n${lang ? lang + ' code' : 'Code'} block omitted.\n\n`
      );
    } else if (opts.codeMode === 'read') {
      text = text.replace(/```[a-zA-Z0-9_-]*\n([\s\S]*?)```/g, '\n\n$1\n\n');
    } else {
      text = text.replace(/```[\s\S]*?```/g, '\n\n')
        .replace(/~~~[\s\S]*?~~~/g, '\n\n')
        .replace(/^```[\s\S]*$/m, '\n'); // one that never closes
    }

    return text
      .replace(/^\s*\|?(\s*:?-+:?\s*\|)+\s*:?-+:?\s*\|?\s*$/gm, '')
      .replace(/^\s*\|(.+)\|\s*$/gm, (_, row) => {
        if (opts.tables === false) return '';
        return row.split('|').map(c => c.trim()).filter(Boolean).join(', ');
      })
      .replace(/^(\s*>\s*)+/gm, () => (opts.quotes === false ? '__SKIP_LINE__' : ''))
      .split('\n').filter(l => !l.startsWith('__SKIP_LINE__')).join('\n')
      .replace(/^\s*[-*_]{3,}\s*$/gm, '')
      .replace(/^#{1,6}\s+(.+?)\s*#*$/gm, (_, h) => (/[.!?]$/.test(h) ? h : h + '.'))
      .replace(/^\s*(?:[-*+]|\d+\.)\s+\[[ xX]\]\s+/gm, '')
      .replace(/^\s*(?:[-*+]|\d+\.)\s+/gm, '')
      .split('\n').map(l => reduceLineForSpeech(l, opts)).join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  };

  const ttsChunks = (text, max = 180) => {
    const out = [];
    const push = s => { s = s.trim(); if (s) out.push(s); };
    for (const para of String(text || '').split(/\n{2,}/)) {
      for (const line of para.split('\n')) {
        const l = line.trim();
        if (!l) continue;
        if (l.length <= max) { push(l); continue; }
        let buf = '';
        for (const sent of l.split(/(?<=[.!?])\s+/)) {
          if ((buf + ' ' + sent).trim().length <= max) {
            buf = (buf + ' ' + sent).trim();
          } else {
            if (buf) push(buf);
            if (sent.length <= max) { buf = sent; continue; }
            for (let cl of sent.split(/(?<=[,;:])\s+/)) {
              // Too long and with no comma: at the last space that fits.
              while (cl.length > max) {
                if (buf) { push(buf); buf = ''; }
                const at = cl.lastIndexOf(' ', max);
                push(cl.slice(0, at > 0 ? at : max));
                cl = cl.slice(at > 0 ? at : max).trim();
              }
              if ((buf + ' ' + cl).trim().length <= max) buf = (buf + ' ' + cl).trim();
              else { if (buf) push(buf); buf = cl; }
            }
          }
        }
        if (buf) push(buf);
      }
    }
    return out;
  };

  // Markdown Preview Renderer: converts Markdown to styled prose HTML and
  // stamps each block with data-tts-block so Read Aloud can highlight the
  // active block and seek on tap.
  const renderMarkdownToHtml = md => {
    if (!md) return '<p class="none">No markdown content.</p>';
    let raw = esc(md);
    const codeBlocks = [];
    raw = raw.replace(/```([\s\S]*?)```/g, (_, code) => {
      codeBlocks.push(code.replace(/^\s*\n|\s+$/g, ''));
      return `\n%%BLOCK_${codeBlocks.length - 1}%%\n`;
    });
    const formatInlineText = s => String(s || '')
      .replace(/\*\*(?=\S)([^*]*[^*\s])\*\*/g, '<strong>$1</strong>')
      .replace(/\*(?=\S)([^*]*[^*\s])\*/g, '<em>$1</em>');

    const unescapeMd = s => String(s || '').replace(/\\([\[\]\\|])/g, '$1');

    const readBracketed = (str, start) => {
      if (str[start] !== '[') return null;
      let depth = 1;
      for (let i = start + 1; i < str.length; i++) {
        if (str[i] === '\\' && i + 1 < str.length) {
          i++;
          continue;
        }
        if (str[i] === '[') depth++;
        else if (str[i] === ']') {
          depth--;
          if (depth === 0) return { text: str.slice(start + 1, i), end: i + 1 };
        }
      }
      return null;
    };

    const readParenUrl = (str, start) => {
      if (str[start] !== '(') return null;
      if (str.startsWith('&lt;', start + 1)) {
        const closeGt = str.indexOf('&gt;)', start + 5);
        if (closeGt > start + 5) {
          const url = str.slice(start + 5, closeGt).trim();
          if (!/\s/.test(url)) return { url, end: closeGt + 5 };
        }
        return null;
      }
      let depth = 1;
      for (let i = start + 1; i < str.length; i++) {
        const ch = str[i];
        if (/\s/.test(ch)) return null;
        if (ch === '(') depth++;
        else if (ch === ')') {
          depth--;
          if (depth === 0) return { url: str.slice(start + 1, i), end: i + 1 };
        }
      }
      return null;
    };

    const inlineFmt = s => {
      const tokens = [];
      const stash = html => {
        const id = tokens.length;
        tokens.push(html);
        return `\u0000T${id}\u0000`;
      };

      let work = String(s || '').replace(/`([^`]+)`/g, (_, c) =>
        stash(`<code class="md-inline-code">${c}</code>`)
      );

      let scanned = '';
      let i = 0;
      while (i < work.length) {
        if (work[i] === '[' && work[i + 1] === '!' && work[i + 2] === '[') {
          const altPart = readBracketed(work, i + 2);
          const imgUrlPart = altPart ? readParenUrl(work, altPart.end) : null;
          if (imgUrlPart && work[imgUrlPart.end] === ']') {
            const linkUrlPart = readParenUrl(work, imgUrlPart.end + 1);
            if (linkUrlPart && /^https?:\/\//i.test(imgUrlPart.url) && /^(?:https?:\/\/|mailto:)/i.test(linkUrlPart.url)) {
              scanned += stash(
                `<a class="md-link" href="${linkUrlPart.url}" target="_blank" rel="noopener"><img class="md-img" src="${imgUrlPart.url}" alt="${unescapeMd(altPart.text)}"></a>`
              );
              i = linkUrlPart.end;
              continue;
            }
          }
        }
        if (work[i] === '!' && work[i + 1] === '[') {
          const altPart = readBracketed(work, i + 1);
          const imgUrlPart = altPart ? readParenUrl(work, altPart.end) : null;
          if (imgUrlPart && /^https?:\/\//i.test(imgUrlPart.url)) {
            scanned += stash(`<img class="md-img" src="${imgUrlPart.url}" alt="${unescapeMd(altPart.text)}">`);
            i = imgUrlPart.end;
            continue;
          }
        }
        if (work[i] === '[') {
          const labelPart = readBracketed(work, i);
          const urlPart = labelPart ? readParenUrl(work, labelPart.end) : null;
          if (urlPart && /^(?:https?:\/\/|mailto:)/i.test(urlPart.url)) {
            const innerFormatted = formatInlineText(
              unescapeMd(labelPart.text).replace(/!\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)/g, (_, alt, src) =>
                `<img class="md-img" src="${src}" alt="${alt}">`
              )
            );
            scanned += stash(`<a class="md-link" href="${urlPart.url}" target="_blank" rel="noopener">${innerFormatted}</a>`);
            i = urlPart.end;
            continue;
          }
        }
        scanned += work[i++];
      }

      scanned = scanned.replace(/https?:\/\/[^\s<]+/g, match => {
        let url = match;
        let trail = '';
        while (/[.,;:!?]$/.test(url)) {
          trail = url.slice(-1) + trail;
          url = url.slice(0, -1);
        }
        while (url.endsWith(')') && (url.match(/\(/g) || []).length < (url.match(/\)/g) || []).length) {
          trail = ')' + trail;
          url = url.slice(0, -1);
        }
        while (url.endsWith(']') && (url.match(/\[/g) || []).length < (url.match(/\]/g) || []).length) {
          trail = ']' + trail;
          url = url.slice(0, -1);
        }
        if (!/^https?:\/\/\S+/.test(url)) return match;
        return stash(`<a class="md-link" href="${url}" target="_blank" rel="noopener">${url}</a>`) + trail;
      });

      scanned = formatInlineText(scanned);
      return scanned.replace(/\u0000T(\d+)\u0000/g, (_, idx) => tokens[Number(idx)] ?? '');
    };

    const lines = raw.split('\n');
    const out = [];
    let blockIdx = 0;
    let inList = false;
    let listItems = [];
    let inQuote = false;
    let quoteLines = [];
    let inTable = false;
    let tableRows = [];

    const flushQuote = () => {
      if (inQuote) {
        out.push(`<blockquote class="md-quote" data-tts-block="${blockIdx++}">${quoteLines.map(inlineFmt).join('<br>')}</blockquote>`);
        quoteLines = [];
        inQuote = false;
      }
    };
    // Items by their indent and number: a list in a list, and a numbered one
    // from the number it starts with.
    const listHtml = () => {
      let i = 0, html = '';
      const level = () => {
        const { depth, n } = listItems[i];
        let items = '';
        while (i < listItems.length && listItems[i].depth >= depth && (listItems[i].n === null) === (n === null)) {
          items += `<li class="md-li">${listItems[i++].html}`;
          while (i < listItems.length && listItems[i].depth > depth) items += level();
          items += '</li>';
        }
        return n === null ? `<ul class="md-ul">${items}</ul>` : `<ol class="md-ul" start="${n}">${items}</ol>`;
      };
      while (i < listItems.length) html += level();
      return html;
    };
    const flushList = () => {
      if (inList) {
        out.push(`<div data-tts-block="${blockIdx++}">${listHtml()}</div>`);
        listItems = [];
        inList = false;
      }
    };
    const flushTable = () => {
      if (inTable) {
        const bodyRows = tableRows.filter(r => !/^\s*\|?(\s*:?-+:?\s*\|)+\s*:?-+:?\s*\|?\s*$/.test(r));
        if (bodyRows.length) {
          const trs = bodyRows.map((row, rIdx) => {
            const cells = row.replace(/^\s*\||\|\s*$/g, '').split(/(?<!\\)\|/).map(c => inlineFmt(c.trim().replace(/\\\|/g, '|')));
            const cellTag = rIdx === 0 ? 'th' : 'td';
            return `<tr>${cells.map(c => `<${cellTag}>${c}</${cellTag}>`).join('')}</tr>`;
          }).join('');
          out.push(`<div class="md-table-wrap" data-tts-block="${blockIdx++}"><table class="md-table">${trs}</table></div>`);
        }
        tableRows = [];
        inTable = false;
      }
    };

    for (let line of lines) {
      const trimmed = line.trim();
      if (!trimmed) {
        flushQuote();
        flushList();
        flushTable();
        continue;
      }
      if (trimmed.startsWith('%%BLOCK_') && trimmed.endsWith('%%')) {
        flushQuote();
        flushList();
        flushTable();
        const idx = parseInt(trimmed.replace(/\D/g, ''), 10);
        out.push(`<pre class="md-pre" data-tts-block="${blockIdx++}"><code class="md-code">${codeBlocks[idx] || ''}</code></pre>`);
        continue;
      }
      if (/^\|.+\|$/.test(trimmed)) {
        flushQuote();
        flushList();
        inTable = true;
        tableRows.push(trimmed);
        continue;
      } else {
        flushTable();
      }
      if (/^#{1,6}\s/.test(trimmed)) {
        flushQuote();
        flushList();
        const level = trimmed.match(/^#+/)[0].length;
        const text = inlineFmt(trimmed.replace(/^#+\s*/, ''));
        out.push(`<h${level} class="md-h md-h${level}" data-tts-block="${blockIdx++}">${text}</h${level}>`);
        continue;
      }
      if (trimmed === '---') {
        flushQuote();
        flushList();
        out.push('<hr class="md-hr">');
        continue;
      }
      if (trimmed.startsWith('&gt;')) {
        flushList();
        inQuote = true;
        quoteLines.push(trimmed.replace(/^&gt;\s?/, ''));
        continue;
      } else {
        flushQuote();
      }
      if (/^(?:[-*+]|\d+\.)\s/.test(trimmed)) {
        flushQuote();
        inList = true;
        const [mark, num] = trimmed.match(/^(?:[-*+]|(\d+)\.)\s+/);
        listItems.push({ depth: line.search(/\S/), n: num ? Number(num) : null, html: inlineFmt(trimmed.slice(mark.length)) });
        continue;
      } else {
        flushList();
      }

      out.push(`<p class="md-p" data-tts-block="${blockIdx++}">${inlineFmt(trimmed)}</p>`);
    }
    flushQuote();
    flushList();
    flushTable();
    return out.join('');
  };

  // DOM HTML Formatter & Syntax Highlighter: formats and indents the live document
  // tree into clean, 2-space indented HTML with syntax coloring tokens for tags,
  // attributes, strings, comments, and doctypes.
  const formatAndHighlightDom = (rootNode = null) => {
    const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);
    const targetDoc = getActiveDoc();
    if (!rootNode) rootNode = targetDoc.documentElement;
    const parts = [];
    let lines = 0;
    const MAX_LINES = 1800;

    if (rootNode === targetDoc.documentElement) {
      parts.push('<span class="tok-doc">&lt;!DOCTYPE html&gt;</span>\n');
      lines++;
    }

    const walk = (node, indent = 0) => {
      if (lines >= MAX_LINES || !node) return;
      if (node.id === ID || node.closest?.('#' + ID)) return;

      const pad = '  '.repeat(indent);

      if (node.nodeType === Node.COMMENT_NODE) {
        const text = esc((node.textContent || '').trim());
        if (text) {
          parts.push(`${pad}<span class="tok-com">&lt;!-- ${text} --&gt;</span>\n`);
          lines++;
        }
        return;
      }

      if (node.nodeType === Node.TEXT_NODE) {
        const text = (node.textContent || '').trim();
        if (text) {
          parts.push(`${pad}<span class="tok-txt">${esc(text)}</span>\n`);
          lines++;
        }
        return;
      }

      if (node.nodeType !== Node.ELEMENT_NODE) return;

      const tag = node.tagName.toLowerCase();
      let open = `${pad}<span class="tok-tag">&lt;${tag}</span>`;

      if (node.hasAttributes()) {
        for (const attr of node.attributes) {
          const name = esc(attr.name);
          const val = esc(attr.value);
          open += ` <span class="tok-attr">${name}</span>=<span class="tok-val">"${val}"</span>`;
        }
      }

      if (VOID.has(tag)) {
        open += `<span class="tok-tag">&gt;</span>\n`;
        parts.push(open);
        lines++;
        return;
      }

      // Filter children
      const kids = Array.from(node.childNodes).filter(c => {
        if (c.id === ID || c.closest?.('#' + ID)) return false;
        if (c.nodeType === Node.TEXT_NODE) return (c.textContent || '').trim().length > 0;
        return true;
      });

      // Inline compact elements with single short text node
      if (!node.shadowRoot && kids.length === 1 && kids[0].nodeType === Node.TEXT_NODE && (kids[0].textContent || '').trim().length < 80) {
        const text = esc((kids[0].textContent || '').trim());
        parts.push(`${open}<span class="tok-tag">&gt;</span><span class="tok-txt">${text}</span><span class="tok-tag">&lt;/${tag}&gt;</span>\n`);
        lines++;
        return;
      }

      // Inline script or style with bounded preview
      if (tag === 'script' || tag === 'style') {
        const raw = (node.textContent || '').trim();
        if (raw) {
          open += `<span class="tok-tag">&gt;</span>\n`;
          parts.push(open);
          lines++;
          const preview = raw.length > 500 ? raw.slice(0, 500) : raw;
          const snippet = preview.split('\n').slice(0, 8);
          for (const l of snippet) {
            if (lines >= MAX_LINES) break;
            parts.push(`${pad}  <span class="tok-inner">${esc(l)}</span>\n`);
            lines++;
          }
          if (raw.length > 500 || raw.split('\n').length > 8) {
            parts.push(`${pad}  <span class="tok-com">/* … truncated script/style preview … */</span>\n`);
            lines++;
          }
          parts.push(`${pad}<span class="tok-tag">&lt;/${tag}&gt;</span>\n`);
          lines++;
          return;
        }
      }

      if (kids.length === 0 && !node.shadowRoot) {
        open += `<span class="tok-tag">&gt;&lt;/${tag}&gt;</span>\n`;
        parts.push(open);
        lines++;
        return;
      }

      open += `<span class="tok-tag">&gt;</span>\n`;
      parts.push(open);
      lines++;

      if (tag === 'iframe') {
        let frameStatus = 'sealed';
        try {
          if (node.contentDocument) frameStatus = 'accessible (same-origin)';
        } catch {}
        parts.push(`${pad}  <span class="tok-com">&lt;!-- [frame: ${frameStatus}] --&gt;</span>\n`);
        lines++;
      }

      // Traverse shadow root as declarative template if present
      if (node.shadowRoot) {
        const mode = esc(node.shadowRoot.mode || 'open');
        parts.push(`${pad}  <span class="tok-com">&lt;!-- [shadow root: ${mode}] --&gt;</span>\n`);
        lines++;
        parts.push(`${pad}  <span class="tok-tag">&lt;template</span> <span class="tok-attr">shadowrootmode</span>=<span class="tok-val">"${mode}"</span><span class="tok-tag">&gt;</span>\n`);
        lines++;
        for (const sKid of node.shadowRoot.childNodes) {
          walk(sKid, indent + 2);
          if (lines >= MAX_LINES) break;
        }
        parts.push(`${pad}  <span class="tok-tag">&lt;/template&gt;</span>\n`);
        lines++;
      }

      for (const kid of kids) {
        walk(kid, indent + 1);
        if (lines >= MAX_LINES) break;
      }

      parts.push(`${pad}<span class="tok-tag">&lt;/${tag}&gt;</span>\n`);
      lines++;
    };

    if (rootNode === targetDoc.documentElement) {
      walk(rootNode, 0);
    } else {
      for (const kid of rootNode.childNodes) {
        walk(kid, 0);
        if (lines >= MAX_LINES) break;
      }
    }

    if (lines >= MAX_LINES) {
      parts.push(`\n<span class="tok-com">&lt;!-- [Preview capped at ${MAX_LINES} lines; Copy and Stage buttons export 100% complete HTML] --&gt;</span>\n`);
    }

    return { html: parts.join(''), lines };
  };

  // ---- The surface -------------------------------------------------------

  const P = 'var(--wt-p)';
  const mix = (c, pct) => `color-mix(in oklch, ${c} ${pct}%, transparent)`;
  const host = document.createElement('div');
  host.id = ID;
  // Closed, so that the page cannot read what is in it: the Bridge address, and
  // whatever was pasted into the Sandbox.
  const root = host.attachShadow({ mode: 'closed' });

  const sheet = new CSSStyleSheet();
  sheet.replaceSync(`
    :host {
      all: initial;
      --wt-p: oklch(56.86% .255 257.57);
      --wt-pc: #fff;
      --wt-b100: oklch(100% 0 0);
      --wt-b200: oklch(97.466% .011 259.822);
      --wt-b300: oklch(93.268% .016 262.751);
      --wt-bc: oklch(41.886% .053 255.824);
    }
    button, a { font: inherit; color: inherit; }
    /* ONE MEASURED ROOT, and the reason is iOS. position:fixed resolves
       against the LAYOUT viewport, which on a page carrying an unclamped table,
       a wide ad slot or a pinch-zoom is wider than the screen; a panel anchored
       to its right edge then hangs off the side, and vw units measure the same
       wrong thing so max-width does not save it. visualViewport is the API that
       reports what is actually on screen, so the root is sized and offset from
       it and everything inside is positioned against that. Chromium anchors
       fixed to the visual viewport already, so this changes nothing on a
       desktop and is only observable where it matters. */
    .vp { position: fixed; top: 0; left: 0; width: 100vw; height: 100dvh;
          pointer-events: none; z-index: 2147483647; }
    .wrap { position: absolute; z-index: 5; pointer-events: auto;
            font: 400 14px/1.4 ui-sans-serif, -apple-system, system-ui, sans-serif;
            color: var(--wt-bc); }
    .wrap.embedded { transition: transform .28s cubic-bezier(.22, 1, .36, 1); }
    .btn { width: 3.5rem; height: 3.5rem; border-radius: 1rem;
           border: 1px solid ${mix(P, 20)}; background: ${mix(P, 10)};
           display: flex; align-items: center; justify-content: center;
           cursor: grab; touch-action: none; position: relative;
           -webkit-user-select: none; user-select: none; transition: all .3s, opacity .2s; }
    .btn:active { cursor: grabbing; }
    .btn.on { background: ${mix(P, 30)}; border-color: ${mix(P, 50)}; }
    .btn svg { width: 1.5rem; height: 1.5rem; color: ${mix(P, 40)}; transition: color .3s; }
    .btn.on svg { color: var(--wt-p); }
    .btn.embedded { width: 2.25rem; height: 2.25rem; border-radius: .625rem;
                    border-color: transparent; background: transparent; cursor: pointer; }
    .btn.embedded:hover { background: ${mix(P, 12)}; }
    .btn.embedded svg { width: 1.25rem; height: 1.25rem; color: var(--wt-p); }
    .fab-prop-badge {
      position: absolute; top: -5px; right: -5px; min-width: 19px; height: 19px;
      padding: 0 5px; box-sizing: border-box; border-radius: 9999px;
      background: #d97706; color: #fff; font: 700 11px/19px ui-sans-serif, system-ui, sans-serif;
      text-align: center; box-shadow: 0 0 0 2px var(--wt-b100), 0 2px 6px rgba(0, 0, 0, .24);
      pointer-events: none;
    }
    .fab-prop-badge[hidden], .btn.embedded .fab-prop-badge { display: none !important; }

    .menu { position: absolute; width: 15rem; border-radius: 1rem; border: 1px solid var(--wt-b300);
            background: var(--wt-b100); overflow: hidden;
            box-shadow: 0 25px 50px -12px #00000040; }
    .row { display: flex; align-items: center; gap: .625rem;
           padding: .5rem .75rem; width: 100%; background: none; border: 0;
           text-decoration: none; text-align: left; cursor: pointer; }
    .row:hover, .row:active { background: var(--wt-b200); }
    .row svg { width: 17px; height: 17px; color: var(--wt-p); flex: none; }
    .row span { font-size: .875rem; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .row[hidden] { display: none; }
    .pill-toggle {
      font: 700 10px ui-sans-serif, system-ui, sans-serif;
      padding: .15rem .45rem; border-radius: 9999px;
      margin-left: auto; flex: none;
      transition: all .2s;
    }
    .pill-toggle.on {
      background: ${mix(P, 15)}; color: var(--wt-p); border: 1px solid ${mix(P, 40)};
    }
    .pill-toggle.off {
      background: var(--wt-b200); color: ${mix('var(--wt-bc)', 50)}; border: 1px solid var(--wt-b300);
    }
    .menu-foot {
      padding: .375rem .75rem; border-top: 1px solid var(--wt-b300);
      font-size: 10px; color: ${mix('var(--wt-bc)', 50)}; text-align: right;
      background: var(--wt-b200);
    }

    /* The drawer, in the fab's shape: an absolute panel inside a fixed
       overflow-hidden layer, so the off-screen half is clipped rather than
       widening the host page's layout. */
    .layer { position: absolute; inset: 0; z-index: 1;
             overflow: hidden; pointer-events: none;
             font: 400 14px/1.4 ui-sans-serif, -apple-system, system-ui, sans-serif;
             color: var(--wt-bc); }
    .backdrop {
      position: absolute; inset: 0; background: rgba(0, 0, 0, .12);
      opacity: 0; pointer-events: none; transition: opacity .25s ease-out;
    }
    .layer.open .backdrop { opacity: 1; pointer-events: none; }

    .panel { position: absolute; inset-block: 0; right: 0; left: auto;
             width: 22rem; max-width: 88vw;
             transform: translateX(100%); transition: transform .3s cubic-bezier(0.16, 1, 0.3, 1);
             display: flex; flex-direction: column;
             background: var(--wt-b100); border-left: 1.5px solid ${mix(P, 35)};
             box-shadow: 0 25px 50px -12px #00000040;
             pointer-events: none; overscroll-behavior: contain; }
    .panel.open { transform: translateX(0); pointer-events: auto; }

    .panel.fullscreen {
      left: 0; right: 0; top: 0; bottom: 0;
      width: 100vw; max-width: 100vw; height: 100dvh;
      border-left: 0; border-radius: 0;
      transform: none !important;
    }
    .panel.fullscreen ~ .backdrop,
    .panel.fullscreen + .backdrop { display: none; }

    .head { position: relative; padding: .5rem .75rem; border-bottom: 1px solid var(--wt-b300);
            display: flex; flex-direction: column; gap: .25rem; flex: none; background: var(--wt-b100); }
    .head-top { display: flex; align-items: center; gap: .5rem; min-width: 0; }
    .plaque { width: 2.25rem; height: 2.25rem; border-radius: .625rem;
              background: ${mix(P, 12)}; color: var(--wt-p);
              display: flex; align-items: center; justify-content: center; flex: none; }
    .plaque svg { width: 1.25rem; height: 1.25rem; transition: opacity .2s; }
    .plaque.hosted svg { opacity: 0; }
    .head-titles { display: flex; flex-direction: column; min-width: 0; flex: 1; justify-content: center; }
    .head-title { margin: 0; font-size: .875rem; font-weight: 600; line-height: 1.25;
                  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--wt-bc); }
    .head-sub { margin: 0; font-size: 11px; color: ${mix('var(--wt-bc)', 60)};
                display: flex; align-items: center; gap: 3px; min-width: 0; cursor: pointer; user-select: none; }
    .head-sub-host { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .head-sub-build { flex: none; font: 400 10.5px ui-monospace, monospace; white-space: nowrap; }
    .head-sub:hover { color: var(--wt-bc); }
    .pill { display: inline-flex; align-items: center; gap: 1px;
            padding: .15rem .45rem; border-radius: 9999px;
            border: 1px solid var(--wt-b300); background: var(--wt-b200);
            font: 600 11px ui-monospace, monospace; color: ${mix('var(--wt-bc)', 70)}; flex: none; }
    .panel:not(.fullscreen) .pill { display: none; }
    .panel.fullscreen .pill { display: inline-flex; }
    .pill-sep { opacity: .4; margin: 0 1px; }
    .head-actions { display: flex; align-items: center; gap: .2rem; flex: none; }
    .icon-btn { width: 1.85rem; height: 1.85rem; border: 1px solid transparent; border-radius: .375rem;
                background: none; cursor: pointer; display: flex; position: relative;
                align-items: center; justify-content: center; transition: all .15s; text-decoration: none; }
    .icon-btn:hover { background: var(--wt-b200); }
    .icon-btn svg { width: 1.05rem; height: 1.05rem; color: ${mix(P, 75)}; transition: color .15s; }
    .icon-btn.on { background: ${mix(P, 15)}; border-color: ${mix(P, 38)}; }
    .icon-btn.on svg { color: var(--wt-p); }
    .icon-btn[hidden] { display: none; }
    .more-dot {
      position: absolute; top: 3px; right: 3px; width: 6px; height: 6px;
      border-radius: 9999px; background: var(--wt-p); pointer-events: none;
    }
    .more-dot[hidden] { display: none; }

    .head-menu {
      position: absolute; top: 2.95rem; right: .65rem;
      width: min(17.5rem, calc(100vw - 1.3rem)); z-index: 60;
      border-radius: .5rem;
      border: 1px solid var(--wt-b300); background: var(--wt-b100);
      box-shadow: 0 14px 32px -6px rgba(0, 0, 0, .25);
      overflow: hidden; display: flex; flex-direction: column;
    }
    .head-menu[hidden] { display: none !important; }
    .head-menu-row {
      display: flex; align-items: center; gap: .625rem;
      width: 100%; padding: .5rem .65rem; box-sizing: border-box;
      background: none; border: 0; border-bottom: 1px solid var(--wt-b200);
      text-align: left; text-decoration: none; color: var(--wt-bc);
      cursor: pointer; transition: background .15s;
    }
    .head-menu-row:last-child { border-bottom: 0; }
    .head-menu-row:hover, .head-menu-row:active { background: var(--wt-b200); }
    .head-menu-row.on { background: ${mix(P, 8)}; }
    .head-menu-row.off { opacity: .45; pointer-events: none; }
    .head-menu-icon {
      width: 1.75rem; height: 1.75rem; border-radius: .375rem;
      background: ${mix(P, 10)}; color: var(--wt-p);
      display: flex; align-items: center; justify-content: center; flex: none;
    }
    .head-menu-row.on .head-menu-icon {
      background: ${mix(P, 20)};
    }
    .head-menu-icon svg { width: 1rem; height: 1rem; }
    .head-menu-text {
      display: flex; flex-direction: column; min-width: 0; flex: 1; gap: 1px;
    }
    .head-menu-label {
      font: 600 12px/1.25 ui-sans-serif, system-ui, sans-serif; color: var(--wt-bc);
      display: flex; align-items: center; gap: .35rem;
    }
    .head-menu-row.on .head-menu-label { color: var(--wt-p); }
    .head-menu-sub {
      font: 400 10.5px/1.3 ui-sans-serif, system-ui, sans-serif;
      color: ${mix('var(--wt-bc)', 60)};
    }
    .head-menu-right {
      display: inline-flex; align-items: center; gap: .3rem; flex: none; margin-left: auto;
    }

    .head-collect-banner {
      margin-top: .375rem; padding: .35rem .5rem; border-radius: .375rem;
      background: ${mix(P, 10)}; border: 1px solid ${mix(P, 28)};
      display: flex; align-items: center; justify-content: space-between;
      gap: .375rem; flex-wrap: wrap;
    }
    .head-collect-banner[hidden] { display: none !important; }

    .head-frame-banner {
      margin: .25rem 0 0; padding: .375rem .5rem; border-radius: .375rem;
      background: ${mix(P, 10)}; border: 1px solid ${mix(P, 30)};
      display: flex; flex-direction: column; gap: .25rem;
    }
    .head-frame-banner[hidden] { display: none; }
    .frame-bar-top {
      display: flex; align-items: center; justify-content: space-between; gap: .5rem;
    }
    .frame-tag {
      display: inline-flex; align-items: center; gap: .25rem;
      font: 700 10.5px ui-sans-serif, system-ui, sans-serif; color: var(--wt-p);
    }
    .frame-tag svg { width: 11px; height: 11px; }
    .frame-name {
      font-weight: 600; font-size: 11px; color: var(--wt-bc);
      overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 140px;
    }
    .btn-return-main {
      display: inline-flex; align-items: center; gap: .25rem;
      font: 600 10px ui-sans-serif, system-ui, sans-serif;
      padding: .15rem .45rem; border-radius: 9999px;
      cursor: pointer; border: 1px solid ${mix(P, 40)};
      background: var(--wt-b100); color: var(--wt-p);
      transition: all .15s;
    }
    .btn-return-main svg { width: 11px; height: 11px; }
    .btn-return-main:hover {
      background: var(--wt-p); color: #fff;
    }

    .sel-slide-content {
      padding: .25rem 0;
      display: flex;
      flex-direction: column;
      gap: .75rem;
    }
    .sel-quote {
      font-size: 13px;
      line-height: 1.5;
      white-space: pre-wrap;
      word-break: break-word;
      user-select: text;
    }
    .sel-links-section {
      border-top: 1px solid var(--wt-b300);
      padding-top: .5rem;
    }
    .sel-links-list {
      margin: 0;
      padding-left: 1.25rem;
      font-size: 12px;
      line-height: 1.6;
    }
    .sel-links-list a {
      color: var(--wt-p);
      text-decoration: underline;
    }

    .panel.fullscreen .head-frame-banner { display: none !important; }
    .page-meta { padding: .625rem .75rem; border-radius: .5rem;
                 background: var(--wt-b200); border: 1px solid var(--wt-b300);
                 font-size: 11.5px; }
    .page-meta p { margin: 0 0 .5rem; overflow-wrap: break-word; }
    .page-meta p:last-child { margin-bottom: 0; }
    .page-meta .k { display: block; font: 10px ui-monospace, monospace;
                    color: ${mix('var(--wt-bc)', 55)}; margin-bottom: .125rem; }
    .meta-scope-summary { font-weight: 600; margin-bottom: .375rem; color: var(--wt-bc); }
    .meta-scope-list { display: flex; flex-direction: column; gap: .375rem; margin-top: .25rem; }
    .meta-scope-item {
      display: flex; flex-direction: column; gap: .2rem;
      padding: .375rem .5rem; border-radius: .375rem;
      background: var(--wt-b100); border: 1px solid var(--wt-b300);
      font-size: 10.5px;
    }
    .meta-scope-item.active {
      border-color: ${mix(P, 60)}; background: ${mix(P, 6)};
    }
    .meta-scope-header {
      display: flex; align-items: center; justify-content: space-between; gap: .5rem;
    }
    .meta-scope-name {
      font-weight: 600; display: inline-flex; align-items: center; gap: .25rem;
      color: var(--wt-bc); overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
    }
    .meta-scope-name svg { width: 11px; height: 11px; shrink: 0; color: var(--wt-p); }
    .meta-scope-badge {
      display: inline-flex; align-items: center; gap: .2rem;
      font: 700 9px ui-monospace, monospace; text-transform: uppercase;
      padding: .1rem .35rem; border-radius: 9999px; letter-spacing: .03em; flex: none;
    }
    .meta-scope-badge svg { width: 9px; height: 9px; }
    .meta-scope-badge.readable {
      background: oklch(92% .08 140); color: oklch(45% .15 140);
    }
    .meta-scope-badge.sealed {
      background: oklch(90% .04 30); color: oklch(50% .12 30);
    }
    .meta-scope-badge.main {
      background: ${mix(P, 15)}; color: var(--wt-p);
    }
    .meta-scope-url {
      color: ${mix('var(--wt-bc)', 70)}; font-family: ui-monospace, monospace; font-size: 9.5px;
      overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
    }
    .meta-scope-stats {
      color: ${mix('var(--wt-bc)', 65)}; font-size: 10px; display: flex; align-items: center; justify-content: space-between; gap: .5rem;
    }
    .meta-scope-act {
      font: 600 10px ui-sans-serif, system-ui, sans-serif;
      padding: .1rem .4rem; border-radius: .25rem;
      cursor: pointer; transition: all .15s;
      border: 1px solid ${mix(P, 40)}; background: var(--wt-b100); color: var(--wt-p);
    }
    .meta-scope-act:hover {
      background: var(--wt-p); color: #fff;
    }
    .meta-scope-active-label {
      display: inline-flex; align-items: center; gap: .2rem;
      font: 600 10px ui-monospace, monospace; color: oklch(50% .15 140);
    }
    .meta-scope-active-label svg { width: 10px; height: 10px; }
    .meta-pref-row {
      display: flex; align-items: center; justify-content: space-between;
      margin-top: .5rem; padding-top: .375rem;
      border-top: 1px dashed var(--wt-b300);
    }
    .meta-pref-row .k { margin-bottom: 0 !important; }
    .meta-pref-btn {
      font: 700 10px ui-sans-serif, system-ui, sans-serif;
      padding: .15rem .45rem; border-radius: 9999px;
      cursor: pointer; transition: all .2s;
      border: 1px solid var(--wt-b300);
    }
    .meta-pref-btn.on {
      background: ${mix(P, 15)}; color: var(--wt-p); border-color: ${mix(P, 40)};
    }
    .meta-pref-btn.off {
      background: var(--wt-b100); color: ${mix('var(--wt-bc)', 50)};
    }
    .page-meta .meta-log-wrap { margin-top: .5rem; padding-top: .375rem; border-top: 1px dashed var(--wt-b300); }
    .meta-bridge-row { gap: .5rem; }
    .meta-bridge-info { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: .1rem; }
    .meta-bridge-val {
      font: 11px ui-monospace, monospace; color: ${mix('var(--wt-bc)', 80)};
      overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
    }
    .quote { border-left: 2px solid ${mix(P, 40)}; padding-left: .625rem;
             color: ${mix('var(--wt-bc)', 80)}; }
    .said-link { color: inherit; text-decoration: underline; }
    .none { color: ${mix('var(--wt-bc)', 50)}; font-style: italic; }
    .stale { display: block; margin: .375rem .75rem .25rem; padding: .375rem .625rem;
             font-size: 11px; font-weight: 600; border-radius: .5rem;
             background: ${mix('var(--wt-b200)', 80)}; color: oklch(60% .18 140); }
    .stale[hidden] { display: none; }

    .deck-nav { border-bottom: 1px solid var(--wt-b300); flex: none; background: var(--wt-b100); }
    .deck-bar { display: flex; overflow-x: auto; scrollbar-width: none;
                padding: 0 1.25rem 0 .375rem; gap: .125rem;
                -webkit-mask-image: linear-gradient(to right, #000 calc(100% - 1.5rem), transparent);
                mask-image: linear-gradient(to right, #000 calc(100% - 1.5rem), transparent); }
    .deck-bar::-webkit-scrollbar { display: none; }
    .deck-tab { padding: .4375rem .625rem; background: none; border: 0;
                border-bottom: 2px solid transparent; cursor: pointer;
                font-size: .8125rem; font-weight: 600; color: ${mix('var(--wt-bc)', 55)};
                white-space: nowrap; flex: none; transition: all .15s; }
    .deck-tab:hover { color: var(--wt-bc); }
    .deck-tab.on { color: var(--wt-p); border-bottom-color: var(--wt-p); }
    .panel.fullscreen .deck-nav { display: none; }

    /* Horizontal snap track in both drawer and fullscreen modes */
    .deck-track {
      display: flex; flex: 1; min-height: 0; width: 100%;
      overflow-x: auto; overflow-y: hidden;
      scroll-snap-type: x mandatory; overscroll-behavior-x: contain;
      scrollbar-width: none; scroll-behavior: smooth;
    }
    .deck-track::-webkit-scrollbar { display: none; }
    .deck-slide {
      display: flex; flex-direction: column;
      flex: 0 0 100%; width: 100%; min-width: 100%; max-width: 100%;
      box-sizing: border-box;
      scroll-snap-align: start; scroll-snap-stop: always;
      overflow-y: hidden; overscroll-behavior-y: contain;
      padding: 0;
    }
    .deck-slide[hidden], .deck-tab[hidden], .pager .dot[hidden] {
      display: none !important;
    }

    /* Subtle inline slide controls */
    .slide-tools {
      display: flex; align-items: center; padding: .375rem .75rem 0;
      flex: none; min-height: 1.875rem; box-sizing: border-box; width: 100%;
      background: transparent;
    }
    .slide-tools-inner {
      display: flex; align-items: center; gap: .5rem; width: 100%; min-width: 0;
    }
    .panel.fullscreen .slide-tools { display: none; }

    .tool-btn {
      background: none; border: 1px solid var(--wt-b300); border-radius: .25rem;
      cursor: pointer; padding: .15rem .45rem;
      font: 600 11px ui-sans-serif, system-ui, sans-serif;
      color: ${mix('var(--wt-bc)', 75)}; transition: all .15s;
      display: inline-flex; align-items: center; gap: .25rem;
    }
    .tool-btn svg { width: 11px; height: 11px; }
    .tool-btn:hover { background: var(--wt-b200); color: var(--wt-bc); }
    .tool-btn.on {
      background: var(--wt-b200); color: var(--wt-p); border-color: ${mix(P, 40)};
    }
    .tool-meta {
      margin-left: auto; font: 10.5px ui-monospace, monospace;
      color: ${mix('var(--wt-bc)', 55)}; white-space: nowrap; flex: none;
    }

    .head-tools { display: flex; align-items: center; gap: .375rem; }
    .head-tools[hidden] { display: none; }

    .copy-btn.copied svg, .sb-copy-json-btn.copied svg { color: oklch(65% .2 145); }
    .store-menu-label.stored { color: oklch(55% .18 145); }
    .refused { width: auto !important; padding-inline: .3rem; white-space: nowrap;
               font: 600 10.5px ui-sans-serif, system-ui, sans-serif; color: oklch(52% .18 30); }

    .icon-btn.md-view-toggle svg { color: ${mix('var(--wt-bc)', 45)}; transition: color .15s; }
    .icon-btn.md-view-toggle.on svg { color: var(--wt-p); }
    .icon-btn.jina-ext svg { color: ${mix('var(--wt-bc)', 60)}; transition: color .15s; }
    .icon-btn.jina-ext:hover svg { color: var(--wt-p); }

    .seg {
      display: inline-flex; align-items: center; border-radius: .375rem;
      background: var(--wt-b300); padding: 2px; gap: 2px;
    }
    .seg-sm { padding: 1px; gap: 1px; border-radius: .25rem; }
    .seg-sm .seg-btn { padding: .1rem .35rem; font-size: 10px; border-radius: .2rem; }
    .seg-btn {
      border: 0; border-radius: .25rem; background: none; cursor: pointer;
      padding: .2rem .45rem; font: 600 11px ui-sans-serif, system-ui, sans-serif;
      color: ${mix('var(--wt-bc)', 70)}; transition: all .15s;
    }
    .seg-btn:hover { color: var(--wt-bc); }
    .seg-btn.on {
      background: var(--wt-b100); color: var(--wt-p);
      box-shadow: 0 1px 2px rgba(0,0,0,.08);
    }
    .sel-highlight {
      background: ${mix(P, 25)};
      color: inherit;
      border-radius: 2px;
      padding: 0 2px;
      border-bottom: 2px solid var(--wt-p);
    }

    /* Prose typography */
    .md-prose {
      font: 400 13px/1.65 ui-sans-serif, -apple-system, system-ui, sans-serif;
      color: var(--wt-bc); word-break: break-word;
    }
    .md-prose .md-h { color: var(--wt-bc); font-weight: 700; line-height: 1.25; margin: 1rem 0 .375rem; }
    .md-prose .md-h1 { font-size: 1.25rem; margin-top: 0; }
    .md-prose .md-h2 { font-size: 1.1rem; border-bottom: 1px solid var(--wt-b300); padding-bottom: .25rem; }
    .md-prose .md-h3 { font-size: .95rem; }
    .md-prose .md-h4, .md-prose .md-h5, .md-prose .md-h6 { font-size: .85rem; }
    .md-prose .md-p { margin: 0 0 .625rem; line-height: 1.6; }
    .md-prose .md-quote {
      margin: .625rem 0; padding: .375rem .625rem; border-left: 3px solid var(--wt-p);
      background: ${mix(P, 6)}; border-radius: 0 .375rem .375rem 0;
      font-style: italic; color: ${mix('var(--wt-bc)', 85)};
    }
    .md-prose .md-pre {
      margin: .625rem 0; padding: .5rem .625rem; border-radius: .375rem;
      background: var(--wt-b200); border: 1px solid var(--wt-b300);
      overflow-x: auto; font: 11px/1.45 ui-monospace, monospace;
    }
    .md-prose .md-code { font: inherit; }
    .md-prose .md-inline-code {
      font: 11px ui-monospace, monospace; padding: .125rem .25rem; border-radius: .25rem;
      background: var(--wt-b200); border: 1px solid var(--wt-b300);
    }
    .md-prose .md-link {
      color: var(--wt-p); text-decoration: underline; text-underline-offset: 2px;
    }
    .md-prose .md-img {
      max-width: 100%; height: auto; border-radius: .25rem; display: block; margin: .375rem 0;
    }
    .md-prose .md-ul { margin: .375rem 0 .625rem 1.125rem; padding: 0; }
    .md-prose .md-li { margin-bottom: .2rem; }
    .md-prose .md-li .md-ul { margin-block: .2rem 0; }
    .md-prose .md-hr { border: 0; border-top: 1px solid var(--wt-b300); margin: 1rem 0; }
    .md-prose .md-table-wrap { overflow-x: auto; margin: .625rem 0; }
    .md-prose .md-table {
      width: 100%; border-collapse: collapse; font-size: 12px;
      border: 1px solid var(--wt-b300);
    }
    .md-prose .md-table th, .md-prose .md-table td {
      border: 1px solid var(--wt-b300); padding: .3rem .5rem; text-align: left;
    }
    .md-prose .md-table th { background: var(--wt-b200); font-weight: 600; }
    .md-prose [data-tts-block] {
      transition: background-color .18s, box-shadow .18s;
      border-radius: .25rem;
    }
    .md-prose.tts-seekable [data-tts-block] { cursor: pointer; }
    .md-prose.tts-seekable [data-tts-block]:hover {
      background: ${mix(P, 7)};
    }
    .md-prose [data-tts-block].tts-active {
      background: ${mix(P, 14)};
      box-shadow: -3px 0 0 0 var(--wt-p);
      padding-left: .35rem;
      margin-left: -.35rem;
    }

    /* Page Copy Notice, Inline Sandbox Composer & Sandbox Units */
    .head-copy-notice {
      margin-top: .375rem; padding: .35rem .5rem; border-radius: .375rem;
      background: ${mix(P, 10)}; border: 1px solid ${mix(P, 28)};
      display: flex; align-items: center; justify-content: space-between;
      gap: .375rem; flex-wrap: wrap;
    }
    .head-copy-notice[hidden] { display: none !important; }
    .copy-notice-label, .paste-tag {
      display: inline-flex; align-items: center; gap: .3rem;
      font: 600 11px ui-sans-serif, system-ui, sans-serif; color: var(--wt-p);
    }
    .copy-notice-label svg, .paste-tag svg { width: 13px; height: 13px; flex: none; }
    .paste-meta {
      font: 500 10.5px ui-monospace, monospace; color: ${mix('var(--wt-bc)', 65)};
    }
    .copy-notice-actions, .paste-actions {
      display: inline-flex; align-items: center; gap: .25rem; margin-left: auto;
    }
    .paste-act-btn {
      background: var(--wt-b100); border: 1px solid ${mix(P, 30)};
      border-radius: .25rem; padding: .15rem .4rem; cursor: pointer;
      font: 600 10.5px ui-sans-serif, system-ui, sans-serif; color: var(--wt-bc);
      display: inline-flex; align-items: center; gap: .22rem; transition: all .15s;
    }
    .paste-act-btn.icon-only { padding: .2rem .3rem; }
    .paste-act-btn:hover { border-color: var(--wt-p); color: var(--wt-p); }
    .paste-act-btn.primary {
      background: var(--wt-p); color: var(--wt-pc); border-color: var(--wt-p);
    }
    .paste-act-btn svg { width: 11px; height: 11px; flex: none; }
    .paste-act-btn[hidden] { display: none; }

    .paste-composer {
      margin-bottom: .625rem; padding: .5rem; border-radius: .5rem;
      background: var(--wt-b200); border: 1px solid var(--wt-b300);
      display: flex; flex-direction: column; gap: .375rem;
    }
    .paste-composer[hidden] { display: none !important; }
    .sb-composer-row { display: flex; align-items: center; gap: .375rem; }
    .sb-compose-name {
      width: 100%; box-sizing: border-box; padding: .3rem .45rem;
      border-radius: .25rem; border: 1px solid var(--wt-b300);
      background: var(--wt-b100); color: var(--wt-bc);
      font: 600 11.5px ui-monospace, SFMono-Regular, Menlo, monospace; outline: none;
    }
    .sb-compose-name:focus { border-color: var(--wt-p); }
    .paste-input {
      width: 100%; min-height: 4.75rem; max-height: 11rem; resize: vertical;
      box-sizing: border-box; padding: .4rem .5rem; border-radius: .25rem;
      border: 1px solid var(--wt-b300); background: var(--wt-b100); color: var(--wt-bc);
      font: 12px/1.45 ui-monospace, SFMono-Regular, Menlo, monospace;
      outline: none;
    }
    .paste-input:focus { border-color: var(--wt-p); }
    .paste-composer-foot {
      display: flex; align-items: center; justify-content: space-between; gap: .5rem; flex-wrap: wrap;
    }
    .paste-hint {
      font: 10.5px ui-sans-serif, system-ui, sans-serif; color: ${mix('var(--wt-bc)', 55)};
    }
    .paste-composer-btns { display: inline-flex; align-items: center; gap: .35rem; margin-left: auto; }

    /* Sandbox Units */
    .sb-list { display: flex; flex-direction: column; gap: .625rem; }
    .sb-list[hidden], .sb-json-wrap[hidden] { display: none !important; }
    .sb-card {
      border: 1px solid var(--wt-b300); border-radius: .5rem;
      background: var(--wt-b100); overflow: hidden;
    }
    .sb-card-head {
      display: flex; align-items: center; gap: .35rem;
      padding: .35rem .5rem; background: var(--wt-b200);
      border-bottom: 1px solid var(--wt-b300);
    }
    .sb-idx {
      font: 700 10.5px ui-monospace, monospace; color: var(--wt-p);
      background: ${mix(P, 14)}; padding: .1rem .35rem;
      border-radius: .25rem; flex: none;
    }
    .sb-name-input {
      flex: 1; min-width: 60px; padding: .15rem .35rem;
      border-radius: .25rem; border: 1px solid transparent;
      background: transparent; color: var(--wt-bc);
      font: 600 12px ui-monospace, SFMono-Regular, Menlo, monospace;
      outline: none; transition: all .15s;
    }
    .sb-name-input:hover, .sb-name-input:focus {
      background: var(--wt-b100); border-color: ${mix(P, 45)};
    }
    .sb-card-acts {
      display: inline-flex; align-items: center; gap: .15rem;
      margin-left: auto; flex: none;
    }
    .sb-icon-btn {
      width: 24px; height: 24px; padding: 0; border-radius: .25rem;
      border: 1px solid transparent; background: none;
      color: ${mix('var(--wt-bc)', 65)};
      display: inline-flex; align-items: center; justify-content: center;
      cursor: pointer; transition: all .15s;
    }
    .sb-icon-btn:hover { background: var(--wt-b300); color: var(--wt-bc); }
    .sb-icon-btn.on {
      background: ${mix(P, 15)}; color: var(--wt-p); border-color: ${mix(P, 35)};
    }
    .sb-icon-btn.danger:hover {
      color: oklch(58% .2 25); background: oklch(92% .05 25);
    }
    .sb-icon-btn svg { width: 13px; height: 13px; }
    .sb-card-body { padding: .5rem .625rem; }
    .sb-card-foot {
      display: flex; align-items: center; justify-content: space-between;
      padding: .25rem .625rem; border-top: 1px dashed var(--wt-b300);
      font: 10px ui-monospace, monospace; color: ${mix('var(--wt-bc)', 55)};
      background: ${mix('var(--wt-b200)', 45)};
    }
    .sb-edit-wrap { display: flex; flex-direction: column; gap: .375rem; }
    .sb-edit-ta {
      width: 100%; min-height: 6.5rem; max-height: 16rem; resize: vertical;
      box-sizing: border-box; padding: .45rem .5rem; border-radius: .3rem;
      border: 1px solid var(--wt-b300); background: var(--wt-b100); color: var(--wt-bc);
      font: 12px/1.45 ui-monospace, SFMono-Regular, Menlo, monospace; outline: none;
    }
    .sb-edit-ta:focus { border-color: var(--wt-p); }
    .sb-crop-bar {
      display: flex; align-items: center; justify-content: space-between;
      gap: .35rem; flex-wrap: wrap;
    }
    .sb-crop-tools, .sb-crop-saves {
      display: inline-flex; align-items: center; gap: .25rem; flex-wrap: wrap;
    }
    .sb-empty {
      padding: 1.5rem 1rem; text-align: center;
      border: 1px dashed var(--wt-b300); border-radius: .5rem;
      background: ${mix('var(--wt-b200)', 45)};
      display: flex; flex-direction: column; align-items: center; gap: .5rem;
    }

    /* Viewport Image Snapshot Slide */
    .snap-stage {
      border: 1px solid var(--wt-b300); border-radius: .5rem;
      background:
        linear-gradient(45deg, var(--wt-b200) 25%, transparent 25%),
        linear-gradient(-45deg, var(--wt-b200) 25%, transparent 25%),
        linear-gradient(45deg, transparent 75%, var(--wt-b200) 75%),
        linear-gradient(-45deg, transparent 75%, var(--wt-b200) 75%);
      background-size: 16px 16px;
      background-position: 0 0, 0 8px, 8px -8px, -8px 0;
      background-color: var(--wt-b100);
      padding: .5rem; overflow: auto;
      display: flex; flex-direction: column; align-items: center; justify-content: center;
      min-height: 14rem;
    }
    .snap-img {
      display: block; max-width: 100%; height: auto;
      border-radius: .375rem; border: 1px solid var(--wt-b300);
      box-shadow: 0 6px 20px rgba(0, 0, 0, .14);
      cursor: zoom-in; background: #fff;
      transition: transform .15s;
    }
    .snap-img.zoom {
      max-width: none; cursor: zoom-out;
    }
    .snap-img[hidden] { display: none !important; }
    .snap-placeholder { margin: 0; }
    .snap-foot {
      margin-top: .5rem; padding: .35rem .5rem;
      border-radius: .375rem; background: var(--wt-b200);
      border: 1px solid var(--wt-b300);
      font: 11px/1.4 ui-sans-serif, system-ui, sans-serif;
      color: ${mix('var(--wt-bc)', 72)};
    }

    /* Read Aloud Transport & Customizer */
    .tts-panel {
      margin-top: .375rem; border-radius: .375rem;
      background: var(--wt-b200); border: 1px solid var(--wt-b300);
      overflow: hidden;
    }
    .tts-panel[hidden] { display: none !important; }
    .tts-bar {
      display: flex; align-items: center; gap: .25rem; padding: .3rem .45rem;
    }
    .tts-btn {
      width: 26px; height: 26px; padding: 0; border-radius: .3rem;
      border: 1px solid transparent; background: none; color: var(--wt-bc);
      display: inline-flex; align-items: center; justify-content: center;
      cursor: pointer; flex: none; transition: all .15s;
    }
    .tts-btn:hover:not(:disabled) { background: var(--wt-b300); }
    .tts-btn:disabled { opacity: .35; cursor: default; }
    .tts-btn.primary {
      background: var(--wt-p); color: var(--wt-pc);
    }
    .tts-btn.primary:hover:not(:disabled) { opacity: .92; }
    .tts-btn.on {
      background: ${mix(P, 15)}; color: var(--wt-p); border-color: ${mix(P, 35)};
    }
    .tts-btn svg { width: 14px; height: 14px; }
    .tts-status {
      font: 11px ui-monospace, monospace; color: ${mix('var(--wt-bc)', 75)};
      margin-left: .25rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
      flex: 1; min-width: 0;
    }
    .tts-rate-btn {
      background: var(--wt-b100); border: 1px solid var(--wt-b300);
      border-radius: .25rem; padding: .15rem .35rem; cursor: pointer;
      font: 600 10.5px ui-monospace, monospace; color: var(--wt-p); flex: none;
    }
    .tts-rate-btn:hover { border-color: var(--wt-p); }
    .tts-settings {
      border-top: 1px solid var(--wt-b300); padding: .45rem .55rem;
      background: var(--wt-b100); display: flex; flex-direction: column; gap: .4rem;
    }
    .tts-settings[hidden] { display: none !important; }
    .tts-cfg-row {
      display: flex; align-items: center; justify-content: space-between; gap: .5rem; flex-wrap: wrap;
    }
    .tts-cfg-label {
      font: 700 9.5px ui-monospace, monospace; text-transform: uppercase;
      letter-spacing: .05em; color: ${mix('var(--wt-bc)', 55)};
    }
    .tts-cfg-group {
      display: inline-flex; align-items: center; gap: .2rem; flex-wrap: wrap;
    }
    .tts-pill {
      border: 1px solid var(--wt-b300); background: var(--wt-b200);
      color: ${mix('var(--wt-bc)', 75)}; border-radius: .25rem;
      padding: .12rem .38rem; font: 600 10.5px ui-sans-serif, system-ui, sans-serif;
      cursor: pointer; transition: all .15s;
    }
    .tts-pill.on {
      background: ${mix(P, 15)}; color: var(--wt-p); border-color: ${mix(P, 45)};
    }
    .tts-voice-select {
      flex: 1; min-width: 140px; max-width: 240px; padding: .2rem .35rem;
      border-radius: .25rem; border: 1px solid var(--wt-b300);
      background: var(--wt-b200); color: var(--wt-bc);
      font: 11px ui-sans-serif, system-ui, sans-serif; outline: none;
    }

    .empty-paste-cta {
      margin-top: .5rem; display: inline-flex; align-items: center; gap: .35rem;
      padding: .35rem .65rem; border-radius: .375rem;
      border: 1px solid ${mix(P, 35)}; background: ${mix(P, 10)};
      color: var(--wt-p); font: 600 12px ui-sans-serif, system-ui, sans-serif;
      cursor: pointer;
    }
    .empty-paste-cta:hover { background: ${mix(P, 16)}; }
    .empty-paste-cta svg { width: 14px; height: 14px; }

    .slide-body {
      flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior-y: contain;
      padding: .5rem .75rem 1.5rem; box-sizing: border-box; width: 100%;
    }
    .slide-body-inner {
      width: 100%; min-width: 0;
    }

    /* Fullscreen Deck: centered readable width without card borders */
    .panel.fullscreen .head {
      padding: .625rem 1.25rem;
    }
    .panel.fullscreen .head-top {
      max-width: 52rem; width: 100%; margin-inline: auto;
    }
    .panel.fullscreen .head-menu {
      right: max(1.25rem, calc(50% - 26rem)); top: 3.3rem;
    }
    .panel.fullscreen .head-collect-banner,
    .panel.fullscreen .head-copy-notice,
    .panel.fullscreen .tts-panel {
      max-width: 52rem; width: 100%; margin-inline: auto; box-sizing: border-box;
    }
    .panel.fullscreen .slide-body {
      padding: 1.25rem 1.5rem 4rem;
    }
    .panel.fullscreen .slide-body-inner {
      max-width: 52rem; margin-inline: auto;
    }


    .link { display: flex; gap: .5rem; align-items: flex-start; width: 100%;
            padding: .375rem .25rem; background: none; border: 0;
            text-align: left; cursor: pointer; border-radius: .375rem; }
    .link:hover { background: var(--wt-b200); }
    .link .box { flex: none; width: 1rem; height: 1rem; margin-top: .125rem;
                 border: 1px solid ${mix('var(--wt-bc)', 35)}; border-radius: .25rem; }
    .link.on .box { background: var(--wt-p); border-color: var(--wt-p); }
    .link .box svg { width: 100%; height: 100%; color: var(--wt-b100); display: none; }
    .link.on .box svg { display: block; }
    .link i { font-style: normal; display: block; font-size: .8125rem; }
    .link u { display: block; font: 10px ui-monospace, monospace; text-decoration: none;
              color: ${mix('var(--wt-bc)', 50)};
              overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

    .shortcuts-list { display: flex; flex-direction: column; gap: .375rem; }
    .shortcut-row {
      display: flex; align-items: center; gap: .5rem; padding: .5rem .625rem; min-height: 44px;
      border: 1px solid var(--wt-b300); border-radius: .5rem;
      background: var(--wt-b100); color: var(--wt-bc); text-decoration: none;
      transition: background .15s, border-color .15s;
    }
    .shortcut-row:hover { background: var(--wt-b200); border-color: ${mix(P, 40)}; }
    .shortcut-row-icon {
      flex: none; width: 1.5rem; height: 1.5rem; border-radius: .375rem;
      display: inline-flex; align-items: center; justify-content: center;
      background: ${mix(P, 12)}; color: var(--wt-p);
    }
    .shortcut-row-icon svg { width: 13px; height: 13px; }
    .shortcut-row-body { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: .125rem; }
    .shortcut-row-label {
      font: 600 12.5px/1.3 ui-sans-serif, system-ui, sans-serif;
      color: var(--wt-bc); overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
    }
    .shortcut-row-note {
      font: 400 11px/1.35 ui-sans-serif, system-ui, sans-serif;
      color: ${mix('var(--wt-bc)', 60)}; word-break: break-word;
    }
    .shortcuts-error {
      margin: 0 0 .5rem; padding: .375rem .5rem; border-radius: .375rem;
      font: 11px/1.4 ui-sans-serif, system-ui, sans-serif;
      color: oklch(52% .18 30); background: oklch(55% .18 30 / 10%);
    }

    .text { font: 12px/1.5 ui-monospace, monospace; white-space: pre-wrap;
            overflow-wrap: break-word; color: ${mix('var(--wt-bc)', 85)}; }
    .html-code-wrap {
      font: 11.5px/1.55 ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      white-space: pre-wrap; word-break: break-word; overflow-wrap: break-word;
      margin: 0; padding: .375rem 0; color: ${mix('var(--wt-bc)', 85)};
    }
    .html-code-wrap[hidden] { display: none; }
    .tok-doc { color: oklch(60% .2 310); font-weight: 600; }
    .tok-tag { color: var(--wt-p); font-weight: 600; }
    .tok-attr { color: oklch(65% .18 195); }
    .tok-val { color: oklch(65% .18 140); }
    .tok-txt { color: var(--wt-bc); }
    .tok-com { color: ${mix('var(--wt-bc)', 50)}; font-style: italic; }
    .tok-inner { color: ${mix('var(--wt-bc)', 75)}; }

    .panel:not(.fullscreen) .foot { display: none !important; }
    .panel.fullscreen .foot {
      position: absolute; bottom: 1.25rem; left: 0; right: 0;
      display: flex; justify-content: center; align-items: center;
      background: none; border-top: 0; min-height: auto;
      padding: 0; pointer-events: none; z-index: 10;
    }
    .panel.fullscreen .foot-inner {
      width: auto; pointer-events: auto;
      background: ${mix('var(--wt-b100)', 85)};
      backdrop-filter: blur(10px);
      -webkit-backdrop-filter: blur(10px);
      border: 1px solid var(--wt-b300);
      border-radius: 9999px;
      padding: .25rem .625rem;
      box-shadow: 0 4px 16px rgba(0,0,0,.18);
      gap: 0;
    }

    .foot { border-top: 1px solid var(--wt-b300);
            padding: .5rem .75rem;
            display: flex; flex: none;
            background: var(--wt-b100); min-height: 3.5rem; box-sizing: border-box; }
    .foot-inner { display: flex; gap: .375rem; align-items: center; width: 100%; }

    .pager { display: flex; align-items: center; justify-content: center;
             gap: 2px; flex: none; }
    .dot { width: 18px; height: 18px; padding: 0; background: none; border: 0;
           display: flex; align-items: center; justify-content: center;
           cursor: pointer; border-radius: 9999px; }
    .dot::before { content: ''; display: block; width: 5px; height: 5px;
                   border-radius: 9999px; background: ${mix('var(--wt-bc)', 25)};
                   transition: all .2s; }
    .dot:hover::before { background: ${mix('var(--wt-bc)', 45)}; transform: scale(1.2); }
    .dot.on::before { width: 14px; background: var(--wt-p); }

    /* Full-width borderless quick-links dock pinned along the bottom of drawer mode. */
    .dock {
      flex: none;
      display: flex;
      align-items: center;
      justify-content: space-between;
      overflow-x: auto;
      scrollbar-width: none;
      border-top: 1px solid var(--wt-b300);
      background: var(--wt-b100);
      padding: .3rem .35rem max(.34rem, env(safe-area-inset-bottom, 0px)) .35rem;
      box-sizing: border-box;
    }
    .dock::-webkit-scrollbar { display: none; }
    .panel.fullscreen .dock, .panel.fullscreen [data-wt-allowances] { display: none !important; }
    @media (max-width: 345px) {
      .dock .dock-link span { font-size: 9px; letter-spacing: 0; }
    }
    /* Propositions slide (GitHub document context) */
    .props-head {
      display: flex; align-items: center; justify-content: space-between; gap: .4rem;
      padding-bottom: .45rem; border-bottom: 1px solid var(--wt-b300); margin-bottom: .55rem;
    }
    .props-path {
      font: 500 11px/1.3 ui-monospace, SFMono-Regular, Menlo, monospace;
      color: ${mix('var(--wt-bc)', 72)}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
      flex: 1 1 auto; min-width: 0;
    }
    .props-head-actions {
      display: inline-flex; align-items: center; gap: .2rem; flex: none;
    }
    .props-card {
      border: 1px solid var(--wt-b300); border-radius: .55rem; background: var(--wt-b100);
      padding: .6rem .65rem; margin-bottom: .5rem;
    }
    .props-card-top {
      display: flex; align-items: flex-start; gap: .38rem; margin-bottom: .28rem;
    }
    .props-animal { font-size: 14px; line-height: 1.35; flex: none; }
    .props-title {
      font: 600 12.5px/1.35 ui-sans-serif, system-ui, sans-serif; color: var(--wt-bc); flex: 1; min-width: 0;
    }
    .props-summary {
      font: 400 11.5px/1.4 ui-sans-serif, system-ui, sans-serif; color: ${mix('var(--wt-bc)', 70)};
      margin: 0 0 .45rem; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
    }
    .props-actions {
      display: flex; align-items: center; justify-content: space-between; gap: .4rem;
      padding-top: .4rem; border-top: 1px solid ${mix('var(--wt-b300)', 75)};
    }
    .props-meta-quiet {
      font: 500 11px/1 ui-sans-serif, system-ui, sans-serif; color: ${mix('var(--wt-bc)', 55)};
      white-space: nowrap;
    }
    .props-icon-row {
      display: inline-flex; align-items: center; gap: .2rem; flex: none;
    }
    .props-icon-btn {
      width: 28px; height: 28px; padding: 0; border-radius: .4rem;
      display: inline-flex; align-items: center; justify-content: center;
      border: 1px solid transparent; background: transparent;
      color: ${mix('var(--wt-bc)', 70)}; text-decoration: none; cursor: pointer;
      transition: background-color .15s, border-color .15s, color .15s; flex: none;
    }
    .props-icon-btn:hover, .props-icon-btn:focus-visible {
      background: var(--wt-b200); border-color: var(--wt-b300); color: var(--wt-bc); outline: none;
    }
    .props-icon-btn.accent {
      background: ${mix(P, 12)}; border-color: ${mix(P, 26)}; color: var(--wt-p);
    }
    .props-icon-btn.accent:hover, .props-icon-btn.accent:focus-visible {
      background: ${mix(P, 20)}; border-color: ${mix(P, 42)}; color: var(--wt-p);
    }
    .props-icon-btn.active {
      background: #fef3c7; border-color: #f59e0b; color: #92400e;
    }
    .props-icon-btn.active:hover, .props-icon-btn.active:focus-visible {
      background: #fde68a; border-color: #d97706; color: #78350f;
    }
    .props-icon-btn.spin svg { animation: wt-props-spin .85s linear infinite; }
    .props-icon-btn svg { width: 15px; height: 15px; display: block; flex: none; }
    @keyframes wt-props-spin { to { transform: rotate(360deg); } }
    .props-btn {
      display: inline-flex; align-items: center; gap: .28rem;
      padding: .3rem .55rem; border-radius: .4rem; text-decoration: none; cursor: pointer;
      font: 600 11px/1.2 ui-sans-serif, system-ui, sans-serif;
      border: 1px solid var(--wt-b300); background: var(--wt-b200); color: var(--wt-bc);
      transition: background .15s, border-color .15s;
    }
    .props-btn:hover { border-color: ${mix(P, 50)}; color: var(--wt-p); }
    .props-btn.primary { background: var(--wt-p); color: #fff; border-color: var(--wt-p); }
    .props-btn.primary:hover { opacity: .92; color: #fff; }
    .props-cta-row {
      display: flex; flex-wrap: wrap; gap: .3rem; margin-bottom: .5rem;
    }
    .props-setup {
      border: 1px dashed var(--wt-b300); border-radius: .55rem; padding: .75rem;
      background: var(--wt-b200); display: flex; flex-direction: column; gap: .45rem;
    }
    .props-setup-text { margin: 0; font-size: 12px; }
    .props-setup-title { margin: 0; font-size: 12px; font-weight: 600; }
    .props-setup-sub { margin: 0; font-size: 11.5px; opacity: .75; }
    .props-cta-tight { margin: 0; }
    .props-token-input {
      width: 100%; box-sizing: border-box; padding: .35rem .5rem;
      border-radius: .35rem; border: 1px solid var(--wt-b300); background: var(--wt-b100);
      font: 11.5px ui-monospace, monospace; color: var(--wt-bc);
    }
    .dock-link {
      display: inline-flex;
      flex: 1 0 auto;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 3px;
      padding: .24rem 1px;
      border-radius: .45rem;
      background: transparent;
      color: var(--wt-bc);
      text-decoration: none;
      cursor: pointer;
      transition: background-color .15s;
      box-sizing: border-box;
    }
    .dock-link:hover, .dock-link:focus-visible { background: var(--wt-b200); outline: none; }
    .dock-link:focus-visible { box-shadow: inset 0 0 0 1px ${mix(P, 55)}; }
    .dock-link svg { width: 20px; height: 20px; flex: none; display: block; }
    .dock-link span {
      font: 600 9.5px/1 ui-sans-serif, -apple-system, system-ui, sans-serif;
      letter-spacing: .01em;
      color: ${mix('var(--wt-bc)', 78)};
      white-space: nowrap;
    }
    .dock-link.is-unset { opacity: .68; }
    @media (pointer: coarse) {
      .dock-link { min-height: 42px; }
    }
  `);
  root.adoptedStyleSheets = [sheet];

  const DOCK_MARK = {
    webTools: '<svg viewBox="4.5 4.5 23 23" fill="#2563eb" aria-hidden="true"><path d="M10.5 6.474 H14.6 V11.723 A4.5 4.5 0 0 0 14.6 20.277 V25.526 H10.5 L5 16 Z M17.4 6.474 H21.5 L27 16 L21.5 25.526 H17.4 V20.277 A4.5 4.5 0 0 0 17.4 11.723 Z"/></svg>',
    bridge: '<svg viewBox="0 0 24 24" fill="#0f766e" aria-hidden="true"><path d="M5 3.5 H19 A2.5 2.5 0 0 1 21.5 6 V19.5 A1 1 0 0 1 20.5 20.5 H17 V13.5 A5 5 0 0 0 7 13.5 V20.5 H3.5 A1 1 0 0 1 2.5 19.5 V6 A2.5 2.5 0 0 1 5 3.5 Z"/></svg>',
    antigravity: '<svg viewBox="0 0 24 24" aria-hidden="true"><defs><clipPath id="wt-ag-clip"><path d="M12 2.2C14.5 2.2 15.9 5.3 17.1 10.6C18.1 15.1 19.6 18.2 21.2 20.0C21.9 20.8 21.3 21.8 20.2 21.8C18.6 21.8 17.1 20.3 15.7 17.7C14.6 15.6 13.5 13.8 12 13.8C10.5 13.8 9.4 15.6 8.3 17.7C6.9 20.3 5.4 21.8 3.8 21.8C2.7 21.8 2.1 20.8 2.8 20.0C4.4 18.2 5.9 15.1 6.9 10.6C8.1 5.3 9.5 2.2 12 2.2Z"/></clipPath><linearGradient id="wt-ag-blue" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#3b82f6"/><stop offset="100%" stop-color="#1d75ff"/></linearGradient><radialGradient id="wt-ag-green" cx="28%" cy="34%" r="45%"><stop offset="0%" stop-color="#57c84d"/><stop offset="55%" stop-color="#34a853" stop-opacity=".85"/><stop offset="100%" stop-color="#34a853" stop-opacity="0"/></radialGradient><radialGradient id="wt-ag-red" cx="70%" cy="30%" r="44%"><stop offset="0%" stop-color="#ee4b3f"/><stop offset="55%" stop-color="#ea4335" stop-opacity=".85"/><stop offset="100%" stop-color="#ea4335" stop-opacity="0"/></radialGradient><radialGradient id="wt-ag-gold" cx="47%" cy="13%" r="32%"><stop offset="0%" stop-color="#ffbe0b"/><stop offset="55%" stop-color="#f59e0b" stop-opacity=".85"/><stop offset="100%" stop-color="#f59e0b" stop-opacity="0"/></radialGradient></defs><g clip-path="url(#wt-ag-clip)"><rect width="24" height="24" fill="url(#wt-ag-blue)"/><rect width="24" height="24" fill="url(#wt-ag-green)"/><rect width="24" height="24" fill="url(#wt-ag-red)"/><rect width="24" height="24" fill="url(#wt-ag-gold)"/></g></svg>',
    claude: '<svg viewBox="0 0 24 24" stroke="#d97757" stroke-width="2.2" stroke-linecap="round" fill="none" aria-hidden="true"><path d="M12,12 L12.0,1.6 M12,12 L17.62,3.25 M12,12 L21.46,7.68 M12,12 L22.29,13.48 M12,12 L19.86,18.81 M12,12 L14.93,21.98 M12,12 L9.07,21.98 M12,12 L4.14,18.81 M12,12 L1.71,13.48 M12,12 L2.54,7.68 M12,12 L6.38,3.25"/></svg>',
    codex: '<svg viewBox="0 0 24 24" stroke="#10a37f" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" fill="none" aria-hidden="true"><path d="M14.58,4.09 A4.59,4.59 0 0,0 6.32,6.84 L6.32,11.88 L12.00,15.16 M20.14,10.28 A4.59,4.59 0 0,0 13.63,4.51 L9.26,7.03 L9.26,13.58 M17.56,18.19 A4.59,4.59 0 0,0 19.31,9.66 L14.94,7.14 L9.26,10.42 M9.42,19.91 A4.59,4.59 0 0,0 17.68,17.16 L17.68,12.12 L12.00,8.84 M3.86,13.72 A4.59,4.59 0 0,0 10.37,19.49 L14.74,16.97 L14.74,10.42 M6.44,5.81 A4.59,4.59 0 0,0 4.69,14.34 L9.06,16.86 L14.74,13.58"/></svg>',
    gemini: '<svg viewBox="0 0 24 24" stroke="#1a73e8" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" fill="none" aria-hidden="true"><path d="M12,2 C12,8.5 15.5,12 22,12 C15.5,12 12,15.5 12,22 C12,15.5 8.5,12 2,12 C8.5,12 12,8.5 12,2 Z"/></svg>',
  };

  const svg = d => `<svg viewBox="0 0 256 256" fill="currentColor"><path d="${d}"/></svg>`;
  const ICON = {
    caretLeft: 'M165.66,202.34a8,8,0,0,1-11.32,11.32l-80-80a8,8,0,0,1,0-11.32l80-80a8,8,0,0,1,11.32,11.32L91.31,128Z',
    caretRight: 'M181.66,133.66l-80,80a8,8,0,0,1-11.32-11.32L164.69,128,90.34,53.66a8,8,0,0,1,11.32-11.32l80,80A8,8,0,0,1,181.66,133.66Z',
    caretDown: 'M213.66,101.66l-80,80a8,8,0,0,1-11.32,0l-80-80A8,8,0,0,1,53.66,90.34L128,164.69l74.34-74.35a8,8,0,0,1,11.32,11.32Z',
    dotsThree: 'M140,128a12,12,0,1,1-12-12A12,12,0,0,1,140,128Zm56-12a12,12,0,1,0,12,12A12,12,0,0,0,196,116ZM60,116a12,12,0,1,0,12,12A12,12,0,0,0,60,116Z',
    plus: 'M224,128a8,8,0,0,1-8,8H136v80a8,8,0,0,1-16,0V136H40a8,8,0,0,1,0-16h80V40a8,8,0,0,1,16,0v80h80A8,8,0,0,1,224,128Z',
    arrowUUpLeft: 'M232,144a64.07,64.07,0,0,1-64,64H80a8,8,0,0,1,0-16h88a48,48,0,0,0,0-96H51.31l34.35,34.34a8,8,0,0,1-11.32,11.32l-48-48a8,8,0,0,1,0-11.32l48-48A8,8,0,0,1,85.66,45.66L51.31,80H168A64.07,64.07,0,0,1,232,144Z',
    lock: 'M208,80H176V56a48,48,0,0,0-96,0V80H48A16,16,0,0,0,32,96V208a16,16,0,0,0,16,16H208a16,16,0,0,0,16-16V96A16,16,0,0,0,208,80ZM96,56a32,32,0,0,1,64,0V80H96ZM208,208H48V96H208V208Zm-68-56a12,12,0,1,1-12-12A12,12,0,0,1,140,152Z',
    trash: 'M216,48H176V40a24,24,0,0,0-24-24H104A24,24,0,0,0,80,40v8H40a8,8,0,0,0,0,16h8V208a16,16,0,0,0,16,16H192a16,16,0,0,0,16-16V64h8a8,8,0,0,0,0-16ZM96,40a8,8,0,0,1,8-8h48a8,8,0,0,1,8,8v8H96Zm96,168H64V64H192ZM112,104v64a8,8,0,0,1-16,0V104a8,8,0,0,1,16,0Zm48,0v64a8,8,0,0,1-16,0V104a8,8,0,0,1,16,0Z',
    scissors: 'M157.73,113.13A8,8,0,0,1,160,125.6l-19.89,14.4L236.7,210a8,8,0,1,1-9.4,12.94L126.43,149.7l-23.3,16.86a36,36,0,1,1-13-11.42l22.69-16.43L90.15,122.28a36,36,0,1,1,13-11.42l23.3,16.86,21.88-15.84A8,8,0,0,1,157.73,113.13ZM60,196a20,20,0,1,0-20-20A20,20,0,0,0,60,196ZM60,100a20,20,0,1,0-20-20A20,20,0,0,0,60,100Zm167.3-67a8,8,0,0,0-11.17-1.87l-69.08,50a8,8,0,1,0,9.39,12.95l69.09-50A8,8,0,0,0,227.3,33Z',
    tag: 'M243.31,136,144,36.69A15.86,15.86,0,0,0,132.69,32H40a8,8,0,0,0-8,8v92.69A15.86,15.86,0,0,0,36.69,144L136,243.31a16,16,0,0,0,22.63,0l84.68-84.68a16,16,0,0,0,0-22.63Zm-96,96L48,132.69V48h84.69L232,147.31ZM96,84A12,12,0,1,1,84,72,12,12,0,0,1,96,84Z',
    sidebar: 'M216,40H40A16,16,0,0,0,24,56V200a16,16,0,0,0,16,16H216a16,16,0,0,0,16-16V56A16,16,0,0,0,216,40ZM40,56H80V200H40ZM216,200H96V56H216V200Z',
    cardsThree: 'M208,88H48a16,16,0,0,0-16,16v96a16,16,0,0,0,16,16H208a16,16,0,0,0,16-16V104A16,16,0,0,0,208,88Zm0,112H48V104H208v96ZM48,64a8,8,0,0,1,8-8H200a8,8,0,0,1,0,16H56A8,8,0,0,1,48,64ZM64,32a8,8,0,0,1,8-8H184a8,8,0,0,1,0,16H72A8,8,0,0,1,64,32Z',
    copy: 'M216,32H88a8,8,0,0,0-8,8V80H40a8,8,0,0,0-8,8V216a8,8,0,0,0,8,8H168a8,8,0,0,0,8-8V176h40a8,8,0,0,0,8-8V40A8,8,0,0,0,216,32ZM160,208H48V96H160Zm48-48H176V88a8,8,0,0,0-8-8H96V48H208Z',
    clipboardText: 'M200,32H163.74a47.92,47.92,0,0,0-71.48,0H56A16,16,0,0,0,40,48V216a16,16,0,0,0,16,16H200a16,16,0,0,0,16-16V48A16,16,0,0,0,200,32Zm-72,0a32,32,0,0,1,32,32H96A32,32,0,0,1,128,32Zm72,184H56V48H82.75A47.93,47.93,0,0,0,80,64v8a8,8,0,0,0,8,8h80a8,8,0,0,0,8-8V64a47.93,47.93,0,0,0-2.75-16H200ZM160,128a8,8,0,0,1-8,8H104a8,8,0,0,1,0-16h48A8,8,0,0,1,160,128Zm0,32a8,8,0,0,1-8,8H104a8,8,0,0,1,0-16h48A8,8,0,0,1,160,160Z',
    speakerHigh: 'M155.51,24.81a8,8,0,0,0-8.42.88L77.25,80H32A16,16,0,0,0,16,96v64a16,16,0,0,0,16,16H77.25l69.84,54.31A8,8,0,0,0,160,224V32A8,8,0,0,0,155.51,24.81ZM32,96H72v64H32ZM144,207.64,88,164.09V91.91l56-43.55Zm54-106.08a40,40,0,0,1,0,52.88,8,8,0,0,1-12-10.58,24,24,0,0,0,0-31.72,8,8,0,0,1,12-10.58ZM248,128a79.9,79.9,0,0,1-20.37,53.34,8,8,0,0,1-11.92-10.67,64,64,0,0,0,0-85.33,8,8,0,1,1,11.92-10.67A79.83,79.83,0,0,1,248,128Z',
    play: 'M232.4,114.49,88.32,26.35a16,16,0,0,0-16.2-.3A15.86,15.86,0,0,0,64,39.87V216.13A15.94,15.94,0,0,0,80,232a16.07,16.07,0,0,0,8.36-2.35L232.4,141.51a15.81,15.81,0,0,0,0-27ZM80,215.94V40l143.83,88Z',
    pause: 'M200,32H160a16,16,0,0,0-16,16V208a16,16,0,0,0,16,16h40a16,16,0,0,0,16-16V48A16,16,0,0,0,200,32Zm0,176H160V48h40ZM96,32H56A16,16,0,0,0,40,48V208a16,16,0,0,0,16,16H96a16,16,0,0,0,16-16V48A16,16,0,0,0,96,32Zm0,176H56V48H96Z',
    stop: 'M200,40H56A16,16,0,0,0,40,56V200a16,16,0,0,0,16,16H200a16,16,0,0,0,16-16V56A16,16,0,0,0,200,40Zm0,160H56V56H200V200Z',
    sliders: 'M40,88H73a32,32,0,0,0,62,0h81a8,8,0,0,0,0-16H135a32,32,0,0,0-62,0H40a8,8,0,0,0,0,16Zm64-24A16,16,0,1,1,88,80,16,16,0,0,1,104,64ZM216,168H199a32,32,0,0,0-62,0H40a8,8,0,0,0,0,16h97a32,32,0,0,0,62,0h17a8,8,0,0,0,0-16Zm-48,24a16,16,0,1,1,16-16A16,16,0,0,1,168,192Z',
    x: 'M205.66,194.34a8,8,0,0,1-11.32,11.32L128,139.31,61.66,205.66a8,8,0,0,1-11.32-11.32L116.69,128,50.34,61.66A8,8,0,0,1,61.66,50.34L128,116.69l66.34-66.35a8,8,0,0,1,11.32,11.32L139.31,128Z',
    note: 'M229.66,58.34l-32-32a8,8,0,0,0-11.32,0l-96,96A8,8,0,0,0,88,128v32a8,8,0,0,0,8,8h32a8,8,0,0,0,5.66-2.34l96-96A8,8,0,0,0,229.66,58.34ZM124.69,152H104V131.31l64-64L188.69,88ZM200,76.69,179.31,56,192,43.31,212.69,64ZM224,128v80a16,16,0,0,1-16,16H48a16,16,0,0,1-16-16V48A16,16,0,0,1,48,32h80a8,8,0,0,1,0,16H48V208H208V128a8,8,0,0,1,16,0Z',
    link: 'M240,88.23a54.43,54.43,0,0,1-16,37L189.25,160a54.27,54.27,0,0,1-38.63,16h-.05A54.63,54.63,0,0,1,96,119.84a8,8,0,0,1,16,.45A38.62,38.62,0,0,0,150.58,160h0a38.39,38.39,0,0,0,27.31-11.31l34.75-34.75a38.63,38.63,0,0,0-54.63-54.63l-11,11A8,8,0,0,1,135.7,59l11-11A54.65,54.65,0,0,1,224,48,54.86,54.86,0,0,1,240,88.23ZM109,185.66l-11,11A38.41,38.41,0,0,1,70.6,208h0a38.63,38.63,0,0,1-27.29-65.94L78,107.31A38.63,38.63,0,0,1,144,135.71a8,8,0,0,0,16,.45A54.86,54.86,0,0,0,144,96a54.65,54.65,0,0,0-77.27,0L32,130.75A54.62,54.62,0,0,0,70.56,224h0a54.28,54.28,0,0,0,38.64-16l11-11A8,8,0,0,0,109,185.66Z',
    tree: 'M160,112h48a16,16,0,0,0,16-16V48a16,16,0,0,0-16-16H160a16,16,0,0,0-16,16V64H128a24,24,0,0,0-24,24v32H72v-8A16,16,0,0,0,56,96H24A16,16,0,0,0,8,112v32a16,16,0,0,0,16,16H56a16,16,0,0,0,16-16v-8h32v32a24,24,0,0,0,24,24h16v16a16,16,0,0,0,16,16h48a16,16,0,0,0,16-16V160a16,16,0,0,0-16-16H160a16,16,0,0,0-16,16v16H128a8,8,0,0,1-8-8V88a8,8,0,0,1,8-8h16V96A16,16,0,0,0,160,112ZM56,144H24V112H56v32Zm104,16h48v48H160Zm0-112h48V96H160Z',
    out: 'M224,104a8,8,0,0,1-16,0V59.32l-66.33,66.34a8,8,0,0,1-11.32-11.32L196.68,48H152a8,8,0,0,1,0-16h64a8,8,0,0,1,8,8Zm-40,24a8,8,0,0,0-8,8v72H48V80h72a8,8,0,0,0,0-16H48A16,16,0,0,0,32,80V208a16,16,0,0,0,16,16H176a16,16,0,0,0,16-16V136A8,8,0,0,0,184,128Z',
    hide: 'M53.92,34.62A8,8,0,1,0,42.08,45.38L61.32,66.55C25,88.84,9.38,123.2,8.69,124.76a8,8,0,0,0,0,6.5c.35.79,8.82,19.57,27.65,38.4C61.43,194.74,93.12,208,128,208a127.11,127.11,0,0,0,52.07-10.83l22,24.21a8,8,0,1,0,11.84-10.76Zm47.33,75.84,41.67,45.85a32,32,0,0,1-41.67-45.85ZM128,192c-30.78,0-57.67-11.19-79.93-33.25A133.16,133.16,0,0,1,25,128c4.69-8.79,19.66-33.39,47.35-49.38l18,19.75a48,48,0,0,0,63.66,70l14.73,16.2A112,112,0,0,1,128,192Zm6-95.43a8,8,0,0,1,3-15.72,48.16,48.16,0,0,1,38.77,42.64,8,8,0,0,1-7.22,8.71,6.39,6.39,0,0,1-.75,0,8,8,0,0,1-8-7.26A32.09,32.09,0,0,0,134,96.57Zm113.28,34.69c-.42.94-10.55,23.37-33.36,43.8a8,8,0,1,1-10.67-11.92A132.77,132.77,0,0,0,231.05,128a133.15,133.15,0,0,0-23.12-30.77C185.67,75.19,158.78,64,128,64a118.37,118.37,0,0,0-19.36,1.57A8,8,0,1,1,106,49.79,134,134,0,0,1,128,48c34.88,0,66.57,13.26,91.66,38.35,18.83,18.83,27.3,37.62,27.65,38.41A8,8,0,0,1,247.31,131.26Z',
    refresh: 'M224,48V96a8,8,0,0,1-8,8H168a8,8,0,0,1,0-16h28.69L182.06,73.37a79.56,79.56,0,0,0-56.13-23.43h-.45A79.52,79.52,0,0,0,69.59,72.71,8,8,0,0,1,58.41,61.27a96,96,0,0,1,135,.79L208,76.69V48a8,8,0,0,1,16,0ZM186.41,183.29a80,80,0,0,1-112.47-.66L59.31,168H88a8,8,0,0,0,0-16H40a8,8,0,0,0-8,8v48a8,8,0,0,0,16,0V179.31l14.63,14.63A95.43,95.43,0,0,0,130,222.06h.53a95.36,95.36,0,0,0,67.07-27.33,8,8,0,0,0-11.18-11.44Z',
    check: 'M232.49,80.49l-128,128a12,12,0,0,1-17,0l-56-56a12,12,0,1,1,17-17L96,183,215.51,63.51a12,12,0,0,1,17,17Z',
    code: 'M69.66,154.34a8,8,0,0,1-11.32,11.32l-40-40a8,8,0,0,1,0-11.32l40-40a8,8,0,0,1,11.32,11.32L35.31,120Zm152-40a8,8,0,0,0-11.32-11.32l-40,40a8,8,0,0,0,0,11.32l40,40a8,8,0,0,0,11.32-11.32L180.69,120ZM101.44,213.6l56-176a8,8,0,0,0-15.28-4.8l-56,176a8,8,0,1,0,15.28,4.8Z',
    jina: 'M216,40H40A16,16,0,0,0,24,56V200a16,16,0,0,0,16,16H216a16,16,0,0,0,16-16V56A16,16,0,0,0,216,40ZM192,152H64a8,8,0,0,1,0-16H192a8,8,0,0,1,0,16Zm0-32H64a8,8,0,0,1,0-16H192a8,8,0,0,1,0,16Zm0-32H64a8,8,0,0,1,0-16H192a8,8,0,0,1,0,16Z',
    expand: 'M208,40H160a8,8,0,0,0,0,16h28.69L141.34,103.34a8,8,0,0,0,11.32,11.32L200,67.31V96a8,8,0,0,0,16,0V48A8,8,0,0,0,208,40ZM103.34,141.34,56,188.69V160a8,8,0,0,0-16,0v48a8,8,0,0,0,8,8H96a8,8,0,0,0,0-16H67.31l47.35-47.34a8,8,0,0,0-11.32-11.32Z',
    collapse: 'M205.66,106.34a8,8,0,0,0,2.34-5.66V56a8,8,0,0,0-16,0V84.69L144.66,37.34a8,8,0,0,0-11.32,11.32L180.69,96H152a8,8,0,0,0,0,16h48A8,8,0,0,0,205.66,106.34ZM104,144H56a8,8,0,0,0,0,16H84.69L37.34,207.34a8,8,0,0,0,11.32,11.32L96,171.31V200a8,8,0,0,0,16,0V152A8,8,0,0,0,104,144Z',
    info: 'M128,24A104,104,0,1,0,232,128,104.11,104.11,0,0,0,128,24Zm0,192a88,88,0,1,1,88-88A88.1,88.1,0,0,1,128,216Zm16-40a8,8,0,0,1-8,8,16,16,0,0,1-16-16V128a8,8,0,0,1,0-16,16,16,0,0,1,16,16v40A8,8,0,0,1,144,176ZM112,84a12,12,0,1,1,12,12A12,12,0,0,1,112,84Z',
    textT: 'M208,56V88a8,8,0,0,1-16,0V64H136V192h20a8,8,0,0,1,0,16H100a8,8,0,0,1,0-16h20V64H64V88a8,8,0,0,1-16,0V56a8,8,0,0,1,8-8H200A8,8,0,0,1,208,56Z',
    eye: 'M247.31,124.76c-.35-.79-8.82-19.58-27.65-38.41C194.57,61.26,162.88,48,128,48S61.43,61.26,36.34,86.35C17.51,105.18,9,124,8.69,124.76a8,8,0,0,0,0,6.5c.35.79,8.82,19.57,27.65,38.4C61.43,194.74,93.12,208,128,208s66.57-13.26,91.66-38.34c18.83-18.83,27.3-37.61,27.65-38.4A8,8,0,0,0,247.31,124.76ZM128,192c-30.78,0-57.67-11.19-79.93-33.25A133.47,133.47,0,0,1,25,128,133.33,133.33,0,0,1,48.07,97.25C70.33,75.19,97.22,64,128,64s57.67,11.19,79.93,33.25A133.46,133.46,0,0,1,231.05,128C223.84,141.46,192.43,192,128,192Zm0-112a48,48,0,1,0,48,48A48.05,48.05,0,0,0,128,80Zm0,80a32,32,0,1,1,32-32A32,32,0,0,1,128,160Z',
    cursor: 'M216.42,106.15l-144-80a16,16,0,0,0-23.7,17.47l32,144a16,16,0,0,0,29.74,2.94L134.61,142l48.69,48.69a8,8,0,0,0,11.31-11.31L145.92,130.7l48.58-24.15A16,16,0,0,0,216.42,106.15Z',
    tray: 'M224,128v80a16,16,0,0,1-16,16H48a16,16,0,0,1-16-16V128a16,16,0,0,1,16-16H80a8,8,0,0,1,0,16H48v80H208V128H176a8,8,0,0,1,0-16h32A16,16,0,0,1,224,128Zm-90.34,2.34a8,8,0,0,0,11.32,0l32-32a8,8,0,0,0-11.32-11.32L136,112.69V40a8,8,0,0,0-16,0v72.69L90.34,87a8,8,0,0,0-11.32,11.32Z',
    camera: 'M208,56H180.28L166.65,35.56A8,8,0,0,0,160,32H96a8,8,0,0,0-6.65,3.56L75.71,56H48A24,24,0,0,0,24,80V192a24,24,0,0,0,24,24H208a24,24,0,0,0,24-24V80A24,24,0,0,0,208,56Zm8,136a8,8,0,0,1-8,8H48a8,8,0,0,1-8-8V80a8,8,0,0,1,8-8H80a8,8,0,0,0,6.66-3.56L100.28,48h55.43l13.63,20.44A8,8,0,0,0,176,72h32a8,8,0,0,1,8,8ZM128,88a44,44,0,1,0,44,44A44.05,44.05,0,0,0,128,88Zm0,72a28,28,0,1,1,28-28A28,28,0,0,1,128,160Z',
  };

  const layer = document.createElement('div');
  layer.className = 'layer';
  layer.innerHTML = `
    <div class="backdrop" hidden></div>
    <div class="panel">
      <div class="head">
        <div class="head-top">
          <button class="icon-btn return-btn" aria-label="Return to Drawer" title="Return to Drawer" hidden>${svg(ICON.caretLeft)}</button>
          <div class="plaque">${svg(ICON.sidebar)}</div>
          <div class="head-titles">
            <h1 class="head-title"><span class="title-text"></span></h1>
            <p class="head-sub" title="Tap to check for updates"><span class="head-sub-host"></span><span class="head-sub-build"></span></p>
          </div>
          <div class="head-actions">
            <div class="head-tools" hidden>
              <div class="seg" role="group" aria-label="Markdown mode">
                <button type="button" class="seg-btn on" data-md-engine="local">Local</button>
                <button type="button" class="seg-btn" data-md-engine="text">Text</button>
                <button type="button" class="seg-btn" data-md-engine="jina" title="Sends this address to r.jina.ai">Jina</button>
              </div>
              <button type="button" class="tool-btn md-scope-btn" data-md-scope aria-pressed="false" title="Scope: Auto article (tap for full page)">Full</button>
              <button type="button" class="icon-btn md-view-toggle on" aria-label="Toggle preview" title="Preview mode (click for raw Markdown)">${svg(ICON.eye)}</button>
              <a class="icon-btn jina-ext" target="_blank" rel="noopener" aria-label="Open in Jina Reader" title="Open in Jina Reader" hidden>${svg(ICON.out)}</a>
            </div>
            <button type="button" class="icon-btn paste-head-btn" aria-label="Paste into Sandbox" title="Paste into Sandbox">${svg(ICON.clipboardText)}</button>
            <button type="button" class="icon-btn tts-head-btn" aria-label="Read aloud" title="Read aloud">${svg(ICON.speakerHigh)}</button>
            <button type="button" class="icon-btn copy-btn" aria-label="Copy current slide" title="Copy">${svg(ICON.copy)}</button>
            <button type="button" class="icon-btn expand-btn" aria-label="Full Swipe Deck" title="Full Swipe Deck">${svg(ICON.cardsThree)}</button>
            <button type="button" class="icon-btn more-btn" aria-label="More options" aria-expanded="false" title="More options">${svg(ICON.dotsThree)}<span class="more-dot" hidden></span></button>
            <div class="pill font-mono tabular-nums"><span class="cur-slide">1</span><span class="pill-sep">/</span><span class="total-slides">6</span></div>
          </div>
        </div>
        <div class="head-menu" hidden>
          <button type="button" class="head-menu-row btn-recapture">
            <span class="head-menu-icon">${svg(ICON.refresh)}</span>
            <span class="head-menu-text">
              <span class="head-menu-label recapture-menu-label">Recapture page</span>
              <span class="head-menu-sub">Refresh from live DOM</span>
            </span>
          </button>
          <button type="button" class="head-menu-row btn-merge">
            <span class="head-menu-icon">${svg(ICON.plus)}</span>
            <span class="head-menu-text">
              <span class="head-menu-label merge-menu-label">Auto-collect on scroll</span>
              <span class="head-menu-sub">Append blocks as you scroll</span>
            </span>
            <span class="head-menu-right">
              <span class="pill-toggle off merge-pill">OFF</span>
            </span>
          </button>
          <a class="head-menu-row btn-store">
            <span class="head-menu-icon">${svg(ICON.tray)}</span>
            <span class="head-menu-text">
              <span class="head-menu-label store-menu-label">Log via Shortcut</span>
              <span class="head-menu-sub store-menu-sub">Runs Log-Repo shortcut</span>
            </span>
          </a>
          <a class="head-menu-row btn-stage">
            <span class="head-menu-icon">${svg(ICON.out)}</span>
            <span class="head-menu-text">
              <span class="head-menu-label stage-menu-label">Open in Stage</span>
              <span class="head-menu-sub stage-menu-sub">Send slide to Web Tools Stage</span>
            </span>
          </a>
        </div>
        <div class="head-collect-banner" hidden>
          <span class="paste-tag">${svg(ICON.plus)}<span class="collect-label">Auto-collecting on scroll</span><span class="paste-meta collect-meta">· 0 blocks</span></span>
          <div class="paste-actions">
            <button type="button" class="paste-act-btn btn-collect-now" title="Collect visible blocks now">${svg(ICON.refresh)}<span>Collect now</span></button>
            <button type="button" class="paste-act-btn btn-stop-merge" title="Stop auto-collecting">${svg(ICON.pause)}<span>Stop</span></button>
            <button type="button" class="paste-act-btn btn-clear-merge" title="Clear collected blocks and reset">${svg(ICON.x)}<span>Clear</span></button>
          </div>
        </div>
        <div class="head-copy-notice" hidden>
          <span class="copy-notice-label">${svg(ICON.clipboardText)}<span>Copied on page (<span class="copy-notice-len">0</span> chars)</span></span>
          <div class="copy-notice-actions">
            <button type="button" class="paste-act-btn primary btn-use-copied">${svg(ICON.plus)}<span>Add to Sandbox</span></button>
            <button type="button" class="paste-act-btn btn-read-copied">${svg(ICON.speakerHigh)}<span>Read Aloud</span></button>
            <button type="button" class="paste-act-btn icon-only btn-dismiss-copied" aria-label="Dismiss" title="Dismiss">${svg(ICON.x)}</button>
          </div>
        </div>
        <div class="tts-panel" hidden>
          <div class="tts-bar">
            <button type="button" class="tts-btn primary tts-play-btn" aria-label="Play or pause speech" title="Play / Pause">${svg(ICON.play)}</button>
            <button type="button" class="tts-btn tts-prev-btn" aria-label="Previous sentence" title="Previous chunk" disabled>${svg(ICON.caretLeft)}</button>
            <button type="button" class="tts-btn tts-next-btn" aria-label="Next sentence" title="Next chunk" disabled>${svg(ICON.caretRight)}</button>
            <button type="button" class="tts-btn tts-stop-btn" aria-label="Stop speech" title="Stop" disabled>${svg(ICON.stop)}</button>
            <span class="tts-status">Ready to read</span>
            <button type="button" class="tts-rate-btn" title="Tap to cycle reading speed">1x</button>
            <button type="button" class="tts-btn tts-cfg-btn" aria-label="Speech settings" title="Customize reading options">${svg(ICON.sliders)}</button>
            <button type="button" class="tts-btn tts-close-btn" aria-label="Close reader" title="Close reader">${svg(ICON.x)}</button>
          </div>
          <div class="tts-settings" hidden>
            <div class="tts-cfg-row">
              <span class="tts-cfg-label">Speed</span>
              <div class="tts-cfg-group" data-tts-rates>
                <button type="button" class="tts-pill" data-rate="0.85">0.85x</button>
                <button type="button" class="tts-pill on" data-rate="1">1x</button>
                <button type="button" class="tts-pill" data-rate="1.15">1.15x</button>
                <button type="button" class="tts-pill" data-rate="1.25">1.25x</button>
                <button type="button" class="tts-pill" data-rate="1.5">1.5x</button>
                <button type="button" class="tts-pill" data-rate="1.75">1.75x</button>
                <button type="button" class="tts-pill" data-rate="2">2x</button>
              </div>
            </div>
            <div class="tts-cfg-row">
              <span class="tts-cfg-label">Code Blocks</span>
              <div class="tts-cfg-group" data-tts-codemode>
                <button type="button" class="tts-pill on" data-code="skip">Skip</button>
                <button type="button" class="tts-pill" data-code="announce">Announce</button>
                <button type="button" class="tts-pill" data-code="read">Read</button>
              </div>
            </div>
            <div class="tts-cfg-row">
              <span class="tts-cfg-label">Speak</span>
              <div class="tts-cfg-group">
                <button type="button" class="tts-pill on" data-tts-opt="tables" title="Speak markdown table rows">Tables</button>
                <button type="button" class="tts-pill on" data-tts-opt="quotes" title="Speak blockquotes">Quotes</button>
                <button type="button" class="tts-pill on" data-tts-opt="shortenPaths" title="Shorten file paths in inline code to basenames">Short Paths</button>
              </div>
            </div>
            <div class="tts-cfg-row">
              <span class="tts-cfg-label">Voice</span>
              <select class="tts-voice-select" aria-label="Speech synthesis voice">
                <option value="">System Default Voice</option>
              </select>
            </div>
          </div>
        </div>
        <div class="head-frame-banner" hidden>
          <div class="frame-bar-top">
            <span class="frame-tag">${svg(ICON.cardsThree)}<span>Frame Scope</span><span class="frame-name"></span></span>
            <button type="button" class="btn-return-main" title="Return to Main Document">${svg(ICON.arrowUUpLeft)}<span>Return to Main Page</span></button>
          </div>
        </div>
        <span class="stale" hidden></span>
      </div>
      <div class="deck-nav">
        <div class="deck-bar">
          <button class="deck-tab" data-slide="0" data-slide-id="props" hidden>Props</button>
          <button class="deck-tab on" data-slide="1" data-slide-id="md">Markdown</button>
          <button class="deck-tab" data-slide="2" data-slide-id="sel">Selection</button>
          <button class="deck-tab" data-slide="3" data-slide-id="sandbox" hidden>Sandbox</button>
          <button class="deck-tab" data-slide="4" data-slide-id="shortcuts">Shortcuts</button>
          <button class="deck-tab" data-slide="5" data-slide-id="links">Links</button>
          <button class="deck-tab" data-slide="6" data-slide-id="html" data-take-html>HTML</button>
          <button class="deck-tab" data-slide="7" data-slide-id="json">JSON</button>
          <button class="deck-tab" data-slide="8" data-slide-id="snap">Image</button>
          <button class="deck-tab" data-slide="9" data-slide-id="meta">Details</button>
        </div>
      </div>
      <div class="deck-track" tabindex="0">
        <!-- Slide -1: GitHub Propositions -->
        <div class="deck-slide" data-slide-i="0" data-slide-id="props" hidden>
          <div class="slide-body">
            <div class="slide-body-inner props-body"></div>
          </div>
        </div>
        <!-- Slide 0: Markdown (Local / Text / Jina) -->
        <div class="deck-slide active" data-slide-i="0" data-slide-id="md">
          <div class="slide-tools">
            <div class="slide-tools-inner">
              <div class="seg" role="group" aria-label="Markdown mode">
                <button type="button" class="seg-btn on" data-md-engine="local">Local</button>
                <button type="button" class="seg-btn" data-md-engine="text">Text</button>
                <button type="button" class="seg-btn" data-md-engine="jina" title="Sends this address to r.jina.ai">Jina</button>
              </div>
              <button type="button" class="tool-btn md-scope-btn" data-md-scope aria-pressed="false" title="Scope: Auto article (tap for full page)">Full</button>
              <button type="button" class="icon-btn md-view-toggle on" aria-label="Toggle preview" title="Preview mode (click for raw Markdown)">${svg(ICON.eye)}</button>
              <a class="icon-btn jina-ext" target="_blank" rel="noopener" aria-label="Open in Jina Reader" title="Open in Jina Reader" hidden>${svg(ICON.out)}</a>
              <span class="tool-meta md-status"></span>
            </div>
          </div>
          <div class="slide-body">
            <div class="slide-body-inner">
              <div class="md-preview-wrap md-prose"></div>
              <pre class="md-raw-wrap text" hidden></pre>
              <div class="md-text-wrap text" hidden></div>
            </div>
          </div>
        </div>
        <!-- Slide 1: Selection -->
        <div class="deck-slide" data-slide-i="1" data-slide-id="sel">
          <div class="slide-tools">
            <div class="slide-tools-inner">
              <span class="tool-meta sel-count"></span>
              <button class="tool-btn copy-sel-quote" title="Copy selection as Markdown quote">Copy Quote</button>
            </div>
          </div>
          <div class="slide-body">
            <div class="slide-body-inner">
              <div class="sel-slide-content">
                <div class="sel-quote quote"></div>
                <div class="sel-links-section" hidden>
                  <h4 style="margin: .75rem 0 .25rem; font-size: 11px; text-transform: uppercase; letter-spacing: .05em; color: var(--wt-p);">Links in Selection</h4>
                  <ul class="sel-links-list"></ul>
                </div>
              </div>
            </div>
          </div>
        </div>
        <!-- Slide 2: Sandbox -->
        <div class="deck-slide" data-slide-i="2" data-slide-id="sandbox" hidden>
          <div class="slide-tools">
            <div class="slide-tools-inner">
              <button type="button" class="icon-btn sb-paste-btn" aria-label="Paste clipboard as new unit" title="Paste clipboard as new unit">${svg(ICON.plus)}</button>
              <button type="button" class="icon-btn sb-compose-btn" aria-label="Compose new unit" title="Compose new unit">${svg(ICON.note)}</button>
              <div class="seg seg-sm" role="group" aria-label="Sandbox view">
                <button type="button" class="seg-btn on" data-sb-view="cards">Units</button>
                <button type="button" class="seg-btn" data-sb-view="json">JSON</button>
              </div>
              <button type="button" class="icon-btn sb-copy-json-btn" aria-label="Copy JSON" title="Copy JSON" hidden>${svg(ICON.copy)}</button>
              <span class="tool-meta sb-status">0 units</span>
            </div>
          </div>
          <div class="slide-body">
            <div class="slide-body-inner">
              <div class="paste-composer" hidden>
                <div class="sb-composer-row">
                  <input type="text" class="sb-compose-name" placeholder="Optional unit name (defaults to index)…" />
                </div>
                <textarea class="paste-input" rows="4" placeholder="Tap here and Paste, or type unit content…"></textarea>
                <div class="paste-composer-foot">
                  <span class="paste-hint">Paste directly into box or tap Add Unit</span>
                  <div class="paste-composer-btns">
                    <button type="button" class="tool-btn paste-cancel-btn">Cancel</button>
                    <button type="button" class="tool-btn on paste-save-btn">${svg(ICON.check)}<span>Add Unit</span></button>
                  </div>
                </div>
              </div>
              <div class="sb-list"></div>
              <pre class="sb-json-wrap text" hidden></pre>
            </div>
          </div>
        </div>
        <!-- Slide 3: Shortcuts -->
        <div class="deck-slide" data-slide-i="3" data-slide-id="shortcuts">
          <div class="slide-tools">
            <div class="slide-tools-inner">
              <button type="button" class="tool-btn shortcuts-refresh-btn" data-shortcuts-refresh title="Refresh shortcut links from GitHub">${svg(ICON.refresh)}<span>Refresh</span></button>
              <span class="tool-meta shortcuts-status"></span>
            </div>
          </div>
          <div class="slide-body">
            <div class="slide-body-inner">
              <div class="shortcuts-list" data-shortcuts-list></div>
            </div>
          </div>
        </div>
        <!-- Slide 4: Links -->
        <div class="deck-slide" data-slide-i="4" data-slide-id="links">
          <div class="slide-tools">
            <div class="slide-tools-inner">
              <button class="tool-btn" data-all>All</button>
              <button class="tool-btn" data-none>None</button>
              <span class="tool-meta links-count"></span>
            </div>
          </div>
          <div class="slide-body">
            <div class="slide-body-inner">
              <div data-list class="links-list"></div>
            </div>
          </div>
        </div>
        <!-- Slide 5: HTML -->
        <div class="deck-slide" data-slide-i="5" data-slide-id="html" data-take-html>
          <div class="slide-tools">
            <div class="slide-tools-inner">
              <span class="tool-meta html-meta"></span>
            </div>
          </div>
          <div class="slide-body">
            <div class="slide-body-inner">
              <pre class="html-formatted-wrap html-code-wrap" tabindex="0"></pre>
            </div>
          </div>
        </div>
        <!-- Slide 6: JSON -->
        <div class="deck-slide" data-slide-i="6" data-slide-id="json">
          <div class="slide-body">
            <div class="slide-body-inner">
              <div class="text slide-content json-content"></div>
            </div>
          </div>
        </div>
        <!-- Slide 7: Image -->
        <div class="deck-slide" data-slide-i="7" data-slide-id="snap">
          <div class="slide-tools">
            <div class="slide-tools-inner">
              <button type="button" class="icon-btn snap-refresh-btn" aria-label="Retake viewport image" title="Retake viewport image">${svg(ICON.refresh)}</button>
              <div class="seg seg-sm" role="group" aria-label="Image engine">
                <button type="button" class="seg-btn on" data-snap-engine="canvas" title="Canvas 2D DOM & Range layout painter">Canvas</button>
                <button type="button" class="seg-btn" data-snap-engine="svg" title="SVG foreignObject computed-style clone">SVG</button>
              </div>
              <button type="button" class="icon-btn snap-copy-btn" aria-label="Copy image" title="Copy PNG image to clipboard">${svg(ICON.copy)}</button>
              <button type="button" class="icon-btn snap-dl-btn" aria-label="Download image" title="Download image">${svg(ICON.tray)}</button>
              <span class="tool-meta snap-status"></span>
            </div>
          </div>
          <div class="slide-body">
            <div class="slide-body-inner">
              <div class="snap-stage">
                <img class="snap-img" alt="Rendered page viewport preview" title="Tap to toggle zoom" hidden />
                <p class="none snap-placeholder">Rendering current viewport (excluding launcher)…</p>
              </div>
              <div class="snap-foot"></div>
            </div>
          </div>
        </div>
        <!-- Slide 8: Details -->
        <div class="deck-slide" data-slide-i="8" data-slide-id="meta">
          <div class="slide-body">
            <div class="slide-body-inner">
              <div class="page-meta">
                <p><span class="k">TITLE</span><span class="meta-title"></span></p>
                <p><span class="k">ADDRESS</span><span class="meta-href"></span></p>
                <p class="meta-desc-wrap" hidden><span class="k">DESCRIPTION</span><span class="meta-desc"></span></p>
                <p><span class="k">SELECTION</span><span class="meta-sel quote"></span></p>
                <p><span class="k">SCOPES &amp; FRAMES</span><span class="meta-scopes"></span></p>
                <p><span class="k">SHADOW DOM</span><span class="meta-shadow"></span></p>
                <div class="meta-pref-row">
                  <span class="k">AUTO-CHECK UPDATES</span>
                  <button type="button" class="meta-pref-btn on" data-toggle-autocheck>ON</button>
                </div>
                <div class="meta-pref-row meta-bridge-row">
                  <div class="meta-bridge-info">
                    <span class="k">BRIDGE URL</span>
                    <span class="meta-bridge-val none" data-bridge-display>Not set (visit Bridge to register)</span>
                  </div>
                  <button type="button" class="meta-pref-btn off" data-edit-bridge>Set</button>
                </div>
                <div class="meta-pref-row">
                  <span class="k">GM STORAGE</span>
                  <span class="meta-pref-btn ${hasRealGm ? 'on' : 'off'}" data-gm-status>${hasRealGm ? `Active · ${BUILD}` : `Unavailable · ${BUILD}`}</span>
                </div>
                <p class="meta-log-wrap" hidden><span class="k">UPDATE CHECKS AND FAILURES</span><span class="meta-log"></span></p>
              </div>
            </div>
          </div>
        </div>
      </div>
      <div data-wt-allowances hidden></div>
      <nav class="dock" data-wt-dock aria-label="Favorite links">
        <a class="dock-link" href="${app}" target="_blank" rel="noopener noreferrer" aria-label="Web Tools" title="Open Web Tools">${DOCK_MARK.webTools}<span>Tools</span></a>
        <a class="dock-link is-unset" data-bridge-link target="_blank" rel="noopener noreferrer" aria-label="Bridge" title="Set up Bridge">${DOCK_MARK.bridge}<span>Bridge</span></a>
        <a class="dock-link" href="https://antigravity.google.com/" target="_blank" rel="noopener noreferrer" aria-label="Antigravity" title="Open Antigravity">${DOCK_MARK.antigravity}<span>Antigravity</span></a>
        <a class="dock-link" href="https://claude.ai/code" target="_blank" rel="noopener noreferrer" aria-label="Claude Code" title="Open Claude Code">${DOCK_MARK.claude}<span>Claude Code</span></a>
        <a class="dock-link" href="https://chatgpt.com/codex" target="_blank" rel="noopener noreferrer" aria-label="Codex" title="Open Codex">${DOCK_MARK.codex}<span>Codex</span></a>
        <a class="dock-link" href="https://gemini.google.com" target="_blank" rel="noopener noreferrer" aria-label="Gemini" title="Open Gemini">${DOCK_MARK.gemini}<span>Gemini</span></a>
      </nav>
      <div class="foot">
        <div class="foot-inner">
          <div class="pager" aria-label="Deck pagination">
            <button class="dot" data-go="0" data-slide-id="props" aria-label="Slide: Propositions" hidden></button>
            <button class="dot on" data-go="0" data-slide-id="md" aria-label="Slide 1: Markdown"></button>
            <button class="dot" data-go="1" data-slide-id="sel" aria-label="Slide 2: Selection"></button>
            <button class="dot" data-go="2" data-slide-id="sandbox" aria-label="Slide 3: Sandbox" hidden></button>
            <button class="dot" data-go="3" data-slide-id="shortcuts" aria-label="Slide 4: Shortcuts"></button>
            <button class="dot" data-go="4" data-slide-id="links" aria-label="Slide 5: Links"></button>
            <button class="dot" data-go="5" data-slide-id="html" aria-label="Slide 6: HTML"></button>
            <button class="dot" data-go="6" data-slide-id="json" aria-label="Slide 7: JSON"></button>
            <button class="dot" data-go="7" data-slide-id="snap" aria-label="Slide 8: Image"></button>
            <button class="dot" data-go="8" data-slide-id="meta" aria-label="Slide 9: Details"></button>
          </div>
        </div>
      </div>
    </div>`;

  const wrap = document.createElement('div');
  wrap.className = 'wrap';
  wrap.innerHTML = `
    <div class="menu" hidden>
      <a class="row" data-capture>${svg(ICON.note)}<span>Capture selection</span></a>
      <button class="row" data-menu-paste>${svg(ICON.clipboardText)}<span>Paste to drawer</span></button>
      <button class="row" data-menu-paste-read>${svg(ICON.speakerHigh)}<span>Paste &amp; Read aloud</span></button>
      <a class="row" href="${app}">${svg(ICON.out)}<span>Web Tools</span></a>
      <button class="row update-row" data-menu-update>${svg(ICON.refresh)}<span>Check for updates</span></button>
      <button class="row" data-toggle-autocheck>${svg(ICON.refresh)}<span>Auto-check updates</span><span class="pill-toggle on">ON</span></button>
      <button class="row" data-hide>${svg(ICON.hide)}<span>Hide until reload</span></button>
      <div class="menu-foot font-mono">${BUILD}</div>
    </div>
    <div class="btn" tabindex="0" role="button" aria-label="Web Tools launcher">${svg(ICON.sidebar)}<span class="fab-prop-badge" hidden aria-hidden="true"></span></div>`;

  const vp = document.createElement('div');
  vp.className = 'vp';
  vp.append(layer, wrap);
  root.append(vp);

  // Re-measured whenever the visible area changes: a rotation, a keyboard, a
  // pinch, or the URL bar sliding away. Without the listeners the root is
  // correct once and wrong after the first gesture.
  const fit = () => {
    if (wrap.classList.contains('embedded')) syncEmbeddedPos();
    else place();
    const v = window.visualViewport;
    if (!v) return;
    vp.style.width = v.width + 'px';
    vp.style.height = v.height + 'px';
    vp.style.transform = `translate(${v.offsetLeft}px, ${v.offsetTop}px)`;
  };
  window.visualViewport?.addEventListener('resize', fit);
  window.visualViewport?.addEventListener('scroll', fit);
  window.addEventListener('resize', fit);

  // ---- Behaviour ---------------------------------------------------------

  const q = s => root.querySelector(s);
  const strip = allowanceStrip(q('[data-wt-allowances]'));
  const syncStrip = () => strip(state.bridgeUrl, panel.classList.contains('open') && !state.fullscreen);
  const qa = s => root.querySelectorAll(s);
  const btn = q('.btn'), menu = q('.menu'), panel = q('.panel');
  const list = q('[data-list]'), btnStore = q('.btn-store'), btnStage = q('.btn-stage');

  const updateMoreIndicator = () => {
    const moreBtn = q('.more-btn');
    const moreDot = q('.more-dot');
    if (moreBtn) {
      moreBtn.classList.toggle('on', !!state.headMenuOpen);
      moreBtn.setAttribute('aria-expanded', String(!!state.headMenuOpen));
    }
    if (moreDot) {
      moreDot.hidden = !state.appendMode;
    }
  };

  const setHeadMenu = on => {
    state.headMenuOpen = typeof on === 'boolean' ? on : !state.headMenuOpen;
    const hm = q('.head-menu');
    if (hm) hm.hidden = !state.headMenuOpen;
    if (state.headMenuOpen) prepareWays();
    updateMoreIndicator();
  };

  const esc = s => String(s).replace(/[&<>"]/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  const shortcutUrl = payload => 'shortcuts://run-shortcut?name=Log-Repo&input=text&text=' +
    encodeURIComponent(JSON.stringify(payload));

  const getSlideMeta = (i = state.slide) => {
    const slide = getSlides()[i] || getSlides()[0];
    if (slide.id === 'md' && state.mdEngine === 'text') {
      return { id: 'text', label: 'Text', ext: 'txt', icon: 'textT' };
    }
    return slide;
  };

  const buildCapturePayload = text => {
    const slide = getSlideMeta();
    const slug = pageSlug();
    const activeFrame = (state.activeFrameIndex >= 0 && state.frames && state.frames[state.activeFrameIndex])
      ? state.frames[state.activeFrameIndex] : null;

    return {
      op: 'capture',
      channel: 'captures',
      name: 'launcher',
      build: BUILD,
      captured_at: new Date().toISOString(),
      url: getActiveDocHref(),
      title: getActiveDocTitle(),
      view: slide.id,
      representation: slide.label,
      content: text,
      source: {
        client: 'userscript',
        build: BUILD,
        scope: activeFrame ? (activeFrame.title || `frame-${activeFrame.index}`) : 'main',
        frame_url: activeFrame ? activeFrame.href : undefined
      },
      meta: {
        length: text.length,
        lines: slide.id === 'html' ? state.htmlLines : undefined,
        description: page.description || undefined,
        slug: `${slug}-${slide.id}`
      }
    };
  };

  const pageSlug = () => page.href.replace(/^\w+:\/*|[?#].*$/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50) || 'capture';

  const b64url = bytes => {
    let bin = '';
    for (const b of bytes) bin += String.fromCharCode(b);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  };

  const packToStage = async (name, text, dest = '') => {
    try {
      const json = JSON.stringify([{ name, text }]);
      const gz = new Blob([new TextEncoder().encode(json)]).stream()
        .pipeThrough(new CompressionStream('gzip'));
      const payload = b64url(new Uint8Array(await new Response(gz).arrayBuffer()));
      if (!payload || payload.length > GZ_MAX) return null;
      return `${STAGE}#gz=${payload}${dest ? '&dest=' + encodeURIComponent(dest) : ''}`;
    } catch {
      return null;
    }
  };

  let internalCopy = false;
  const writeClipboardInternal = async text => {
    internalCopy = true;
    try {
      await navigator.clipboard.writeText(text);
    } finally {
      setTimeout(() => { internalCopy = false; }, 120);
    }
  };

  // A word on a button for a moment. The label it stands for is kept once, so a
  // second tap in that moment does not take the word for the label.
  const flashing = new WeakMap();
  const flash = (el, html, cls = '', ms = 1500) => {
    if (!el) return;
    const own = flashing.get(el) || { html: el.innerHTML };
    clearTimeout(own.timer);
    if (own.cls) el.classList.remove(own.cls);
    el.innerHTML = html;
    own.cls = cls;
    if (cls) el.classList.add(cls);
    own.timer = setTimeout(() => {
      flashing.delete(el);
      el.innerHTML = own.html;
      if (cls) el.classList.remove(cls);
    }, ms);
    flashing.set(el, own);
  };
  // A new label, for now or for when the word is gone.
  const relabel = (el, text) => {
    const own = flashing.get(el);
    if (own) own.html = esc(text); else el.textContent = text;
  };

  // The clipboard is the route with no ceiling, and it needs the user gesture it
  // is already inside. What came of it is said on the button, since a copy that
  // silently did nothing is the worst outcome.
  const copyFrom = async (btnEl, text, done = svg(ICON.check)) => {
    if (!String(text || '').trim()) { flash(btnEl, 'Empty', 'refused'); return; }
    try {
      await writeClipboardInternal(text);
      flash(btnEl, done, 'copied');
    } catch (err) {
      noteFailure('copy', err);
      flash(btnEl, 'Blocked', 'refused');
    }
  };

  // ---- Page Copy Listener & iOS-Safe Clipboard Paste ----------------------
  // Captures text copied on the host page (e.g. tapping an AI response's Copy
  // button) so the user can hold or read it in 1 tap without even needing the
  // iOS paste callout pill.
  const recordPageCopy = text => {
    if (internalCopy) return;
    const t = String(text || '').trim();
    if (!t || t.length < 4) return;
    state.lastPageCopy = t;
    state.lastPageCopyAt = Date.now();
    updateCopyNoticeUI();
  };

  document.addEventListener('copy', e => {
    if (internalCopy) return;
    let clip = '';
    try {
      clip = e.clipboardData?.getData('text/plain') || '';
    } catch {}
    if (!clip) {
      try { clip = String(window.getSelection?.() || ''); } catch {}
    }
    if (clip && clip.trim()) recordPageCopy(clip);
  }, true);

  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      const origWriteText = navigator.clipboard.writeText.bind(navigator.clipboard);
      navigator.clipboard.writeText = async text => {
        if (!internalCopy && text) recordPageCopy(text);
        return origWriteText(text);
      };
    }
  } catch {}

  // Reads clipboard text within a user gesture. Uses navigator.clipboard.readText
  // on secure contexts, then falls back to an offscreen <textarea inputmode="none">
  // on document.body + document.execCommand('paste') (reading ta.value in a nested
  // setTimeout per skills/ios-clipboard).
  const readClipboardText = async () => {
    if (window.isSecureContext && navigator.clipboard?.readText) {
      try {
        const t = await navigator.clipboard.readText();
        if (t && t.trim()) return t;
      } catch {}
    }
    const viaExec = await new Promise(resolve => {
      let ta = document.getElementById('wt-ios-paste-probe');
      if (!ta) {
        ta = document.createElement('textarea');
        ta.id = 'wt-ios-paste-probe';
        ta.setAttribute('inputmode', 'none');
        ta.setAttribute('aria-hidden', 'true');
        ta.tabIndex = -1;
        ta.style.cssText = 'position:fixed;top:-1000px;left:0;width:1px;height:1px;opacity:0;padding:0;border:0;outline:none;pointer-events:none;z-index:-1;';
        (document.body || document.documentElement).appendChild(ta);
      }
      ta.value = '';
      try {
        ta.focus({ preventScroll: true });
        document.execCommand('paste');
      } catch {}
      setTimeout(() => {
        setTimeout(() => {
          const val = ta.value || '';
          ta.value = '';
          try { ta.blur(); } catch {}
          resolve(val);
        }, 0);
      }, 20);
    });
    if (viaExec && viaExec.trim()) return viaExec;
    return '';
  };

  // Seconds are for a small file; a long one on a slow line needs LONG_READ.
  const LONG_READ = 60;
  const fetchText = async (url, headers = { Accept: 'application/vnd.github.raw' }, seconds = 15) => {
    const ask = async () => {
      const res = await fetch(url, { headers, cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.text();
    };
    let timer = 0;
    try {
      return await new Promise((resolve, reject) => {
        const late = () => reject(new Error(`no answer in ${seconds} s`));
        timer = setTimeout(late, seconds * 1000);
        if (!gmXhrFn) { ask().then(resolve, reject); return; }
        gmXhrFn({
          method: 'GET', url, headers,
          onload: r => (r.status >= 200 && r.status < 300) ? resolve(r.responseText) : reject(new Error('HTTP ' + r.status)),
          onerror: () => reject(new Error('no connection')),
          ontimeout: late,
          onabort: () => reject(new Error('stopped')),
        });
      });
    } finally { clearTimeout(timer); }
  };

  const getActiveLinks = () => state.links;

  const getPlainPageText = () => state.blocks.length ? state.blocks.join('\n\n') : (state.text || '');

  const getSlideText = (i = state.slide) => {
    const slide = getSlides()[i] || getSlides()[0];

    switch (slide.id) {
      case 'md':
        if (state.mdEngine === 'text') return getPlainPageText();
        return state.mdEngine === 'jina' ? (state.jinaMd || '') : (state.localMd || domToMarkdown());
      case 'sel': {
        if (!state.sel) return '> (No text selected)';
        let out = `# ${getActiveDocTitle()}\n\n${getActiveDocHref()}\n\n${quoteMd(state.sel)}`;
        if (state.selHtml) {
          const div = document.createElement('div');
          div.innerHTML = state.selHtml;
          const links = Array.from(div.querySelectorAll('a[href]')).map(a => ({
            href: a.href,
            text: clean(a.innerText) || a.href,
          })).filter(l => /^https?:/.test(l.href));
          if (links.length) {
            out += '\n\n### Links in Selection\n' + links.map(l => `- [${l.text}](${l.href})`).join('\n');
          }
        }
        return out;
      }
      case 'sandbox':
        return state.sandboxView === 'json' ? getSandboxJson() : getHeldPasteText();
      case 'shortcuts':
        return JSON.stringify({ links: state.shortcutLinks }, null, 2);
      case 'links': {
        const activeLinks = getActiveLinks();
        const target = state.picked.size
          ? activeLinks.filter(l => state.picked.has(l.href))
          : activeLinks;
        return target.map(l => `- [${l.text || l.href}](${l.href})`).join('\n');
      }
      case 'html': {
        const targetDoc = getActiveDoc();
        const rootEl = targetDoc.documentElement;
        if (typeof rootEl.getHTML === 'function') {
          try {
            const shadowRoots = Array.from(targetDoc.querySelectorAll('*'))
              .map(el => el.shadowRoot)
              .filter(Boolean);
            const html = rootEl.getHTML({ serializableShadowRoots: true, shadowRoots });
            const cleanHtml = html.replace(/<div id="wt-launcher"[\s\S]*?<\/div>/, '');
            return '<!DOCTYPE html>\n' + cleanHtml;
          } catch {}
        }
        const clone = rootEl.cloneNode(true);
        clone.querySelector('#' + ID)?.remove();
        return '<!DOCTYPE html>\n' + clone.outerHTML;
      }
      case 'json':
        return JSON.stringify({
          scope: state.activeFrameIndex >= 0 ? 'frame' : 'page',
          title: getActiveDocTitle(),
          href: getActiveDocHref(),
          description: page.description,
          selection: state.sel,
          sandbox: state.pastedItems.length ? getSandboxRecords() : undefined,
          frames: (state.frames || []).map(f => ({
            index: f.index,
            title: f.title,
            href: f.href,
            accessible: f.accessible,
            sealed: !f.accessible,
            textLength: f.textLen,
            reason: f.error || undefined,
          })),
          shadowRoots: (state.shadowRoots || []).map(r => ({ host: r.tag, mode: r.mode })),
          links: getActiveLinks(),
          text: state.blocks.length ? state.blocks.join('\n\n') : state.text,
          markdown: state.localMd || domToMarkdown(),
        }, null, 2);
      case 'snap':
        return state.snapDataUrl || '';
      case 'meta':
        return JSON.stringify({
          title: getActiveDocTitle(),
          href: getActiveDocHref(),
          description: page.description || undefined,
          selection: state.sel || undefined,
          activeScope: state.activeFrameIndex >= 0 ? `frame-${state.activeFrameIndex}` : 'main',
          frames: (state.frames || []).map(f => ({
            index: f.index,
            title: f.title,
            href: f.href,
            accessible: f.accessible,
            textLength: f.textLen,
            reason: f.error || undefined,
          })),
          shadowRoots: (state.shadowRoots || []).map(r => ({ host: r.tag, mode: r.mode })),
        }, null, 2);
      default:
        return '';
    }
  };

  const syncDynamicSlides = () => {
    const hasProps = !!state.ghDoc;
    const hasSel = !!(state.sel && state.sel.trim());
    const hasSandbox = !!(state.sandboxOpen || state.pastedItems.length > 0);
    root.querySelectorAll('[data-slide-id="props"]').forEach(el => {
      el.hidden = !hasProps;
      if (!hasProps) el.classList.remove('on', 'active');
    });
    const propsTab = q('.deck-tab[data-slide-id="props"]');
    if (propsTab) {
      propsTab.textContent = state.propsItems.length > 0 ? `Props (${state.propsItems.length})` : 'Props';
    }
    root.querySelectorAll('[data-slide-id="sel"]').forEach(el => {
      el.hidden = !hasSel;
      if (!hasSel) el.classList.remove('on', 'active');
    });
    root.querySelectorAll('[data-slide-id="sandbox"]').forEach(el => {
      el.hidden = !hasSandbox;
      if (!hasSandbox) el.classList.remove('on', 'active');
    });
    const sbTab = q('.deck-tab[data-slide-id="sandbox"]');
    if (sbTab) {
      sbTab.textContent = state.pastedItems.length > 0
        ? `Sandbox (${state.pastedItems.length})`
        : 'Sandbox';
    }
  };

  const goToSlideById = (id, smooth = true) => {
    syncDynamicSlides();
    const idx = getSlides().findIndex(s => s.id === id);
    if (idx >= 0) goToSlide(idx, smooth);
  };

  const updateCopyNoticeUI = () => {
    const notice = q('.head-copy-notice');
    const lenEl = q('.copy-notice-len');
    if (!notice) return;
    const hasRecentCopy = !!(state.lastPageCopy && (Date.now() - state.lastPageCopyAt < 10 * 60 * 1000));
    const alreadyHeld = state.pastedItems.some(p => p.text === state.lastPageCopy);
    if (hasRecentCopy && !alreadyHeld && !state.pasteComposerOpen) {
      if (lenEl) lenEl.textContent = state.lastPageCopy.length.toLocaleString();
      notice.hidden = false;
    } else {
      notice.hidden = true;
    }
  };

  const updatePasteUI = () => {
    const pasteHeadBtn = q('.paste-head-btn');
    const composeBtn = q('.sb-compose-btn');
    const composer = q('.paste-composer');
    const hasSandbox = !!(state.sandboxOpen || state.pastedItems.length > 0);
    const curSlide = getSlides()[state.slide] || getSlides()[0];

    if (pasteHeadBtn) {
      pasteHeadBtn.classList.toggle('on', (hasSandbox && curSlide?.id === 'sandbox') || state.pasteComposerOpen);
    }
    if (composeBtn) {
      composeBtn.classList.toggle('on', !!state.pasteComposerOpen);
    }
    if (composer) {
      composer.hidden = !state.pasteComposerOpen;
    }
    syncDynamicSlides();
    updateCopyNoticeUI();
  };

  const holdPastedText = (rawText, append = true, customName = '') => {
    const trimmed = String(rawText || '').replace(/\r\n?/g, '\n').trim();
    state.sandboxOpen = true;
    if (!trimmed) {
      openPasteComposer();
      goToSlideById('sandbox');
      return false;
    }
    const hasCustom = !!(customName && String(customName).trim());
    const lastItem = state.pastedItems[state.pastedItems.length - 1];
    const isRapidDuplicate = lastItem && lastItem.text === trimmed && (Date.now() - lastItem.timestamp < 1500);

    if (!isRapidDuplicate) {
      const unit = {
        uid: nextSandboxUid++,
        name: hasCustom ? String(customName).trim() : '',
        customName: hasCustom,
        nameStyle: hasCustom ? 'custom' : 'index',
        text: trimmed,
        editing: false,
        timestamp: Date.now(),
      };
      if (append !== false) {
        state.pastedItems.push(unit);
      } else {
        state.pastedItems = [unit];
      }
    }
    // Words typed in the box stay there when another text came in.
    const box = q('.paste-input'), boxName = q('.sb-compose-name');
    if (box.value.replace(/\r\n?/g, '\n').trim() === trimmed) box.value = '';
    if (!box.value.trim()) boxName.value = '';
    state.pasteComposerOpen = !!box.value.trim();
    updatePasteUI();
    goToSlideById('sandbox');
    renderActiveSlide(state.slide);
    refresh();
    if (state.ttsOpen) rebuildAndSyncTts(false);
    return true;
  };

  const openPasteComposer = (prefill = '') => {
    state.sandboxOpen = true;
    state.sandboxView = 'cards';
    state.pasteComposerOpen = true;
    const input = q('.paste-input');
    if (input && !input.value.trim()) {
      input.value = prefill || (state.lastPageCopy && !state.pastedItems.some(p => p.text === state.lastPageCopy) ? state.lastPageCopy : '');
    }
    updatePasteUI();
    goToSlideById('sandbox');
    setTimeout(() => {
      try { input?.focus(); input?.select(); } catch {}
    }, 30);
  };

  const handlePasteAction = async (append = true, autoRead = false) => {
    state.sandboxOpen = true;
    // Where the browser refuses the clipboard, what was last copied on this page
    // stands in for it, under a name that says so.
    let clip = await readClipboardText(), name = '';
    if (!clip && state.lastPageCopy && Date.now() - state.lastPageCopyAt < 10 * 60 * 1000) {
      clip = state.lastPageCopy;
      name = `Copied on this page ${age(new Date(state.lastPageCopyAt).toISOString())}`;
    }
    if (clip && clip.trim()) {
      holdPastedText(clip, append, name);
      if (autoRead) {
        startReadingCurrent(true);
      }
    } else {
      openPasteComposer();
      if (autoRead) state.pendingAutoReadOnPaste = true;
    }
  };

  const setHeadSub = (msg, suffix) => {
    const hostEl = q('.head-sub-host');
    const buildEl = q('.head-sub-build');
    if (msg !== undefined) {
      if (hostEl) hostEl.textContent = msg;
      if (buildEl) buildEl.textContent = suffix || '';
    } else {
      const fLabel = (state.activeFrameIndex >= 0 && state.frames[state.activeFrameIndex])
        ? ` · [${state.frames[state.activeFrameIndex].title}]`
        : '';
      if (hostEl) hostEl.textContent = `${location.hostname}${fLabel}`;
      if (buildEl) buildEl.textContent = ` · ${BUILD} · ${age(BUILT).replace(' ago', '')}`;
    }
  };

  const updateHeader = () => {
    const headTitle = q('.head-title .title-text');
    const plaque = q('.plaque');
    const curEl = q('.cur-slide');
    const totalEl = q('.total-slides');
    const headTools = q('.head-tools');
    const slides = getSlides();
    const slide = slides[state.slide] || slides[0];

    if (state.fullscreen) {
      if (headTitle) headTitle.textContent = slide.label;
      setHeadSub(slide.id === 'sandbox'
        ? `${state.pastedItems.length} unit${state.pastedItems.length === 1 ? '' : 's'} · ${page.title}`
        : ((state.activeFrameIndex >= 0 && state.frames[state.activeFrameIndex]) ? `[Frame: ${state.frames[state.activeFrameIndex].title}]` : page.title));
      if (plaque) plaque.innerHTML = svg(ICON[slide.icon]);
      if (curEl) curEl.textContent = String(state.slide + 1);
      if (totalEl) totalEl.textContent = String(slides.length);
      if (headTools) headTools.hidden = slide.id !== 'md';
    } else {
      if (headTitle) headTitle.textContent = page.title;
      setHeadSub();
      if (plaque) plaque.innerHTML = svg(slide?.id === 'sandbox' ? ICON.clipboardText : ICON.sidebar);
      if (headTools) headTools.hidden = true;
    }
    const pasteHeadBtn = q('.paste-head-btn');
    if (pasteHeadBtn) {
      pasteHeadBtn.classList.toggle('on', slide?.id === 'sandbox' || state.pasteComposerOpen);
    }
  };

  const renderHead = () => {
    updateHeader();
    updatePasteUI();

    const frameBanner = q('.head-frame-banner');
    const frameName = q('.frame-name');
    if (frameBanner) {
      if (state.activeFrameIndex >= 0 && state.frames[state.activeFrameIndex]) {
        if (frameName) frameName.textContent = `· ${state.frames[state.activeFrameIndex].title}`;
        frameBanner.hidden = false;
      } else {
        frameBanner.hidden = true;
      }
    }

  };

  // The Details slide. It reads the whole page.
  const renderPageMeta = () => {
    const titleEl = q('.meta-title');
    const hrefEl = q('.meta-href');
    const descWrap = q('.meta-desc-wrap');
    const descElMeta = q('.meta-desc');
    const selEl = q('.meta-sel');

    if (titleEl) titleEl.textContent = getActiveDocTitle();
    if (hrefEl) hrefEl.textContent = getActiveDocHref();
    if (descWrap && descElMeta) {
      if (page.description) {
        descElMeta.textContent = page.description;
        descWrap.hidden = false;
      } else {
        descWrap.hidden = true;
      }
    }
    if (selEl) {
      if (state.sel) {
        selEl.textContent = state.sel.slice(0, 600);
        selEl.className = 'meta-sel quote';
      } else {
        selEl.textContent = 'Nothing selected. Select text on the page, then reopen.';
        selEl.className = 'meta-sel none';
      }
    }

    const scopesEl = q('.meta-scopes');
    if (scopesEl) {
      const frames = state.frames || [];
      const roots = state.shadowRoots || [];
      const readable = frames.filter(f => f.accessible);
      const sealed = frames.filter(f => !f.accessible);

      let summary = '1 main document';
      if (frames.length > 0) {
        summary += ` · ${frames.length} frame${frames.length > 1 ? 's' : ''} (${readable.length} readable, ${sealed.length} sealed)`;
      } else {
        summary += ' · 0 frames';
      }
      if (roots.length > 0) {
        summary += ` · ${roots.length} shadow root${roots.length > 1 ? 's' : ''}`;
      }

      let itemsHtml = `<div class="meta-scope-summary">${esc(summary)}</div><div class="meta-scope-list">`;
      const isMain = state.activeFrameIndex === -1;
      itemsHtml += `
        <div class="meta-scope-item${isMain ? ' active' : ''}">
          <div class="meta-scope-header">
            <span class="meta-scope-name">${svg(ICON.sidebar)} Top Window (Main)</span>
            <span class="meta-scope-badge main">MAIN</span>
          </div>
          <div class="meta-scope-url">${esc(location.href)}</div>
          <div class="meta-scope-stats">
            <span>${extractTextFromTree(document.body || document.documentElement).length.toLocaleString()} chars</span>
            ${!isMain ? `<button type="button" class="meta-scope-act" data-pick-frame="-1">Switch to Main</button>` : `<span class="meta-scope-active-label">${svg(ICON.check)}<span>Active Scope</span></span>`}
          </div>
        </div>`;

      frames.forEach(f => {
        const isAct = state.activeFrameIndex === f.index;
        itemsHtml += `
          <div class="meta-scope-item${isAct ? ' active' : ''}">
            <div class="meta-scope-header">
              <span class="meta-scope-name">${svg(ICON.cardsThree)} ${esc(f.title)}</span>
              <span class="meta-scope-badge ${f.accessible ? 'readable' : 'sealed'}">${f.accessible ? `${svg(ICON.check)}<span>READABLE</span>` : `${svg(ICON.lock)}<span>SEALED</span>`}</span>
            </div>
            <div class="meta-scope-url">${esc(f.href)}</div>
            <div class="meta-scope-stats">
              ${f.accessible
                ? `<span>${f.textLen.toLocaleString()} chars · ${f.linksCount} links</span>`
                : `<span>Cross-origin · Blocked by Same-Origin Policy</span>`}
              ${f.accessible
                ? (isAct
                    ? `<span class="meta-scope-active-label">${svg(ICON.check)}<span>Active Scope</span></span>`
                    : `<button type="button" class="meta-scope-act" data-pick-frame="${f.index}">Switch to Frame</button>`)
                : ''}
            </div>
          </div>`;
      });
      itemsHtml += `</div>`;
      scopesEl.innerHTML = itemsHtml;
    }

    showLog();

    const shadowEl = q('.meta-shadow');
    if (shadowEl) {
      const roots = state.shadowRoots || [];
      if (roots.length > 0) {
        const hostNames = [...new Set(roots.map(r => `<${r.tag}>`))].slice(0, 5).join(', ');
        const more = roots.length > 5 ? ` +${roots.length - 5} more` : '';
        shadowEl.textContent = `${roots.length} shadow root${roots.length > 1 ? 's' : ''} found (${hostNames}${more})`;
        shadowEl.className = 'meta-shadow';
      } else {
        shadowEl.textContent = 'None found on this page';
        shadowEl.className = 'meta-shadow none';
      }
    }
  };

  const showLog = async () => {
    let checked = '', kept = failures;
    if (hasRealGm) {
      try {
        checked = await gmGetFn('wt_launcher_checked') || '';
        kept = JSON.parse(await gmGetFn(FAILURES) || '[]');
      } catch {}
    }
    const wrapEl = q('.meta-log-wrap');
    if (!wrapEl) return;
    wrapEl.hidden = !checked && !kept.length;
    q('.meta-log').innerHTML = [
      checked && `Last good update check ${age(checked)}`,
      ...kept.slice().reverse().map(f => `${age(f.at)} · ${f.what}: ${f.why} · ${f.build}`),
    ].filter(Boolean).map(esc).join('<br>');
  };

  const toggleFullscreen = on => {
    state.fullscreen = typeof on === 'boolean' ? on : !state.fullscreen;
    panel.classList.toggle('fullscreen', state.fullscreen);
    syncStrip();
    const expandBtn = q('.expand-btn');
    const returnBtn = q('.return-btn');
    if (expandBtn) expandBtn.hidden = state.fullscreen;
    if (returnBtn) returnBtn.hidden = !state.fullscreen;
    updateHeader();
    requestAnimationFrame(() => {
      const track = q('.deck-track');
      if (track) {
        const w = track.clientWidth || window.innerWidth;
        track.scrollTo({ left: state.slide * w, behavior: 'auto' });
      }
    });
    syncSlideUI(state.slide);
    refresh();
  };

  // ---- Jina, a reader on someone else's server ---------------------------
  // It is sent the page's address, and an address can be a key: a private file
  // opened raw on GitHub has its token in the query. Why this one is not sent,
  // or '' when it may be.
  const addressKeptBack = href => {
    let u;
    try { u = new URL(href); } catch { return 'This address cannot be sent.'; }
    if (!/^https?:$/.test(u.protocol) || !u.hostname.includes('.') ||
        /^(\[|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)|\.(ts\.net|local|internal|lan|home\.arpa)$/i.test(u.hostname)) {
      return 'This page is on a private address, so the address was not sent to r.jina.ai.';
    }
    const key = [...u.searchParams.keys()].find(k => /token|secret|passw|signature|credential|(api|access|auth)_?key|sess(ion)?_?id|(^|[^a-z])(key|code|sig|auth|pwd|jwt|sid|session|ticket|otp)([^a-z]|$)/
      .test(k.replace(/([a-z\d])([A-Z])/g, '$1_$2').toLowerCase()));
    return key ? `This address has “${key}” in it, which may be a key to the page, so the address was not sent to r.jina.ai.` : '';
  };
  const jinaUrl = () => 'https://r.jina.ai/' + page.href.split('#')[0];

  const askJina = async () => {
    const asked = page.href;
    state.jinaBusy = true;
    try {
      const md = await fetchText(jinaUrl(), { Accept: 'text/markdown, text/plain, */*' }, LONG_READ);
      if (!md.trim()) throw new Error('its answer was empty');
      if (page.href === asked) state.jinaMd = md;
    } catch (err) {
      noteFailure('Jina', err);
      if (page.href === asked) {
        state.jinaError = (!gmXhrFn && err?.name === 'TypeError') ? 'this page lets nothing reach it' : (err?.message || 'no reason given');
      }
    } finally { state.jinaBusy = false; }
    // Kept above whatever is on screen by now, and drawn only if Jina still is.
    if (state.mdEngine === 'jina' && getSlideMeta().id === 'md') renderActiveSlide(state.slide);
  };

  const drawJina = () => {
    const statusEl = q('.md-status');
    const rawEl = q('.md-raw-wrap');
    const prevEl = q('.md-preview-wrap');
    const keptBack = addressKeptBack(page.href);
    if (state.jinaMd) {
      if (rawEl) rawEl.textContent = state.jinaMd;
      if (prevEl) prevEl.innerHTML = renderMarkdownToHtml(state.jinaMd);
      if (statusEl) statusEl.textContent = `${state.jinaMd.length.toLocaleString()} chars · r.jina.ai`;
      return;
    }
    const words = keptBack || (state.jinaError
      ? `Jina did not give the page: ${state.jinaError}. Tap Jina to ask again, or the arrow above to open it there.`
      : 'Sending this address to r.jina.ai and reading its answer…');
    if (rawEl) rawEl.textContent = words;
    if (prevEl) prevEl.innerHTML = `<p class="none">${esc(words)}</p>`;
    if (statusEl) statusEl.textContent = keptBack ? 'Not sent' : state.jinaError ? 'No page' : 'Reading…';
    if (!keptBack && !state.jinaError && !state.jinaBusy) askJina();
  };

  const renderSandbox = () => {
    const listEl = q('.sb-list');
    const jsonEl = q('.sb-json-wrap');
    const statusEl = q('.sb-status');
    const copyJsonBtn = q('.sb-copy-json-btn');
    const totalChars = state.pastedItems.reduce((acc, it) => acc + it.text.length, 0);

    if (statusEl) {
      statusEl.textContent = `${state.pastedItems.length} unit${state.pastedItems.length === 1 ? '' : 's'} · ${totalChars.toLocaleString()} chars`;
    }
    qa('[data-sb-view]').forEach(b => {
      b.classList.toggle('on', b.dataset.sbView === state.sandboxView);
    });
    if (copyJsonBtn) {
      copyJsonBtn.hidden = state.sandboxView !== 'json';
    }
    if (listEl) listEl.hidden = state.sandboxView !== 'cards';
    if (jsonEl) {
      jsonEl.hidden = state.sandboxView !== 'json';
      jsonEl.textContent = getSandboxJson();
    }

    if (!listEl) return;
    if (state.pastedItems.length === 0) {
      listEl.innerHTML = `
        <div class="sb-empty">
          <p class="none" style="margin:0">No units in Sandbox yet. Paste from clipboard or compose a unit.</p>
          <button type="button" class="empty-paste-cta" data-sb-empty-paste>${svg(ICON.clipboardText)}<span>Paste from Clipboard</span></button>
        </div>`;
      return;
    }

    listEl.innerHTML = state.pastedItems.map((item, idx) => {
      const unitName = getSandboxUnitName(item, idx);
      const linesCount = item.text.split('\n').length;
      return `
        <div class="sb-card" data-sb-idx="${idx}">
          <div class="sb-card-head">
            <span class="sb-idx">#${idx + 1}</span>
            <input type="text" class="sb-name-input" data-sb-name="${idx}" value="${esc(unitName)}" placeholder="${idx + 1}" aria-label="Unit ${idx + 1} name" title="Tap to rename unit" />
            <div class="sb-card-acts">
              <button type="button" class="sb-icon-btn" data-sb-autoname="${idx}" title="Cycle name: slug / title / index">${svg(ICON.tag)}</button>
              <button type="button" class="sb-icon-btn" data-sb-read="${idx}" title="Read this unit aloud">${svg(ICON.speakerHigh)}</button>
              <button type="button" class="sb-icon-btn${item.editing ? ' on' : ''}" data-sb-edit="${idx}" title="Edit or crop this unit">${svg(ICON.scissors)}</button>
              <button type="button" class="sb-icon-btn" data-sb-copy="${idx}" title="Copy this unit">${svg(ICON.copy)}</button>
              <button type="button" class="sb-icon-btn danger" data-sb-del="${idx}" title="Remove this unit">${svg(ICON.trash)}</button>
            </div>
          </div>
          <div class="sb-card-body">
            ${item.editing ? `
              <div class="sb-edit-wrap">
                <textarea class="sb-edit-ta" data-sb-ta="${idx}" rows="6">${esc(item.draft ?? item.text)}</textarea>
                <div class="sb-crop-bar">
                  <div class="sb-crop-tools">
                    <button type="button" class="tool-btn" data-sb-crop-keep="${idx}" title="Keep only the highlighted text in the editor">${svg(ICON.scissors)}<span>Crop to Selection</span></button>
                    <button type="button" class="tool-btn" data-sb-crop-cut="${idx}" title="Remove the highlighted text from the editor">${svg(ICON.x)}<span>Cut Selection</span></button>
                    <button type="button" class="tool-btn" data-sb-trim-top="${idx}" title="Remove first paragraph or line">Trim Top</button>
                    <button type="button" class="tool-btn" data-sb-trim-bot="${idx}" title="Remove last paragraph or line">Trim End</button>
                  </div>
                  <div class="sb-crop-saves">
                    <button type="button" class="tool-btn" data-sb-edit-cancel="${idx}">Cancel</button>
                    <button type="button" class="tool-btn on" data-sb-edit-save="${idx}">${svg(ICON.check)}<span>Save</span></button>
                  </div>
                </div>
              </div>
            ` : `
              <div class="sb-unit-preview md-prose">${renderMarkdownToHtml(item.text)}</div>
            `}
          </div>
          <div class="sb-card-foot">
            <span class="sb-foot-name">name: "${esc(unitName)}"</span>
            <span>${item.text.length.toLocaleString()} chars · ${linesCount} line${linesCount === 1 ? '' : 's'}</span>
          </div>
        </div>`;
    }).join('') + '<p class="none" style="margin:0">Kept until this page is reloaded.</p>';

    // Re-number data-tts-block sequentially across all Sandbox unit previews
    let gBlock = 0;
    listEl.querySelectorAll('[data-tts-block]').forEach(el => {
      el.setAttribute('data-tts-block', String(gBlock++));
    });
    syncActiveTtsHighlight();
  };

  // ---- Viewport DOM-to-Image Snapshot Engines (Canvas & SVG) ----------------
  // Both engines render the currently visible viewport while skipping #wt-launcher
  // so neither the FAB nor the open sidebar drawer appears in the captured image.
  const isTransparentBg = c => !c || c === 'transparent' || c === 'rgba(0, 0, 0, 0)';

  const drawRoundedRectPath = (ctx, x, y, w, h, r) => {
    const rad = Math.max(0, Math.min(r || 0, w / 2, h / 2));
    ctx.beginPath();
    if (rad > 0 && typeof ctx.roundRect === 'function') {
      ctx.roundRect(x, y, w, h, rad);
    } else if (rad > 0) {
      ctx.moveTo(x + rad, y);
      ctx.arcTo(x + w, y, x + w, y + h, rad);
      ctx.arcTo(x + w, y + h, x, y + h, rad);
      ctx.arcTo(x, y + h, x, y, rad);
      ctx.arcTo(x, y, x + w, y, rad);
      ctx.closePath();
    } else {
      ctx.rect(x, y, w, h);
    }
  };

  const applyTextTransform = (str, tt) => {
    if (tt === 'uppercase') return str.toUpperCase();
    if (tt === 'lowercase') return str.toLowerCase();
    if (tt === 'capitalize') return str.replace(/\b\w/g, c => c.toUpperCase());
    return str;
  };

  const renderViewportCanvas = async () => {
    const targetDoc = getActiveDoc();
    const win = targetDoc.defaultView || window;
    const vw = Math.max(320, Math.round(win.visualViewport?.width || win.innerWidth || 390));
    const vh = Math.max(240, Math.round(win.visualViewport?.height || win.innerHeight || 844));
    const dpr = Math.min(win.devicePixelRatio || 1, 2);

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(vw * dpr);
    canvas.height = Math.round(vh * dpr);
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);

    // 1. Base viewport background color
    const docEl = targetDoc.documentElement;
    const bodyEl = targetDoc.body;
    const htmlStyle = docEl ? win.getComputedStyle(docEl) : null;
    const bodyStyle = bodyEl ? win.getComputedStyle(bodyEl) : null;
    let baseBg = (bodyStyle && !isTransparentBg(bodyStyle.backgroundColor))
      ? bodyStyle.backgroundColor
      : ((htmlStyle && !isTransparentBg(htmlStyle.backgroundColor)) ? htmlStyle.backgroundColor : '');
    if (!baseBg) {
      const isDark = (htmlStyle?.colorScheme || '').includes('dark') ||
        win.matchMedia?.('(prefers-color-scheme: dark)')?.matches;
      baseBg = isDark ? '#121212' : '#ffffff';
    }
    ctx.fillStyle = baseBg;
    ctx.fillRect(0, 0, vw, vh);

    // 2. Collect visible elements intersecting viewport (skipping #wt-launcher)
    const SKIP_SNAP = /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|HEAD|META|LINK|TITLE|BR|WBR|SOURCE|TRACK|PARAM)$/;
    const items = [];
    let domOrder = 0;

    const collectTree = (node, depth = 0, stackZ = 0) => {
      if (!node || depth > 42 || items.length > 2600) return;
      if (node.nodeType === Node.ELEMENT_NODE) {
        if (node.id === ID || node.closest?.('#' + ID)) return;
        const tag = node.tagName.toUpperCase();
        if (SKIP_SNAP.test(tag)) return;

        const cs = win.getComputedStyle(node);
        if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) return;

        let z = stackZ;
        if (cs.position !== 'static' && cs.zIndex && cs.zIndex !== 'auto') {
          const parsedZ = parseInt(cs.zIndex, 10);
          if (!Number.isNaN(parsedZ)) z = Math.max(-1000, Math.min(100000, parsedZ));
        } else if (cs.position === 'fixed' || cs.position === 'sticky') {
          z = Math.max(z, 1);
        }

        const rect = node.getBoundingClientRect();
        const inView = rect.width > 0.5 && rect.height > 0.5 &&
          rect.bottom >= -4 && rect.top <= vh + 4 &&
          rect.right >= -4 && rect.left <= vw + 4;

        if (inView && tag !== 'HTML' && tag !== 'BODY') {
          items.push({ el: node, tag, cs, rect, z, order: domOrder++ });
        }

        if (tag === 'SVG') return;
        if (node.shadowRoot) {
          for (const sc of node.shadowRoot.childNodes) collectTree(sc, depth + 1, z);
        }
      }
      if (node.childNodes) {
        for (const c of node.childNodes) collectTree(c, depth + 1, stackZ);
      }
    };

    collectTree(bodyEl || docEl, 0, 0);
    items.sort((a, b) => (a.z !== b.z ? a.z - b.z : a.order - b.order));

    const range = targetDoc.createRange();
    let paintedEls = 0;
    let paintedTextLines = 0;

    for (const { el, tag, cs, rect } of items) {
      paintedEls++;
      ctx.save();
      const op = parseFloat(cs.opacity);
      if (!Number.isNaN(op) && op < 1) ctx.globalAlpha = Math.max(0.05, op);

      const radius = parseFloat(cs.borderTopLeftRadius) || 0;

      // Box shadow (outer drop shadow approximation)
      if (cs.boxShadow && cs.boxShadow !== 'none' && !cs.boxShadow.includes('inset')) {
        const colorMatch = cs.boxShadow.match(/rgba?\([^)]+\)|#[0-9a-fA-F]{3,8}/);
        if (colorMatch && !isTransparentBg(cs.backgroundColor)) {
          ctx.save();
          ctx.shadowColor = colorMatch[0];
          ctx.shadowBlur = 8;
          ctx.shadowOffsetY = 2;
          drawRoundedRectPath(ctx, rect.left, rect.top, rect.width, rect.height, radius);
          ctx.fillStyle = cs.backgroundColor;
          ctx.fill();
          ctx.restore();
        }
      }

      // Element background color
      if (!isTransparentBg(cs.backgroundColor)) {
        drawRoundedRectPath(ctx, rect.left, rect.top, rect.width, rect.height, radius);
        ctx.fillStyle = cs.backgroundColor;
        ctx.fill();
      } else if (cs.backgroundImage && cs.backgroundImage.includes('gradient(')) {
        const stopColors = cs.backgroundImage.match(/rgba?\([^)]+\)|#[0-9a-fA-F]{3,8}/g);
        if (stopColors && stopColors.length >= 2) {
          const grad = ctx.createLinearGradient(rect.left, rect.top, rect.right, rect.bottom);
          grad.addColorStop(0, stopColors[0]);
          grad.addColorStop(1, stopColors[stopColors.length - 1]);
          drawRoundedRectPath(ctx, rect.left, rect.top, rect.width, rect.height, radius);
          ctx.fillStyle = grad;
          ctx.fill();
        }
      }

      // Borders
      const bwT = parseFloat(cs.borderTopWidth) || 0;
      const bwR = parseFloat(cs.borderRightWidth) || 0;
      const bwB = parseFloat(cs.borderBottomWidth) || 0;
      const bwL = parseFloat(cs.borderLeftWidth) || 0;
      if (bwT > 0 && bwT === bwR && bwT === bwB && bwT === bwL && !isTransparentBg(cs.borderTopColor)) {
        drawRoundedRectPath(ctx, rect.left + bwT / 2, rect.top + bwT / 2, Math.max(0, rect.width - bwT), Math.max(0, rect.height - bwT), radius);
        ctx.strokeStyle = cs.borderTopColor;
        ctx.lineWidth = bwT;
        ctx.stroke();
      } else {
        if (bwT > 0 && !isTransparentBg(cs.borderTopColor)) {
          ctx.fillStyle = cs.borderTopColor;
          ctx.fillRect(rect.left, rect.top, rect.width, bwT);
        }
        if (bwB > 0 && !isTransparentBg(cs.borderBottomColor)) {
          ctx.fillStyle = cs.borderBottomColor;
          ctx.fillRect(rect.left, rect.bottom - bwB, rect.width, bwB);
        }
        if (bwL > 0 && !isTransparentBg(cs.borderLeftColor)) {
          ctx.fillStyle = cs.borderLeftColor;
          ctx.fillRect(rect.left, rect.top, bwL, rect.height);
        }
        if (bwR > 0 && !isTransparentBg(cs.borderRightColor)) {
          ctx.fillStyle = cs.borderRightColor;
          ctx.fillRect(rect.right - bwR, rect.top, bwR, rect.height);
        }
      }

      // Replaced media & form elements
      if (tag === 'HR') {
        ctx.fillStyle = !isTransparentBg(cs.borderTopColor) ? cs.borderTopColor : 'rgba(128,128,128,0.35)';
        ctx.fillRect(rect.left, rect.top, rect.width, Math.max(1, rect.height));
      } else if (tag === 'IMG' || tag === 'CANVAS' || tag === 'VIDEO') {
        let drewMedia = false;
        try {
          if (tag !== 'IMG' || (el.complete && el.naturalWidth > 0)) {
            ctx.save();
            drawRoundedRectPath(ctx, rect.left, rect.top, rect.width, rect.height, radius);
            ctx.clip();
            ctx.drawImage(el, rect.left, rect.top, rect.width, rect.height);
            ctx.restore();
            // Verify canvas was not tainted by cross-origin image
            ctx.getImageData(0, 0, 1, 1);
            drewMedia = true;
          }
        } catch {
          drewMedia = false;
        }
        if (!drewMedia) {
          ctx.save();
          drawRoundedRectPath(ctx, rect.left, rect.top, rect.width, rect.height, radius);
          ctx.fillStyle = 'rgba(128, 128, 128, 0.12)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(128, 128, 128, 0.28)';
          ctx.lineWidth = 1;
          ctx.stroke();
          const alt = clean(el.getAttribute?.('alt') || tag);
          if (alt && rect.width > 36 && rect.height > 18) {
            ctx.fillStyle = cs.color || '#666';
            ctx.font = '500 11px ui-sans-serif, system-ui, sans-serif';
            ctx.textBaseline = 'middle';
            ctx.fillText(alt.slice(0, 28), rect.left + 6, rect.top + rect.height / 2, Math.max(16, rect.width - 12));
          }
          ctx.restore();
        }
      } else if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
        const val = tag === 'SELECT'
          ? (el.options?.[el.selectedIndex]?.text || '')
          : (el.value || el.getAttribute('placeholder') || '');
        if (val && el.type !== 'checkbox' && el.type !== 'radio' && el.type !== 'hidden') {
          const padL = parseFloat(cs.paddingLeft) || 6;
          const padT = parseFloat(cs.paddingTop) || 4;
          const fSize = parseFloat(cs.fontSize) || 13;
          ctx.fillStyle = el.value ? (cs.color || '#222') : 'rgba(128,128,128,0.65)';
          ctx.font = `${cs.fontStyle || 'normal'} ${cs.fontWeight || '400'} ${fSize}px ${cs.fontFamily || 'sans-serif'}`;
          ctx.textBaseline = 'top';
          ctx.fillText(String(val).split('\n')[0].slice(0, 80), rect.left + padL, rect.top + padT, Math.max(16, rect.width - padL * 2));
        }
      }

      // Direct text node children via Range client rects
      const fSize = parseFloat(cs.fontSize) || 14;
      ctx.font = `${cs.fontStyle || 'normal'} ${cs.fontWeight || '400'} ${fSize}px ${cs.fontFamily || 'ui-sans-serif, system-ui, sans-serif'}`;
      ctx.fillStyle = cs.color || '#111';
      ctx.textBaseline = 'top';
      const tt = cs.textTransform || 'none';
      const hasUnderline = (cs.textDecorationLine || '').includes('underline');

      for (const child of el.childNodes) {
        if (child.nodeType !== Node.TEXT_NODE) continue;
        const raw = child.nodeValue;
        if (!raw || !raw.trim()) continue;
        try {
          range.selectNodeContents(child);
          const rects = range.getClientRects();
          if (!rects || rects.length === 0) continue;

          if (rects.length === 1) {
            const r = rects[0];
            if (r.width >= 1 && r.bottom >= 0 && r.top <= vh) {
              const txt = applyTextTransform(raw.replace(/\s+/g, ' ').trim(), tt);
              if (txt) {
                const y = r.top + Math.max(0, (r.height - fSize) * 0.25);
                ctx.fillText(txt, r.left, y, r.width + 4);
                if (hasUnderline) {
                  ctx.fillRect(r.left, r.bottom - 1.5, r.width, 1);
                }
                paintedTextLines++;
              }
            }
          } else {
            // Multi-line wrapped text node: group word tokens by vertical line position
            const tokenRe = /\S+\s*/g;
            let m;
            let lineText = '';
            let lineLeft = 0;
            let lineTop = null;
            let lineH = fSize;
            let lineRight = 0;

            const flushLine = () => {
              const t = applyTextTransform(lineText.replace(/\s+$/, ''), tt);
              if (t && lineTop !== null && lineTop + lineH >= 0 && lineTop <= vh) {
                const y = lineTop + Math.max(0, (lineH - fSize) * 0.25);
                const w = Math.max(12, lineRight - lineLeft);
                ctx.fillText(t, lineLeft, y, w + 8);
                if (hasUnderline) {
                  ctx.fillRect(lineLeft, lineTop + lineH - 1.5, w, 1);
                }
                paintedTextLines++;
              }
            };

            while ((m = tokenRe.exec(raw)) !== null) {
              range.setStart(child, m.index);
              range.setEnd(child, m.index + m[0].length);
              const wr = range.getBoundingClientRect();
              if (wr.width <= 0 && wr.height <= 0) continue;
              if (lineTop === null || Math.abs(wr.top - lineTop) > fSize * 0.45) {
                flushLine();
                lineText = m[0].replace(/\s+/g, ' ');
                lineLeft = wr.left;
                lineTop = wr.top;
                lineH = wr.height || fSize;
                lineRight = wr.right;
              } else {
                lineText += m[0].replace(/\s+/g, ' ');
                lineRight = Math.max(lineRight, wr.right);
              }
            }
            flushLine();
          }
        } catch {}
      }

      ctx.restore();
    }

    const dataUrl = canvas.toDataURL('image/png');
    const blob = await new Promise(res => {
      try { canvas.toBlob(b => res(b), 'image/png'); } catch { res(null); }
    });
    return {
      dataUrl,
      blob,
      meta: `${vw}×${vh} @${dpr}x · ${paintedEls} els · ${paintedTextLines} lines`,
    };
  };

  // SVG <foreignObject> viewport cloner: clones the live DOM (excluding #wt-launcher),
  // inlines computed styles on visible elements, shifts by (-scrollX, -scrollY),
  // and wraps in an SVG data URL that WebKit renders directly inside <img class="snap-img">.
  const renderViewportSvg = () => {
    const targetDoc = getActiveDoc();
    const win = targetDoc.defaultView || window;
    const vw = Math.max(320, Math.round(win.visualViewport?.width || win.innerWidth || 390));
    const vh = Math.max(240, Math.round(win.visualViewport?.height || win.innerHeight || 844));
    const sx = Math.round(win.scrollX || win.pageXOffset || 0);
    const sy = Math.round(win.scrollY || win.pageYOffset || 0);

    const bodyEl = targetDoc.body || targetDoc.documentElement;
    const clone = bodyEl.cloneNode(true);
    // The two lists below are matched by place, so both leave out the same.
    const GONE = '#' + ID + ', script, noscript, template, iframe';
    clone.querySelectorAll(GONE).forEach(n => n.remove());

    const KEY_PROPS = [
      'display', 'position', 'top', 'left', 'right', 'bottom', 'width', 'height',
      'margin', 'padding', 'background-color', 'color', 'font', 'line-height',
      'text-align', 'border', 'border-radius', 'box-sizing', 'flex', 'flex-direction',
      'align-items', 'justify-content', 'gap', 'grid-template-columns', 'overflow', 'opacity'
    ];

    const origEls = Array.from(bodyEl.querySelectorAll('*')).filter(el => !el.closest(GONE));
    const cloneEls = Array.from(clone.querySelectorAll('*'));
    const limit = Math.min(origEls.length, cloneEls.length, 900);

    for (let i = 0; i < limit; i++) {
      const o = origEls[i];
      const c = cloneEls[i];
      if (!o || !c) continue;
      const r = o.getBoundingClientRect();
      if (r.bottom < -100 || r.top > vh + 100) continue;
      const cs = win.getComputedStyle(o);
      let inline = '';
      for (const p of KEY_PROPS) {
        const v = cs.getPropertyValue(p);
        if (v) inline += `${p}:${v};`;
      }
      if (inline) c.setAttribute('style', inline);
      if (c.tagName === 'IMG') {
        const src = c.getAttribute('src') || '';
        if (src && !src.startsWith('data:')) {
          c.removeAttribute('src');
          c.removeAttribute('srcset');
        }
      }
    }

    const docCs = win.getComputedStyle(targetDoc.documentElement);
    const bodyCs = win.getComputedStyle(bodyEl);
    const bg = !isTransparentBg(bodyCs.backgroundColor)
      ? bodyCs.backgroundColor
      : (!isTransparentBg(docCs.backgroundColor) ? docCs.backgroundColor : '#ffffff');

    clone.setAttribute(
      'style',
      `margin:0;padding:${bodyCs.padding || '0'};background:${bg};color:${bodyCs.color || '#111'};` +
      `font:${bodyCs.font || '14px system-ui, sans-serif'};width:${vw}px;min-height:${vh}px;` +
      `transform:translate(${-sx}px, ${-sy}px);overflow:hidden;box-sizing:border-box;`
    );

    const serializer = new XMLSerializer();
    let xhtml = serializer.serializeToString(clone);
    if (!xhtml.includes('xmlns=')) {
      xhtml = xhtml.replace(/^<([a-zA-Z0-9_-]+)/, '<$1 xmlns="http://www.w3.org/1999/xhtml"');
    }

    const svgStr = `<svg xmlns="http://www.w3.org/2000/svg" width="${vw}" height="${vh}" viewBox="0 0 ${vw} ${vh}">` +
      `<rect width="100%" height="100%" fill="${esc(bg)}"/>` +
      `<foreignObject x="0" y="0" width="${vw}" height="${vh}">${xhtml}</foreignObject>` +
      `</svg>`;
    const dataUrl = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgStr);
    const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
    return {
      dataUrl,
      blob,
      meta: `${vw}×${vh} SVG foreignObject · ${limit} styled nodes`,
    };
  };

  const renderSnapSlide = async (force = false) => {
    const imgEl = q('.snap-img');
    const phEl = q('.snap-placeholder');
    const statusEl = q('.snap-status');
    const footEl = q('.snap-foot');

    qa('[data-snap-engine]').forEach(b => {
      b.classList.toggle('on', b.dataset.snapEngine === state.snapEngine);
    });

    if (!force && state.snapDataUrl) {
      if (imgEl) {
        imgEl.src = state.snapDataUrl;
        imgEl.hidden = false;
        imgEl.classList.toggle('zoom', !!state.snapZoom);
      }
      if (phEl) phEl.hidden = true;
      if (statusEl) statusEl.textContent = state.snapMeta;
      return;
    }

    if (state.snapBusy) return;
    state.snapBusy = true;
    if (statusEl) statusEl.textContent = 'Rendering…';
    if (phEl) {
      phEl.textContent = 'Rendering current viewport (excluding FAB & drawer)…';
      phEl.hidden = false;
    }

    try {
      const res = state.snapEngine === 'svg'
        ? renderViewportSvg()
        : await renderViewportCanvas();
      state.snapDataUrl = res.dataUrl;
      state.snapBlob = res.blob;
      state.snapMeta = res.meta;
      if (imgEl) {
        imgEl.src = res.dataUrl;
        imgEl.hidden = false;
        imgEl.classList.toggle('zoom', !!state.snapZoom);
      }
      if (phEl) phEl.hidden = true;
      if (statusEl) statusEl.textContent = res.meta;
      if (footEl) {
        footEl.textContent = state.snapEngine === 'svg'
          ? 'SVG <foreignObject> mode: clones live DOM with computed styles and shifts by scroll offset (#wt-launcher excluded). Tap image to zoom.'
          : 'Canvas 2D DOM + Range painter: walks visible elements and text line rects at Retina scale (#wt-launcher excluded). Tap image to zoom.';
      }
    } catch (err) {
      if (phEl) {
        phEl.textContent = `Render failed: ${err?.message || 'error'}`;
        phEl.hidden = false;
      }
      if (statusEl) statusEl.textContent = 'Render failed';
    } finally {
      state.snapBusy = false;
      refresh();
    }
  };

  // Only the Canvas picture is a kind of image a clipboard takes.
  const copySnapImage = async btnEl => {
    if (!state.snapDataUrl) await renderSnapSlide(true);
    try {
      if (!state.snapBlob || state.snapEngine !== 'canvas') throw new Error('not a PNG');
      internalCopy = true;
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': state.snapBlob })]);
      flash(btnEl, svg(ICON.check), 'copied');
    } catch (err) {
      if (state.snapEngine === 'canvas') noteFailure('image copy', err);
      flash(btnEl, 'Refused', 'refused');
      flash(q('.snap-status'), 'Image refused. Use Download.', '', 4000);
    } finally {
      setTimeout(() => { internalCopy = false; }, 120);
    }
  };

  const downloadSnapImage = async () => {
    if (!state.snapDataUrl) await renderSnapSlide(true);
    if (!state.snapDataUrl) return;
    const ext = state.snapEngine === 'svg' ? 'svg' : 'png';
    const a = document.createElement('a');
    a.href = state.snapDataUrl;
    a.download = `${pageSlug()}-viewport.${ext}`;
    a.click();
  };

  const renderActiveSlide = (i = state.slide) => {
    const slide = getSlides()[i] || getSlides()[0];

    switch (slide.id) {
      case 'props':
        renderPropsSlide();
        break;
      case 'md': {
        const rawEl = q('.md-raw-wrap');
        const prevEl = q('.md-preview-wrap');
        const textEl = q('.md-text-wrap');
        const statusEl = q('.md-status');

        const mayAsk = !addressKeptBack(page.href);
        qa('.jina-ext').forEach(a => {
          if (mayAsk) a.href = jinaUrl(); else a.removeAttribute('href');
          a.hidden = state.mdEngine !== 'jina' || !mayAsk;
        });
        root.querySelectorAll('[data-md-scope]').forEach(el => {
          const isFull = state.mdScope === 'full';
          el.hidden = state.mdEngine === 'jina';
          el.classList.toggle('on', isFull);
          el.setAttribute('aria-pressed', String(isFull));
          el.title = isFull ? 'Scope: Full page (tap for auto article)' : 'Scope: Auto article (tap for full page)';
        });

        if (state.mdEngine === 'text') {
          if (rawEl) rawEl.hidden = true;
          if (prevEl) prevEl.hidden = true;
          if (textEl) {
            textEl.hidden = false;
            const full = state.blocks.length
              ? state.blocks.join('\n\n')
              : (state.appendMode ? 'Nothing collected yet. Scroll the page.' : (state.text || ''));
            if (!full) {
              textEl.innerHTML = `<p class="none">No readable text found on this page.</p><button type="button" class="empty-paste-cta" data-empty-paste>${svg(ICON.clipboardText)}<span>Paste content into Sandbox</span></button>`;
            } else if (state.sel && full.includes(state.sel)) {
              const parts = full.split(state.sel);
              textEl.innerHTML = parts.map(esc).join(`<mark class="sel-highlight">${esc(state.sel)}</mark>`);
            } else {
              textEl.textContent = full;
            }
          }
          if (statusEl) {
            statusEl.textContent = state.blocks.length
              ? `${state.blocks.length} blocks · ${state.blockChars.toLocaleString()} chars`
              : `${(state.text || '').length.toLocaleString()} chars`;
          }
        } else {
          if (textEl) textEl.hidden = true;
          if (state.mdEngine === 'jina') {
            drawJina();
          } else {
            state.localMd = domToMarkdown();
            if (rawEl) rawEl.textContent = state.localMd;
            if (prevEl) {
              let html = renderMarkdownToHtml(state.localMd);
              if ((state.text || '').trim().length < 40 && !state.blocks.length) {
                html += `<div style="margin-top:.75rem"><button type="button" class="empty-paste-cta" data-empty-paste>${svg(ICON.clipboardText)}<span>Paste content into Sandbox</span></button></div>`;
              }
              prevEl.innerHTML = html;
            }
            if (statusEl) statusEl.textContent = `${state.localMd.length.toLocaleString()} chars`;
          }
          if (rawEl) rawEl.hidden = state.mdView !== 'raw';
          if (prevEl) {
            prevEl.hidden = state.mdView !== 'preview';
            prevEl.classList.toggle('tts-seekable', !!state.ttsOpen);
          }
        }
        root.querySelectorAll('.md-view-toggle').forEach(btn => {
          const isPreview = state.mdView === 'preview';
          btn.hidden = state.mdEngine === 'text';
          btn.classList.toggle('on', isPreview);
          btn.setAttribute('aria-pressed', String(isPreview));
          btn.title = isPreview ? 'Preview mode (click for raw Markdown)' : 'Raw mode (click for preview)';
        });
        root.querySelectorAll('[data-md-engine]').forEach(el => {
          el.classList.toggle('on', el.dataset.mdEngine === state.mdEngine);
        });
        syncActiveTtsHighlight();
        break;
      }
      case 'sel': {
        const quoteEl = q('.sel-quote');
        const countEl = q('.sel-count');
        const linksSec = q('.sel-links-section');
        const linksList = q('.sel-links-list');

        if (state.sel) {
          if (quoteEl) {
            quoteEl.textContent = state.sel;
            quoteEl.classList.remove('none');
          }
          const words = state.sel.trim().split(/\s+/).filter(Boolean).length;
          if (countEl) countEl.textContent = `${state.sel.length.toLocaleString()} chars · ${words.toLocaleString()} words`;

          let links = [];
          if (state.selHtml) {
            const div = document.createElement('div');
            div.innerHTML = state.selHtml;
            links = Array.from(div.querySelectorAll('a[href]')).map(a => ({
              href: a.href,
              text: clean(a.innerText) || a.href,
            })).filter(l => /^https?:/.test(l.href));
          }

          if (linksSec && linksList) {
            if (links.length) {
              linksList.innerHTML = links.map(l => `<li><a href="${esc(l.href)}" target="_blank" rel="noopener">${esc(l.text)}</a></li>`).join('');
              linksSec.hidden = false;
            } else {
              linksList.innerHTML = '';
              linksSec.hidden = true;
            }
          }
        } else {
          if (quoteEl) {
            quoteEl.textContent = 'No text currently selected on this page. Highlight text on the page and it will appear here.';
            quoteEl.classList.add('none');
          }
          if (countEl) countEl.textContent = '0 chars';
          if (linksSec) linksSec.hidden = true;
        }
        break;
      }
      case 'sandbox':
        renderSandbox();
        break;
      case 'shortcuts':
        renderShortcutLinks();
        if (!state.shortcutLinksLoaded && !state.shortcutLinksBusy) loadShortcutLinks(false);
        break;
      case 'links':
        renderLinks();
        break;
      case 'html': {
        const metaEl = q('.html-meta');
        const formattedWrap = q('.html-formatted-wrap');
        if (!state.formattedHtml) {
          const res = formatAndHighlightDom();
          state.formattedHtml = res.html;
          state.htmlLines = res.lines;
        }
        if (formattedWrap) {
          formattedWrap.innerHTML = state.formattedHtml;
          formattedWrap.hidden = false;
        }
        const sCount = (state.shadowRoots && state.shadowRoots.length) || 0;
        const fCount = (state.frames && state.frames.length) || 0;
        const sInfo = sCount ? ` · ${sCount} shadow root${sCount > 1 ? 's' : ''}` : '';
        const fInfo = fCount ? ` · ${fCount} frame${fCount > 1 ? 's' : ''}` : '';
        const scopeLabel = state.activeFrameIndex >= 0 && state.frames[state.activeFrameIndex]
          ? ` (${state.frames[state.activeFrameIndex].title})` : '';
        if (metaEl) metaEl.textContent = `${state.htmlLines} lines${scopeLabel}${sInfo}${fInfo}`;
        break;
      }
      case 'json':
        q('.json-content').textContent = getSlideText(i);
        break;
      case 'snap':
        renderSnapSlide(false);
        break;
      case 'meta':
        renderPageMeta();
        break;
    }
    refresh();
  };

  const syncSlideTabsAndDots = i => {
    const slides = getSlides();
    if (i < 0 || i >= slides.length) return;
    state.slide = i;
    updateHeader();

    const visibleTabs = Array.from(root.querySelectorAll('.deck-tab:not([hidden])'));
    visibleTabs.forEach((t, idx) => {
      t.classList.toggle('on', idx === i);
      if (idx === i && !state.fullscreen) {
        const bar = q('.deck-bar');
        if (bar) {
          const tabLeft = t.offsetLeft;
          const tabWidth = t.offsetWidth;
          const barScroll = bar.scrollLeft;
          const barWidth = bar.clientWidth;
          if (tabLeft < barScroll) {
            bar.scrollTo({ left: Math.max(0, tabLeft - 8), behavior: 'smooth' });
          } else if (tabLeft + tabWidth > barScroll + barWidth) {
            bar.scrollTo({ left: tabLeft + tabWidth - barWidth + 8, behavior: 'smooth' });
          }
        }
      }
    });
    const visibleSlides = Array.from(root.querySelectorAll('.deck-slide:not([hidden])'));
    visibleSlides.forEach((s, idx) => {
      s.classList.toggle('active', idx === i);
    });
    const visibleDots = Array.from(root.querySelectorAll('.pager .dot:not([hidden])'));
    visibleDots.forEach((d, idx) => {
      d.classList.toggle('on', idx === i);
    });
  };

  const syncSlideUI = i => {
    syncSlideTabsAndDots(i);
    renderActiveSlide(i);
  };

  // A tap on a tab draws its slide and then moves the row there. The slides that
  // pass on the way are not drawn: each has work of its own, a request or a
  // picture. A finger on the row, or a move that never arrives, ends this.
  let heading = -1, headingEnds = 0;
  const headFor = i => {
    heading = i;
    clearTimeout(headingEnds);
    headingEnds = setTimeout(() => { heading = -1; followTrack(); }, 1500);
  };
  const goToSlide = (i, smooth = true) => {
    const slides = getSlides();
    if (i < 0 || i >= slides.length) return;
    const track = q('.deck-track');
    if (track) {
      const w = track.clientWidth || window.innerWidth;
      headFor(i);
      track.scrollTo({ left: i * w, behavior: smooth ? 'smooth' : 'auto' });
    }
    syncSlideUI(i);
  };

  // ---- The ways out, in the drawer's menu --------------------------------
  // Worked out when the menu opens, since nothing reads them before, and again
  // when the slide under it is drawn. iOS opens Shortcuts only from a tap on a
  // real link, so a row says "Preparing…" until it has one. Packing can end
  // late: only the newest question may answer. A capture that no link can carry
  // is never a dead row: its tap copies the record.
  let waysTurn = 0;
  let store = { record: '', to: '' };
  const setRow = (el, name, { label, sub, href = '', off = false }) => {
    relabel(q(`.${name}-menu-label`), label);
    q(`.${name}-menu-sub`).textContent = sub;
    if (href) el.href = href; else el.removeAttribute('href');
    el.classList.toggle('off', off);
  };
  const prepareWays = async () => {
    const turn = ++waysTurn;
    const slide = getSlideMeta();
    const text = getSlideText();
    const file = `${pageSlug()}-${slide.id}`;
    const size = text.length > 10000 ? `${Math.round(text.length / 1024)} KB` : `${text.length.toLocaleString()} chars`;
    const nothing = !text.trim();
    const waiting = { sub: nothing ? 'Nothing on this slide yet' : 'Preparing…', off: true };
    setRow(btnStage, 'stage', { label: 'Open in Stage', ...waiting });
    setRow(btnStore, 'store', { label: 'Log via Shortcut', ...waiting });
    store = { record: '', to: '' };
    if (nothing) return;

    const payload = buildCapturePayload(text);
    const record = JSON.stringify(payload, null, 2);
    const direct = shortcutUrl(payload);
    const fits = direct.length <= SEND_MAX;
    if (fits) {
      store = { record, to: 'Shortcuts' };
      setRow(btnStore, 'store', { label: 'Log via Shortcut', sub: `Runs Log-Repo · ${slide.label}`, href: direct });
    } else setRow(btnStore, 'store', { label: 'Stage to private repo', ...waiting });

    const staged = await packToStage(`${file}.${slide.ext}`, text);
    if (turn !== waysTurn) return;
    setRow(btnStage, 'stage', staged
      ? { label: 'Open in Stage', sub: `Send ${slide.label} (${size})`, href: staged }
      : { label: 'Open in Stage', sub: `${size} · too large for URL`, off: true });
    if (fits) return;
    const captured = await packToStage(`${file}.json`, record, 'mehrlander/web-tools-private:captures');
    if (turn !== waysTurn) return;
    store = { record, to: captured ? 'Stage' : '' };
    setRow(btnStore, 'store', captured
      ? { label: 'Stage to private repo', sub: `Too large for Log-Repo (${size}) · stages instead`, href: captured }
      : { label: 'Copy the record', sub: `Too large to send (${size}) · tap to copy it` });
  };

  const refresh = () => {
    if (state.headMenuOpen) prepareWays();
    const linksCount = q('.links-count');
    if (linksCount) linksCount.textContent = `${state.picked.size}/${getActiveLinks().length} picked`;
  };

  const renderLinks = () => {
    const activeLinks = getActiveLinks();
    list.innerHTML = activeLinks.map(({ href, text }, i) => `
      <button class="link${state.picked.has(href) ? ' on' : ''}" data-i="${i}">
        <span class="box">${svg(ICON.check)}</span>
        <span><i>${esc(text)}</i><u>${esc(href.replace(/^https?:\/\//, ''))}</u></span>
      </button>`).join('') ||
      '<p class="none">No links found.</p>';
  };

  const renderShortcutLinks = () => {
    const container = q('[data-shortcuts-list]');
    const statusEl = q('.shortcuts-status');
    const refreshBtn = q('[data-shortcuts-refresh]');
    if (statusEl) {
      statusEl.textContent = state.shortcutLinksStatus ||
        (state.shortcutLinksBusy && !state.shortcutLinks.length
          ? 'Loading…'
          : `${state.shortcutLinks.length} link${state.shortcutLinks.length === 1 ? '' : 's'}`);
    }
    if (refreshBtn) refreshBtn.disabled = !!state.shortcutLinksBusy;
    if (!container) return;

    const errHtml = state.shortcutLinksError
      ? `<p class="shortcuts-error">${esc(state.shortcutLinksError)}</p>`
      : '';
    if (!state.shortcutLinks.length) {
      container.innerHTML = errHtml + `<p class="none">${state.shortcutLinksBusy ? 'Loading shortcuts…' : 'No shortcut links available.'}</p>`;
      return;
    }
    container.innerHTML = errHtml + state.shortcutLinks.map(item => {
      const isShortcut = /^shortcuts:\/\//i.test(item.url);
      // Same-tab anchors for shortcuts:// prevent Safari from opening a blank tab behind the handoff.
      const attrs = isShortcut ? '' : ' target="_blank" rel="noopener noreferrer"';
      const iconSvg = svg(isShortcut ? ICON.play : ICON.out);
      const noteText = item.note || item.url;
      return `<a class="shortcut-row" data-shortcut-item href="${esc(item.url)}"${attrs}>` +
        `<span class="shortcut-row-icon" aria-hidden="true">${iconSvg}</span>` +
        `<span class="shortcut-row-body"><span class="shortcut-row-label">${esc(item.label)}</span>` +
        `<span class="shortcut-row-note">${esc(noteText)}</span></span></a>`;
    }).join('');
  };

  const loadShortcutLinks = async (force = false) => {
    if (state.shortcutLinksBusy) return;
    if (!force && !state.shortcutLinksLoaded) {
      try {
        const cachedRaw = await readGm(SHORTCUT_LINKS_CACHE_KEY);
        const cached = cachedRaw ? parseShortcutLinks(cachedRaw) : [];
        if (cached.length) {
          state.shortcutLinks = cached;
          state.shortcutLinksStatus = `${cached.length} cached`;
          renderShortcutLinks();
        }
      } catch {}
    }

    state.shortcutLinksBusy = true;
    state.shortcutLinksError = '';
    state.shortcutLinksStatus = state.shortcutLinks.length ? 'Refreshing…' : 'Loading…';
    renderShortcutLinks();

    try {
      const raw = await fetchText(SHORTCUT_LINKS_URL + '?_=' + Date.now(), { Accept: 'application/json, */*' });
      const items = parseShortcutLinks(raw);
      state.shortcutLinks = items;
      state.shortcutLinksLoaded = true;
      state.shortcutLinksError = '';
      state.shortcutLinksStatus = `${items.length} link${items.length === 1 ? '' : 's'}`;
      writeGm(SHORTCUT_LINKS_CACHE_KEY, JSON.stringify(items)).catch(() => {});
    } catch (err) {
      noteFailure('shortcut links', err);
      state.shortcutLinksError = state.shortcutLinks.length
        ? `Refresh failed (showing cached): ${err.message || 'offline'}`
        : `Could not load links: ${err.message || 'offline'}`;
      state.shortcutLinksStatus = state.shortcutLinks.length
        ? `${state.shortcutLinks.length} cached`
        : 'Offline';
    } finally {
      state.shortcutLinksBusy = false;
      renderShortcutLinks();
      const cur = getSlides()[state.slide];
      if (cur && cur.id === 'shortcuts') refresh();
    }
  };

  // ---- Read Aloud Player & Customizer -------------------------------------
  // Uses cancel-and-remember by chunk index for pause/resume (since iOS Safari
  // speechSynthesis.pause() wedges the queue) and a generation counter so
  // cancelled utterances never double-advance.
  const synth = typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null;
  let ttsQueue = [];
  let ttsChunkBlocks = [];
  let ttsBlockFirstChunk = new Map();
  let ttsGen = 0;
  let ttsVoices = [];

  const populateVoices = () => {
    if (!synth) return;
    try {
      const list = synth.getVoices() || [];
      if (!list.length) return;
      ttsVoices = list;
      const sel = q('.tts-voice-select');
      if (!sel) return;
      const current = state.ttsOpts.voice || '';
      const sorted = list.slice().sort((a, b) => {
        const aEn = /^en/i.test(a.lang) ? 0 : 1;
        const bEn = /^en/i.test(b.lang) ? 0 : 1;
        if (aEn !== bEn) return aEn - bEn;
        return a.name.localeCompare(b.name);
      });
      sel.innerHTML = `<option value="">System Default Voice</option>` +
        sorted.map(v => `<option value="${esc(v.voiceURI || v.name)}"${(v.voiceURI === current || v.name === current) ? ' selected' : ''}>${esc(v.name)} (${esc(v.lang)})</option>`).join('');
    } catch {}
  };
  if (synth) {
    populateVoices();
    try { synth.addEventListener?.('voiceschanged', populateVoices); } catch {}
  }

  const getSpeakableMarkdown = () => {
    const slide = getSlides()[state.slide] || getSlides()[0];
    if (slide.id === 'sandbox' && state.pastedItems.length > 0) {
      return getHeldPasteText();
    }
    if (slide.id === 'sel' && state.sel) return state.sel;
    if (state.mdEngine === 'text') return getPlainPageText();
    if (state.mdEngine === 'jina' && state.jinaMd) return state.jinaMd;
    return state.localMd || domToMarkdown();
  };

  const getActiveTtsContainer = () => {
    const slide = getSlides()[state.slide] || getSlides()[0];
    if (slide.id === 'sandbox' && state.sandboxView === 'cards') return q('.sb-list');
    if (slide.id === 'md' && state.mdEngine !== 'text' && state.mdView === 'preview') return q('.md-preview-wrap');
    return null;
  };

  const buildTtsQueueFromPreview = () => {
    ttsQueue = [];
    ttsChunkBlocks = [];
    ttsBlockFirstChunk = new Map();

    const container = getActiveTtsContainer();
    const blockEls = container ? Array.from(container.querySelectorAll('[data-tts-block]')) : [];

    if (blockEls.length > 0) {
      for (const el of blockEls) {
        const bIdx = parseInt(el.getAttribute('data-tts-block'), 10);
        const tag = el.tagName.toUpperCase();
        let rawBlock = '';
        if (tag === 'PRE') {
          if (state.ttsOpts.codeMode === 'skip') continue;
          if (state.ttsOpts.codeMode === 'announce') rawBlock = 'Code block omitted.';
          else rawBlock = el.textContent || '';
        } else if (tag === 'BLOCKQUOTE') {
          if (!state.ttsOpts.quotes) continue;
          rawBlock = el.innerText || el.textContent || '';
        } else if (el.classList.contains('md-table-wrap')) {
          if (!state.ttsOpts.tables) continue;
          rawBlock = Array.from(el.querySelectorAll('tr')).map(tr =>
            Array.from(tr.querySelectorAll('th, td')).map(c => clean(c.textContent)).filter(Boolean).join(', ')
          ).join('. ');
        } else {
          rawBlock = el.innerText || el.textContent || '';
        }
        const cleaned = speechText(rawBlock, state.ttsOpts);
        const cList = ttsChunks(cleaned, 180);
        if (cList.length > 0) {
          ttsBlockFirstChunk.set(bIdx, ttsQueue.length);
          for (const c of cList) {
            ttsQueue.push(c);
            ttsChunkBlocks.push(bIdx);
          }
        }
      }
    }

    if (ttsQueue.length === 0) {
      const md = getSpeakableMarkdown();
      const cleaned = speechText(md, state.ttsOpts);
      const cList = ttsChunks(cleaned, 180);
      for (const c of cList) {
        ttsQueue.push(c);
        ttsChunkBlocks.push(-1);
      }
    }
    state.ttsTotal = ttsQueue.length;
  };

  const syncActiveTtsHighlight = () => {
    const activeBlock = (state.ttsState !== 'idle' && state.ttsIdx >= 0 && state.ttsIdx < ttsChunkBlocks.length)
      ? ttsChunkBlocks[state.ttsIdx]
      : -1;
    const activeContainer = getActiveTtsContainer();
    [q('.md-preview-wrap'), q('.sb-list')].filter(Boolean).forEach(wrap => {
      const isTarget = wrap === activeContainer;
      wrap.querySelectorAll('.md-prose').forEach(p => p.classList.toggle('tts-seekable', !!(isTarget && state.ttsOpen)));
      if (wrap.classList.contains('md-prose')) {
        wrap.classList.toggle('tts-seekable', !!(isTarget && state.ttsOpen));
      }
      wrap.querySelectorAll('[data-tts-block]').forEach(el => {
        const bIdx = parseInt(el.getAttribute('data-tts-block'), 10);
        const isAct = isTarget && bIdx === activeBlock && activeBlock >= 0;
        el.classList.toggle('tts-active', isAct);
        if (isAct && state.ttsState === 'playing') {
          try { el.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch {}
        }
      });
    });
  };

  const updateTtsUI = () => {
    const panelEl = q('.tts-panel');
    const settingsEl = q('.tts-settings');
    const playBtn = q('.tts-play-btn');
    const prevBtn = q('.tts-prev-btn');
    const nextBtn = q('.tts-next-btn');
    const stopBtn = q('.tts-stop-btn');
    const statusEl = q('.tts-status');
    const rateBtn = q('.tts-rate-btn');
    const cfgBtn = q('.tts-cfg-btn');
    const headBtn = q('.tts-head-btn');

    const active = state.ttsState === 'playing' || state.ttsState === 'paused';
    if (panelEl) panelEl.hidden = !state.ttsOpen;
    if (settingsEl) settingsEl.hidden = !state.ttsSettingsOpen;
    if (cfgBtn) cfgBtn.classList.toggle('on', !!state.ttsSettingsOpen);
    if (headBtn) headBtn.classList.toggle('on', state.ttsOpen || active);

    if (playBtn) {
      playBtn.innerHTML = svg(state.ttsState === 'playing' ? ICON.pause : ICON.play);
      playBtn.title = state.ttsState === 'playing' ? 'Pause' : 'Play';
    }
    if (prevBtn) prevBtn.disabled = !active || state.ttsIdx <= 0;
    if (nextBtn) nextBtn.disabled = !active || state.ttsIdx >= state.ttsTotal - 1;
    if (stopBtn) stopBtn.disabled = !active;
    if (rateBtn) rateBtn.textContent = `${state.ttsOpts.rate}x`;

    if (statusEl) {
      if (!synth) {
        statusEl.textContent = 'Speech synthesis unavailable';
      } else if (state.ttsState === 'playing') {
        statusEl.textContent = `Reading ${state.ttsIdx + 1} / ${state.ttsTotal}`;
      } else if (state.ttsState === 'paused') {
        statusEl.textContent = `Paused at ${state.ttsIdx + 1} / ${state.ttsTotal}`;
      } else if (state.ttsError) {
        statusEl.textContent = `Could not read aloud: ${state.ttsError}. Tap play again.`;
      } else if (state.ttsTotal > 0) {
        statusEl.textContent = `Ready · ${state.ttsTotal} chunk${state.ttsTotal === 1 ? '' : 's'} (tap paragraph to seek)`;
      } else {
        statusEl.textContent = 'No speakable text found';
      }
    }

    qa('[data-tts-rates] [data-rate]').forEach(b => {
      b.classList.toggle('on', parseFloat(b.dataset.rate) === state.ttsOpts.rate);
    });
    qa('[data-tts-codemode] [data-code]').forEach(b => {
      b.classList.toggle('on', b.dataset.code === state.ttsOpts.codeMode);
    });
    qa('[data-tts-opt]').forEach(b => {
      const k = b.dataset.ttsOpt;
      b.classList.toggle('on', !!state.ttsOpts[k]);
    });

    syncActiveTtsHighlight();
  };

  const speakCurrentChunk = myGen => {
    if (!synth || myGen !== ttsGen) return;
    if (state.ttsIdx < 0 || state.ttsIdx >= ttsQueue.length) {
      state.ttsState = 'idle';
      state.ttsIdx = -1;
      updateTtsUI();
      return;
    }
    const u = new SpeechSynthesisUtterance(ttsQueue[state.ttsIdx]);
    u.rate = state.ttsOpts.rate || 1;
    if (state.ttsOpts.voice && ttsVoices.length) {
      const v = ttsVoices.find(x => x.voiceURI === state.ttsOpts.voice || x.name === state.ttsOpts.voice);
      if (v) u.voice = v;
    }
    u.onend = () => {
      if (myGen !== ttsGen || state.ttsState !== 'playing') return;
      state.ttsIdx++;
      updateTtsUI();
      speakCurrentChunk(myGen);
    };
    u.onerror = e => {
      if (myGen !== ttsGen || e.error === 'interrupted' || e.error === 'canceled') return;
      noteFailure('reading aloud', e.error);
      state.ttsError = e.error || 'no reason given';
      state.ttsState = 'idle';
      state.ttsIdx = -1;
      updateTtsUI();
    };
    synth.speak(u);
    updateTtsUI();
  };

  const ttsPlay = (startIndex = 0) => {
    if (!synth) return;
    state.ttsError = '';
    populateVoices();
    buildTtsQueueFromPreview();
    ttsGen++;
    synth.cancel();
    if (!ttsQueue.length) {
      state.ttsState = 'idle';
      state.ttsIdx = -1;
      updateTtsUI();
      return;
    }
    state.ttsIdx = Math.max(0, Math.min(ttsQueue.length - 1, startIndex));
    state.ttsState = 'playing';
    speakCurrentChunk(ttsGen);
  };

  const ttsPause = () => {
    if (!synth || state.ttsState !== 'playing') return;
    ttsGen++;
    synth.cancel();
    state.ttsState = 'paused';
    updateTtsUI();
  };

  const ttsResume = () => {
    if (!synth || state.ttsState !== 'paused') return;
    ttsGen++;
    synth.cancel();
    state.ttsState = 'playing';
    speakCurrentChunk(ttsGen);
  };

  const ttsStop = () => {
    if (synth) {
      ttsGen++;
      synth.cancel();
    }
    state.ttsState = 'idle';
    state.ttsIdx = -1;
    updateTtsUI();
  };

  const ttsStep = delta => {
    if (!ttsQueue.length) return;
    const nextIdx = Math.max(0, Math.min(ttsQueue.length - 1, (state.ttsIdx < 0 ? 0 : state.ttsIdx) + delta));
    state.ttsIdx = nextIdx;
    if (state.ttsState === 'playing') {
      ttsGen++;
      synth?.cancel();
      speakCurrentChunk(ttsGen);
    } else {
      state.ttsState = 'paused';
      updateTtsUI();
    }
  };

  const rebuildAndSyncTts = (restartIfPlaying = true) => {
    const wasPlaying = state.ttsState === 'playing';
    const wasPaused = state.ttsState === 'paused';
    const prevBlock = (state.ttsIdx >= 0 && state.ttsIdx < ttsChunkBlocks.length) ? ttsChunkBlocks[state.ttsIdx] : -1;
    buildTtsQueueFromPreview();
    if (wasPlaying && restartIfPlaying) {
      const targetChunk = (prevBlock >= 0 && ttsBlockFirstChunk.has(prevBlock))
        ? ttsBlockFirstChunk.get(prevBlock)
        : Math.min(Math.max(0, state.ttsIdx), Math.max(0, ttsQueue.length - 1));
      ttsPlay(targetChunk);
    } else if (wasPaused) {
      state.ttsIdx = Math.min(Math.max(0, state.ttsIdx), Math.max(0, ttsQueue.length - 1));
      updateTtsUI();
    } else {
      updateTtsUI();
    }
  };

  const startReadingCurrent = (autoPlay = true, startChunk = 0) => {
    state.ttsOpen = true;
    populateVoices();
    buildTtsQueueFromPreview();
    updateTtsUI();
    if (autoPlay) {
      if (state.ttsState === 'paused' && startChunk === 0) ttsResume();
      else ttsPlay(startChunk);
    }
  };

  // One read of the page, run on the first open and by the header's refresh.
  // Ticked links survive it: state.picked holds addresses, so a link still on
  // the page comes back ticked and one that has gone simply stops being listed.
  const readPage = (draw = true) => {
    Object.assign(page, identity());
    state.localMd = null;
    state.jinaMd = null;
    state.jinaError = '';
    state.formattedHtml = null;
    state.snapDataUrl = '';
    state.snapBlob = null;
    state.shadowRoots = findShadowRoots();
    state.frames = findFrames();
    readLinks();
    if (state.appendMode) {
      collectBlocks();
    } else if (!state.blocks.length) {
      state.text = readText();
    }
    if (!draw) return;
    renderHead();
    renderActiveSlide(state.slide);
  };

  const getActiveSelection = () => {
    const s = window.getSelection?.();
    if (s && s.toString().trim()) return s;
    const active = document.activeElement;
    if (active?.shadowRoot?.getSelection) {
      const shadowSel = active.shadowRoot.getSelection();
      if (shadowSel && shadowSel.toString().trim()) return shadowSel;
    }
    if (state.activeFrameIndex >= 0 && state.frames && state.frames[state.activeFrameIndex]?.doc) {
      try {
        const frameWin = state.frames[state.activeFrameIndex].el?.contentWindow;
        const frameSel = frameWin?.getSelection?.();
        if (frameSel && frameSel.toString().trim()) return frameSel;
      } catch {}
    }
    return s || null;
  };

  const highlightOnPage = on => {
    if (typeof Highlight === 'undefined' || !CSS?.highlights) return;
    if (!on) {
      CSS.highlights.delete('wt-selection');
      return;
    }
    const s = getActiveSelection();
    if (s && s.rangeCount > 0 && !s.isCollapsed) {
      try {
        let style = document.getElementById('wt-highlight-style');
        if (!style) {
          style = document.createElement('style');
          style.id = 'wt-highlight-style';
          style.textContent = `::highlight(wt-selection) { background-color: rgba(59, 130, 246, 0.35); color: inherit; }`;
          document.head?.appendChild(style);
        }
        const range = s.getRangeAt(0).cloneRange();
        CSS.highlights.set('wt-selection', new Highlight(range));
      } catch {}
    }
  };

  // Built on the first open rather than at mount, for the reason the fab builds
  // its own body late: the launcher is on every page, the drawer on few.
  let read = false;
  let lastOpenedWithSel = false;

  // Read when the drawer or the hold menu opens, not when the launcher mounts: a
  // page load has no selection, and the one made a moment ago is the one meant.
  const readSelection = () => {
    const selObj = getActiveSelection();
    const sel = { text: tidy(String(selObj || '')), html: '' };
    if (selObj && selObj.rangeCount > 0 && !selObj.isCollapsed) {
      try {
        const div = document.createElement('div');
        div.appendChild(selObj.getRangeAt(0).cloneContents());
        sel.html = div.innerHTML;
      } catch {}
    }
    return sel;
  };

  const openDrawer = (sel = readSelection()) => {
    state.sel = sel.text;
    state.selHtml = sel.html;
    state.localMd = null;
    highlightOnPage(true);
    if (!read) takeCarried();
    if (!read || page.href !== location.href) { readPage(false); read = true; }
    readSettings().then(() => { if (state.autoCheck) checkBuild(); });
    refreshBridgeUrl().catch(() => {});

    const hasSel = !!(state.sel && state.sel.trim());
    syncDynamicSlides();
    const slides = getSlides();
    if (hasSel) {
      const selIdx = slides.findIndex(s => s.id === 'sel');
      if (selIdx >= 0) state.slide = selIdx;
      lastOpenedWithSel = true;
    } else if (state.propsItems.length > 0 && !state.propsAutoSelected) {
      const pIdx = slides.findIndex(s => s.id === 'props');
      if (pIdx >= 0) state.slide = pIdx;
      state.propsAutoSelected = true;
      lastOpenedWithSel = false;
    } else if (lastOpenedWithSel) {
      state.slide = 0;
      lastOpenedWithSel = false;
    } else {
      if (state.slide >= slides.length) {
        state.slide = 0;
      }
    }

    renderHead();
    syncSlideUI(state.slide);
    panel.classList.add('open');
    syncStrip();
    layer.classList.add('open');
    btn.classList.add('on');
    embedIntoPlaque(true);
    const bd = q('.backdrop');
    if (bd) bd.hidden = false;
    requestAnimationFrame(() => {
      const track = q('.deck-track');
      if (track) {
        const w = track.clientWidth || window.innerWidth;
        track.scrollTo({ left: state.slide * w, behavior: 'auto' });
      }
    });
  };

  const closeDrawer = () => {
    highlightOnPage(false);
    setHeadMenu(false);
    unembedFromPlaque(true);
    panel.classList.remove('open');
    syncStrip();
    panel.classList.remove('fullscreen');
    layer.classList.remove('open');
    state.fullscreen = false;
    const expandBtn = q('.expand-btn');
    const returnBtn = q('.return-btn');
    if (expandBtn) expandBtn.hidden = false;
    if (returnBtn) returnBtn.hidden = true;
    updateHeader();
    btn.classList.remove('on');
    const bd = q('.backdrop');
    if (bd) bd.hidden = true;
  };

  const spin = el => el?.querySelector('svg')?.animate([{ transform: 'rotate(0)' }, { transform: 'rotate(360deg)' }], 400);

  const dropCollected = () => {
    state.blocks = [];
    state.blockChars = 0;
    state.collectFull = false;
    state.places = new WeakMap();
    state.seen.clear();
    state.seenLinks.clear();
    state.links = [];
  };

  // Adds what is on the page now to what is collected. It never clears: Clear
  // and Recapture page do that.
  const collectMore = () => {
    const added = collectBlocks();
    readLinks();
    state.localMd = null;
    state.formattedHtml = null;
    state.snapDataUrl = '';
    state.snapBlob = null;
    renderActiveSlide(state.slide);
    updateMergeUI();
    return added;
  };

  const doRecapture = (isManual = true) => {
    const recapLabel = q('.recapture-menu-label');
    spin(q('.btn-recapture'));

    if (!state.appendMode) {
      dropCollected();
      readPage();
      if (isManual) flash(recapLabel, 'Recaptured', '', 1800);
    } else {
      const added = collectMore();
      if (isManual) flash(recapLabel, `Collected +${added} blocks`, '', 1800);
    }
    updateMergeUI();
  };

  q('.more-btn')?.addEventListener('click', e => {
    e.stopPropagation();
    setHeadMenu();
  });

  panel?.addEventListener('click', e => {
    if (state.headMenuOpen && !e.target.closest('.head-menu') && !e.target.closest('.more-btn')) {
      setHeadMenu(false);
    }
  });

  q('.head-sub')?.addEventListener('click', async () => {
    const headSubSpan = q('.head-sub-host');
    if (headSubSpan && headSubSpan.textContent.includes('reload')) {
      reloadPage();
      return;
    }
    if (headSubSpan) setHeadSub('Checking for updates…');
    await checkBuild(true);
    if (headSubSpan) {
      setTimeout(() => {
        if (/Checking|current|failed/.test(headSubSpan.textContent)) setHeadSub();
      }, 3500);
    }
  });

  // COLLECTING / MERGING: captures new blocks across mutations and scrolling.
  let dirty = false, timer = 0, watcher = null, scrollTimer = 0;
  const collectIfNew = () => {
    const full = state.collectFull;
    const added = collectBlocks();
    if (added) {
      readLinks();
      state.localMd = null;
      renderActiveSlide(state.slide);
    }
    if (added || full !== state.collectFull) updateMergeUI();
  };
  const onScrollPoll = () => {
    if (!state.appendMode) return;
    if (scrollTimer) return;
    scrollTimer = setTimeout(() => {
      scrollTimer = 0;
      collectIfNew();
    }, 1200);
  };

  const startCollecting = () => {
    collectBlocks();
    readLinks();
    if (!watcher) {
      watcher = new MutationObserver(() => {
        if (dirty) return;
        dirty = true;
        timer = setTimeout(() => {
          dirty = false;
          collectIfNew();
        }, 800);
      });
      watcher.observe(document.body, { childList: true, subtree: true, characterData: true });
    }
    window.addEventListener('scroll', onScrollPoll, { passive: true });
    updateMergeUI();
  };

  const stopCollecting = () => {
    watcher?.disconnect();
    watcher = null;
    window.removeEventListener('scroll', onScrollPoll);
    clearTimeout(timer);
    clearTimeout(scrollTimer);
    dirty = false;
    scrollTimer = 0;
    updateMergeUI();
  };

  // Capture selection sends the page and the selection to the log. This record is
  // the older shape, without a channel: pages/shortcut-log.html reads it there. A
  // selection too long for the shortcut opens the drawer, which has other ways out.
  let menuSel = null;
  const captureRow = q('[data-capture]');
  captureRow.addEventListener('click', () => { if (!captureRow.hasAttribute('href')) openDrawer(menuSel); });
  const setMenu = on => {
    if (on) {
      readSettings();
      const { title, href } = identity();
      menuSel = readSelection();
      const url = shortcutUrl({ op: 'capture', name: 'launcher', build: BUILD, title, href,
        md: `# ${title}\n\n${href}` + (menuSel.text ? '\n\n' + quoteMd(menuSel.text) : '') });
      if (url.length <= SEND_MAX) captureRow.href = url; else captureRow.removeAttribute('href');
    }
    menu.hidden = !on;
    if (on) placeMenu();
  };
  // Over the button and to its left, where there is room: at the edges it goes
  // under it, beside it, and as far across as the window lets it.
  const placeMenu = () => {
    const { w, h } = seen(), at = drawnAt(), side = btn.offsetWidth, gap = 8;
    const mw = menu.offsetWidth, mh = menu.offsetHeight;
    const left = w - at.right - side, top = h - at.bottom - side;
    let x = Math.max(4, Math.min(left + side - mw, w - mw - 4));
    let y = top - gap - mh;
    if (y < 4) y = top + side + gap;
    if (y + mh > h - 4) {
      y = Math.max(4, h - mh - 4);
      x = left - gap - mw >= 4 ? left - gap - mw : left + side + gap;
    }
    menu.style.left = x - left + 'px';
    menu.style.top = y - top + 'px';
  };

  list.addEventListener('click', e => {
    const el = e.target.closest('.link');
    if (!el) return;
    const activeLinks = getActiveLinks();
    const item = activeLinks[+el.dataset.i];
    if (!item) return;
    const { href } = item;
    state.picked.has(href) ? state.picked.delete(href) : state.picked.add(href);
    el.classList.toggle('on', state.picked.has(href));
    state.localMd = null;
    refresh();
    if (state.slide === 0) renderActiveSlide(0);
  });
  q('[data-all]').onclick = () => {
    getActiveLinks().forEach(l => state.picked.add(l.href));
    renderLinks();
    state.localMd = null;
    refresh();
    if (state.slide === 0) renderActiveSlide(0);
  };
  q('[data-none]').onclick = () => {
    state.picked.clear();
    renderLinks();
    state.localMd = null;
    refresh();
    if (state.slide === 0) renderActiveSlide(0);
  };

  root.querySelectorAll('[data-md-engine]').forEach(b => {
    b.onclick = () => {
      state.mdEngine = b.dataset.mdEngine;
      state.jinaError = '';
      root.querySelectorAll('[data-md-engine]').forEach(el => {
        el.classList.toggle('on', el.dataset.mdEngine === state.mdEngine);
      });
      renderActiveSlide(state.slide);
    };
  });

  root.querySelectorAll('[data-md-scope]').forEach(b => {
    b.onclick = () => {
      state.mdScope = state.mdScope === 'full' ? 'auto' : 'full';
      state.localMd = null;
      if (!state.blocks.length) state.text = readText();
      renderActiveSlide(state.slide);
    };
  });

  root.querySelectorAll('.md-view-toggle').forEach(b => {
    b.onclick = () => {
      state.mdView = state.mdView === 'preview' ? 'raw' : 'preview';
      renderActiveSlide(state.slide);
    };
  });

  q('.copy-sel-quote')?.addEventListener('click', () => {
    if (state.sel) copyFrom(q('.copy-sel-quote'), quoteMd(state.sel), 'Copied!');
  });

  // ---- Sandbox & Paste Controls Wiring ------------------------------------
  q('.paste-head-btn')?.addEventListener('click', () => {
    setHeadMenu(false);
    handlePasteAction(true, false);
  });
  q('.sb-paste-btn')?.addEventListener('click', () => {
    handlePasteAction(true, false);
  });
  q('.sb-compose-btn')?.addEventListener('click', () => {
    if (state.pasteComposerOpen) {
      state.pasteComposerOpen = false;
      updatePasteUI();
    } else {
      openPasteComposer('');
    }
  });
  qa('[data-sb-view]').forEach(b => {
    b.addEventListener('click', () => {
      state.sandboxView = b.dataset.sbView;
      renderSandbox();
      refresh();
    });
  });
  q('.sb-copy-json-btn')?.addEventListener('click', () => copyFrom(q('.sb-copy-json-btn'), getSandboxJson()));

  q('.btn-use-copied')?.addEventListener('click', () => {
    if (state.lastPageCopy) {
      holdPastedText(state.lastPageCopy, true);
    }
  });
  q('.btn-read-copied')?.addEventListener('click', () => {
    if (state.lastPageCopy) {
      holdPastedText(state.lastPageCopy, true);
      startReadingCurrent(true);
    }
  });
  q('.btn-dismiss-copied')?.addEventListener('click', () => {
    state.lastPageCopy = '';
    updateCopyNoticeUI();
  });

  const pasteInput = q('.paste-input');
  if (pasteInput) {
    pasteInput.addEventListener('paste', e => {
      const pasted = e.clipboardData?.getData('text/plain') || '';
      if (pasted && pasted.trim() && !pasteInput.value.trim()) {
        e.preventDefault();
        const customName = q('.sb-compose-name')?.value || '';
        holdPastedText(pasted, true, customName);
        if (state.pendingAutoReadOnPaste) {
          state.pendingAutoReadOnPaste = false;
          startReadingCurrent(true);
        }
      }
    });
  }
  q('.paste-save-btn')?.addEventListener('click', () => {
    const val = q('.paste-input')?.value || '';
    const customName = q('.sb-compose-name')?.value || '';
    if (val.trim()) {
      holdPastedText(val, true, customName);
      if (state.pendingAutoReadOnPaste) {
        state.pendingAutoReadOnPaste = false;
        startReadingCurrent(true);
      }
    } else {
      state.pasteComposerOpen = false;
      updatePasteUI();
    }
  });
  q('.paste-cancel-btn')?.addEventListener('click', () => {
    q('.paste-input').value = q('.sb-compose-name').value = '';
    state.pasteComposerOpen = false;
    state.pendingAutoReadOnPaste = false;
    updatePasteUI();
  });

  // Sandbox unit card interactions (rename, auto-name, read, edit/crop, copy, remove)
  const sbList = q('.sb-list');
  if (sbList) {
    // Every change to a unit's editor is kept on the unit, since anything that
    // draws the list draws the editors again. Save and Cancel end it.
    const keepDraft = ta => {
      const item = state.pastedItems[parseInt(ta.getAttribute('data-sb-ta'), 10)];
      if (item) item.draft = ta.value;
    };
    sbList.addEventListener('input', e => {
      if (e.target.matches('[data-sb-ta]')) { keepDraft(e.target); return; }
      const nameInput = e.target.closest('[data-sb-name]');
      if (!nameInput) return;
      const idx = parseInt(nameInput.getAttribute('data-sb-name'), 10);
      const item = state.pastedItems[idx];
      if (!item) return;
      const val = nameInput.value.trim();
      item.name = val;
      item.customName = val.length > 0 && val !== String(idx + 1);
      item.nameStyle = item.customName ? 'custom' : 'index';
      const footName = nameInput.closest('.sb-card')?.querySelector('.sb-foot-name');
      if (footName) footName.textContent = `name: "${getSandboxUnitName(item, idx)}"`;
      const jsonEl = q('.sb-json-wrap');
      if (jsonEl) jsonEl.textContent = getSandboxJson();
      refresh();
    });

    sbList.addEventListener('click', async e => {
      if (e.target.closest('[data-sb-empty-paste]')) {
        handlePasteAction(true, false);
        return;
      }
      const autoBtn = e.target.closest('[data-sb-autoname]');
      if (autoBtn) {
        const idx = parseInt(autoBtn.getAttribute('data-sb-autoname'), 10);
        const item = state.pastedItems[idx];
        if (!item) return;
        const nextStyle = item.nameStyle === 'index' ? 'slug' : (item.nameStyle === 'slug' ? 'title' : 'index');
        item.nameStyle = nextStyle;
        if (nextStyle === 'index') {
          item.name = '';
          item.customName = false;
        } else {
          item.name = deriveUnitNameFromText(item.text, idx, nextStyle);
          item.customName = true;
        }
        renderSandbox();
        refresh();
        return;
      }

      const readBtn = e.target.closest('[data-sb-read]');
      if (readBtn) {
        const idx = parseInt(readBtn.getAttribute('data-sb-read'), 10);
        const cardEl = readBtn.closest('.sb-card');
        const firstBlockEl = cardEl?.querySelector('[data-tts-block]');
        state.ttsOpen = true;
        populateVoices();
        buildTtsQueueFromPreview();
        let startChunk = 0;
        if (firstBlockEl) {
          const bIdx = parseInt(firstBlockEl.getAttribute('data-tts-block'), 10);
          if (ttsBlockFirstChunk.has(bIdx)) startChunk = ttsBlockFirstChunk.get(bIdx);
        }
        ttsPlay(startChunk);
        return;
      }

      const editBtn = e.target.closest('[data-sb-edit]');
      if (editBtn) {
        const idx = parseInt(editBtn.getAttribute('data-sb-edit'), 10);
        const item = state.pastedItems[idx];
        if (!item) return;
        item.editing = !item.editing;
        delete item.draft;
        renderSandbox();
        if (item.editing) {
          const ta = sbList.querySelector(`[data-sb-ta="${idx}"]`);
          setTimeout(() => { try { ta?.focus(); } catch {} }, 20);
        }
        return;
      }

      const copyUnitBtn = e.target.closest('[data-sb-copy]');
      if (copyUnitBtn) {
        const idx = parseInt(copyUnitBtn.getAttribute('data-sb-copy'), 10);
        const item = state.pastedItems[idx];
        if (item) copyFrom(copyUnitBtn, item.text);
        return;
      }

      const delBtn = e.target.closest('[data-sb-del]');
      if (delBtn) {
        const idx = parseInt(delBtn.getAttribute('data-sb-del'), 10);
        state.pastedItems.splice(idx, 1);
        updatePasteUI();
        renderSandbox();
        refresh();
        if (state.ttsOpen) rebuildAndSyncTts(false);
        return;
      }

      const cropKeepBtn = e.target.closest('[data-sb-crop-keep]');
      if (cropKeepBtn) {
        const idx = parseInt(cropKeepBtn.getAttribute('data-sb-crop-keep'), 10);
        const ta = sbList.querySelector(`[data-sb-ta="${idx}"]`);
        if (!ta) return;
        const start = ta.selectionStart ?? 0;
        const end = ta.selectionEnd ?? 0;
        if (end > start) {
          ta.value = ta.value.slice(start, end).trim();
          ta.selectionStart = 0;
          ta.selectionEnd = ta.value.length;
          keepDraft(ta);
        } else {
          flash(cropKeepBtn, '<span>Select text in box first</span>');
        }
        return;
      }

      const cropCutBtn = e.target.closest('[data-sb-crop-cut]');
      if (cropCutBtn) {
        const idx = parseInt(cropCutBtn.getAttribute('data-sb-crop-cut'), 10);
        const ta = sbList.querySelector(`[data-sb-ta="${idx}"]`);
        if (!ta) return;
        const start = ta.selectionStart ?? 0;
        const end = ta.selectionEnd ?? 0;
        if (end > start) {
          ta.value = (ta.value.slice(0, start) + ta.value.slice(end)).replace(/\n{3,}/g, '\n\n').trim();
          keepDraft(ta);
        } else {
          flash(cropCutBtn, '<span>Select text in box first</span>');
        }
        return;
      }

      const trimTopBtn = e.target.closest('[data-sb-trim-top]');
      if (trimTopBtn) {
        const idx = parseInt(trimTopBtn.getAttribute('data-sb-trim-top'), 10);
        const ta = sbList.querySelector(`[data-sb-ta="${idx}"]`);
        if (!ta) return;
        const paras = ta.value.trim().split(/\n\s*\n/);
        if (paras.length > 1) {
          ta.value = paras.slice(1).join('\n\n').trim();
        } else {
          const lines = ta.value.trim().split('\n');
          if (lines.length > 1) ta.value = lines.slice(1).join('\n').trim();
        }
        keepDraft(ta);
        return;
      }

      const trimBotBtn = e.target.closest('[data-sb-trim-bot]');
      if (trimBotBtn) {
        const idx = parseInt(trimBotBtn.getAttribute('data-sb-trim-bot'), 10);
        const ta = sbList.querySelector(`[data-sb-ta="${idx}"]`);
        if (!ta) return;
        const paras = ta.value.trim().split(/\n\s*\n/);
        if (paras.length > 1) {
          ta.value = paras.slice(0, -1).join('\n\n').trim();
        } else {
          const lines = ta.value.trim().split('\n');
          if (lines.length > 1) ta.value = lines.slice(0, -1).join('\n').trim();
        }
        keepDraft(ta);
        return;
      }

      const saveEditBtn = e.target.closest('[data-sb-edit-save]');
      if (saveEditBtn) {
        const idx = parseInt(saveEditBtn.getAttribute('data-sb-edit-save'), 10);
        const item = state.pastedItems[idx];
        const ta = sbList.querySelector(`[data-sb-ta="${idx}"]`);
        if (item && ta) {
          const nextVal = ta.value.trim();
          if (nextVal) {
            item.text = nextVal;
            item.editing = false;
            delete item.draft;
          } else {
            state.pastedItems.splice(idx, 1);
          }
          renderSandbox();
          refresh();
          if (state.ttsOpen) rebuildAndSyncTts(false);
        }
        return;
      }

      const cancelEditBtn = e.target.closest('[data-sb-edit-cancel]');
      if (cancelEditBtn) {
        const idx = parseInt(cancelEditBtn.getAttribute('data-sb-edit-cancel'), 10);
        const item = state.pastedItems[idx];
        if (item) {
          item.editing = false;
          delete item.draft;
          renderSandbox();
        }
        return;
      }
    });
  }

  q('.deck-track')?.addEventListener('click', e => {
    const emptyCta = e.target.closest('[data-empty-paste]');
    if (emptyCta) {
      handlePasteAction(true, false);
      return;
    }
    if (state.ttsOpen && !e.target.closest('a, button, input, textarea')) {
      const blockEl = e.target.closest('[data-tts-block]');
      if (blockEl) {
        const bIdx = parseInt(blockEl.getAttribute('data-tts-block'), 10);
        buildTtsQueueFromPreview();
        if (ttsBlockFirstChunk.has(bIdx)) {
          ttsPlay(ttsBlockFirstChunk.get(bIdx));
        }
      }
    }
  });

  // ---- Read Aloud Controls Wiring -----------------------------------------
  const toggleTtsPanel = () => {
    setHeadMenu(false);
    if (!state.ttsOpen) {
      startReadingCurrent(true);
    } else if (state.ttsState === 'playing') {
      ttsPause();
    } else if (state.ttsState === 'paused') {
      ttsResume();
    } else {
      ttsPlay(0);
    }
  };

  q('.tts-head-btn')?.addEventListener('click', toggleTtsPanel);

  q('.tts-play-btn')?.addEventListener('click', () => {
    if (state.ttsState === 'playing') ttsPause();
    else if (state.ttsState === 'paused') ttsResume();
    else ttsPlay(0);
  });
  q('.tts-prev-btn')?.addEventListener('click', () => ttsStep(-1));
  q('.tts-next-btn')?.addEventListener('click', () => ttsStep(1));
  q('.tts-stop-btn')?.addEventListener('click', () => ttsStop());
  q('.tts-close-btn')?.addEventListener('click', () => {
    ttsStop();
    state.ttsOpen = false;
    state.ttsSettingsOpen = false;
    updateTtsUI();
  });
  q('.tts-cfg-btn')?.addEventListener('click', () => {
    state.ttsSettingsOpen = !state.ttsSettingsOpen;
    populateVoices();
    updateTtsUI();
  });

  const RATES = [0.85, 1, 1.15, 1.25, 1.5, 1.75, 2];
  const setTtsRate = r => {
    const num = parseFloat(r) || 1;
    state.ttsOpts.rate = num;
    setPref('tts_rate', num);
    if (state.ttsState === 'playing') {
      ttsGen++;
      synth?.cancel();
      speakCurrentChunk(ttsGen);
    } else {
      updateTtsUI();
    }
  };

  q('.tts-rate-btn')?.addEventListener('click', () => {
    const idx = RATES.indexOf(state.ttsOpts.rate);
    const next = RATES[(idx + 1) % RATES.length];
    setTtsRate(next);
  });
  qa('[data-tts-rates] [data-rate]').forEach(b => {
    b.addEventListener('click', () => setTtsRate(b.dataset.rate));
  });
  qa('[data-tts-codemode] [data-code]').forEach(b => {
    b.addEventListener('click', () => {
      state.ttsOpts.codeMode = b.dataset.code;
      setPref('tts_code', state.ttsOpts.codeMode);
      rebuildAndSyncTts(true);
    });
  });
  qa('[data-tts-opt]').forEach(b => {
    b.addEventListener('click', () => {
      const k = b.dataset.ttsOpt;
      state.ttsOpts[k] = !state.ttsOpts[k];
      const prefMap = { tables: 'tts_tables', quotes: 'tts_quotes', shortenPaths: 'tts_paths' };
      if (prefMap[k]) setPref(prefMap[k], state.ttsOpts[k]);
      rebuildAndSyncTts(true);
    });
  });
  q('.tts-voice-select')?.addEventListener('change', e => {
    state.ttsOpts.voice = e.target.value || '';
    setPref('tts_voice', state.ttsOpts.voice);
    if (state.ttsState === 'playing') {
      ttsGen++;
      synth?.cancel();
      speakCurrentChunk(ttsGen);
    } else {
      updateTtsUI();
    }
  });

  // FAB Hold Menu Paste & Paste+Read actions
  q('[data-menu-paste]')?.addEventListener('click', async () => {
    setMenu(false);
    openDrawer();
    await handlePasteAction(true, false);
  });
  q('[data-menu-paste-read]')?.addEventListener('click', async () => {
    setMenu(false);
    openDrawer();
    await handlePasteAction(true, true);
  });

  const updateMergeUI = () => {
    const mergeBtn = q('.btn-merge');
    const mergeLabel = q('.merge-menu-label');
    const mergePill = q('.merge-pill');
    const collectBanner = q('.head-collect-banner');
    const collectMeta = q('.collect-meta');

    if (mergeBtn) {
      mergeBtn.classList.toggle('on', !!state.appendMode);
    }
    if (mergeLabel) {
      mergeLabel.textContent = state.appendMode
        ? `Auto-collecting (${state.blocks.length})`
        : 'Auto-collect on scroll';
    }
    if (mergePill) {
      mergePill.textContent = state.appendMode ? 'ON' : 'OFF';
      mergePill.classList.toggle('on', !!state.appendMode);
      mergePill.classList.toggle('off', !state.appendMode);
    }
    if (collectBanner) {
      collectBanner.hidden = !state.appendMode && state.blocks.length === 0;
    }
    q('.collect-label').textContent = !state.appendMode ? 'Collected'
      : state.collectFull ? `Stopped at ${COLLECT_MAX.toLocaleString()} characters. Copy, then Clear, to go on.`
        : 'Auto-collecting on scroll';
    q('.btn-stop-merge').hidden = !state.appendMode;
    if (collectMeta) {
      collectMeta.textContent = `· ${state.blocks.length} block${state.blocks.length === 1 ? '' : 's'}`;
    }
    updateMoreIndicator();
  };

  q('.btn-recapture')?.addEventListener('click', () => {
    doRecapture(true);
    setTimeout(() => setHeadMenu(false), 350);
  });

  q('.btn-collect-now')?.addEventListener('click', () => {
    spin(q('.btn-collect-now'));
    collectMore();
  });

  q('.btn-merge')?.addEventListener('click', () => {
    state.appendMode = !state.appendMode;
    if (state.appendMode) {
      startCollecting();
    } else {
      stopCollecting();
    }
    updateMergeUI();
  });

  q('.btn-stop-merge')?.addEventListener('click', () => {
    state.appendMode = false;
    stopCollecting();
    updateMergeUI();
  });

  q('.btn-clear-merge')?.addEventListener('click', () => {
    dropCollected();
    state.appendMode = false;
    stopCollecting();
    readPage();
    updateMergeUI();
  });

  const selectFrameScope = index => {
    state.activeFrameIndex = index;
    dropCollected();
    readPage();
    syncSlideTabsAndDots(state.slide);
  };

  q('.head-frame-banner .btn-return-main')?.addEventListener('click', () => {
    selectFrameScope(-1);
  });

  q('.page-meta')?.addEventListener('click', e => {
    const pickBtn = e.target.closest('[data-pick-frame]');
    if (!pickBtn) return;
    const idx = parseInt(pickBtn.getAttribute('data-pick-frame'), 10);
    selectFrameScope(idx);
  });

  // Deck scrolling & pagination: high-performance rAF updates tabs & dots instantly
  const track = q('.deck-track');
  let rAF = 0;
  const followTrack = () => {
    const w = track.clientWidth;
    if (!w) return;
    if (heading >= 0 && Math.abs(track.scrollLeft - heading * w) > 2) return;
    heading = -1;
    const idx = Math.max(0, Math.min(getSlides().length - 1, Math.round(track.scrollLeft / w)));
    if (idx !== state.slide) syncSlideUI(idx);
  };
  track.addEventListener('scroll', () => {
    rAF ||= requestAnimationFrame(() => { rAF = 0; followTrack(); });
  }, { passive: true });
  for (const type of ['pointerdown', 'wheel']) track.addEventListener(type, () => { heading = -1; }, { passive: true });

  root.querySelectorAll('.deck-tab').forEach(tab => {
    tab.onclick = () => {
      const visibleTabs = Array.from(root.querySelectorAll('.deck-tab:not([hidden])'));
      const i = visibleTabs.indexOf(tab);
      if (i >= 0) goToSlide(i);
    };
  });

  root.querySelectorAll('.pager .dot').forEach(dot => {
    dot.onclick = () => {
      const visibleDots = Array.from(root.querySelectorAll('.pager .dot:not([hidden])'));
      const i = visibleDots.indexOf(dot);
      if (i >= 0) goToSlide(i);
    };
  });

  const expandBtn = q('.expand-btn');
  if (expandBtn) expandBtn.onclick = () => toggleFullscreen(true);
  const returnBtn = q('.return-btn');
  if (returnBtn) returnBtn.onclick = () => toggleFullscreen(false);

  let outsideTap = null;
  let lastPageScrollAt = 0;
  window.addEventListener('scroll', () => { lastPageScrollAt = Date.now(); }, { passive: true, capture: true });
  document.addEventListener('pointerdown', e => {
    if (!menu.hidden && !e.composedPath().includes(host)) setMenu(false);
    if (!panel.classList.contains('open') || state.fullscreen) { outsideTap = null; return; }
    if (e.composedPath().includes(host)) { outsideTap = null; return; }
    if (Date.now() - lastPageScrollAt < 350) { outsideTap = null; return; }
    outsideTap = { x: e.clientX, y: e.clientY, t: Date.now(), sy: window.scrollY };
  }, { passive: true });
  document.addEventListener('pointermove', e => {
    if (!outsideTap) return;
    if (Math.hypot(e.clientX - outsideTap.x, e.clientY - outsideTap.y) > 6) outsideTap = null;
  }, { passive: true });
  document.addEventListener('pointercancel', () => { outsideTap = null; }, { passive: true });
  document.addEventListener('pointerup', e => {
    if (!outsideTap) return;
    const tap = outsideTap;
    outsideTap = null;
    if (Date.now() - tap.t > 300) return;
    if (Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 6) return;
    if (Math.abs(window.scrollY - tap.sy) > 2 || (Date.now() - lastPageScrollAt < 350)) return;
    const tEl = e.target?.nodeType === 1 ? e.target : e.target?.parentElement;
    if (tEl?.closest?.('a, button, input, textarea, select, label, summary, [role="button"], [contenteditable]')) return;
    closeDrawer();
  }, { passive: true });

  q('.snap-refresh-btn')?.addEventListener('click', () => {
    spin(q('.snap-refresh-btn'));
    renderSnapSlide(true);
  });
  qa('[data-snap-engine]').forEach(b => {
    b.addEventListener('click', () => {
      if (state.snapEngine === b.dataset.snapEngine) return;
      state.snapEngine = b.dataset.snapEngine;
      state.snapDataUrl = '';
      state.snapBlob = null;
      renderSnapSlide(true);
    });
  });
  q('.snap-copy-btn')?.addEventListener('click', () => {
    copySnapImage(q('.snap-copy-btn'));
  });
  q('.snap-dl-btn')?.addEventListener('click', () => {
    downloadSnapImage();
  });
  q('.snap-img')?.addEventListener('click', () => {
    state.snapZoom = !state.snapZoom;
    q('.snap-img')?.classList.toggle('zoom', state.snapZoom);
  });

  const copyBtn = q('.copy-btn');
  copyBtn.onclick = () => getSlideMeta().id === 'snap' ? copySnapImage(copyBtn) : copyFrom(copyBtn, getSlideText());

  btnStage.addEventListener('click', () => {
    setHeadMenu(false);
    setTimeout(closeDrawer, 300);
  });

  // The record goes to the clipboard as well, which is the way out where the
  // link cannot carry it or Shortcuts does not take it. What happens after the
  // link is not known here, so the row says only what it did.
  btnStore.addEventListener('click', async () => {
    const { record, to } = store;
    if (!record) return;
    const label = q('.store-menu-label');
    const copying = writeClipboardInternal(record);
    if (to) {
      flash(label, `Opening ${to}`, 'stored');
      setTimeout(() => setHeadMenu(false), 300);
    }
    try {
      await copying;
      flash(label, to ? `Opening ${to} · record copied` : 'Record copied', 'stored');
    } catch (err) {
      noteFailure('copy', err);
      if (!to) flash(label, 'Copy blocked', 'refused');
    }
  });

  const updateAutoCheckUI = () => {
    const on = !!state.autoCheck;
    qa('[data-toggle-autocheck]').forEach(el => {
      const pill = el.classList.contains('meta-pref-btn') ? el : el.querySelector('.pill-toggle');
      if (pill) {
        pill.textContent = on ? 'ON' : 'OFF';
        pill.classList.toggle('on', on);
        pill.classList.toggle('off', !on);
      }
    });
  };
  updateAutoCheckUI();
  updateTtsUI();

  const updateBridgeUI = () => {
    syncStrip();
    const u = state.bridgeUrl || '';
    const link = q('[data-bridge-link]');
    if (link) {
      if (u) {
        link.setAttribute('href', u);
        link.classList.remove('is-unset');
        link.title = 'Open Bridge';
      } else {
        link.removeAttribute('href');
        link.classList.add('is-unset');
        link.title = 'Set up Bridge';
      }
    }
    const disp = q('[data-bridge-display]');
    if (disp) {
      disp.textContent = u ? u + (hasRealGm ? '' : ' · kept until this page is reloaded') : 'Not set (visit Bridge to register)';
      disp.classList.toggle('none', !u);
    }
    const btnEdit = q('[data-edit-bridge]');
    if (btnEdit) {
      btnEdit.textContent = u ? 'Edit' : 'Set';
      btnEdit.classList.toggle('on', !!u);
      btnEdit.classList.toggle('off', !u);
    }
  };
  const refreshBridgeUrl = async () => {
    if (window.__wtBridgeRegistrationBound) return;
    const epoch = ++bridgeEpoch;
    try {
      await bridgeWrite;
      const saved = await readBridge();
      if (epoch !== bridgeEpoch) return;
      const norm = normalizeBridgeUrl(saved);
      if (norm !== state.bridgeUrl) {
        state.bridgeUrl = norm;
        updateBridgeUI();
      }
    } catch {}
  };
  const promptBridgeUrl = async () => {
    const val = window.prompt('Bridge URL (leave blank to clear, or open your Bridge Tailscale page once to register):', state.bridgeUrl || '');
    if (val === null) return;
    if (!val.trim()) {
      state.bridgeUrl = '';
      updateBridgeUI();
      await rememberBridgeUrl('');
      return;
    }
    const norm = normalizeBridgeUrl(val);
    if (!norm) {
      window.alert('Enter a valid https:// Bridge URL (or http://127.0.0.1 / http://localhost).');
      return;
    }
    state.bridgeUrl = norm;
    updateBridgeUI();
    await rememberBridgeUrl(norm);
  };
  updateBridgeUI();
  if (!detectedBridge) refreshBridgeUrl().catch(() => {});

  q('[data-bridge-link]')?.addEventListener('click', e => {
    if (!state.bridgeUrl) {
      e.preventDefault();
      e.stopPropagation();
      promptBridgeUrl();
    }
  });
  q('[data-edit-bridge]')?.addEventListener('click', e => {
    e.stopPropagation();
    promptBridgeUrl();
  });
  q('[data-shortcuts-refresh]')?.addEventListener('click', e => {
    e.stopPropagation();
    loadShortcutLinks(true);
  });

  qa('[data-toggle-autocheck]').forEach(btnEl => {
    btnEl.onclick = e => {
      e.stopPropagation();
      state.autoCheck = !state.autoCheck;
      setPref('autocheck_updates', state.autoCheck);
      updateAutoCheckUI();
    };
  });

  const menuUpdate = q('[data-menu-update]');
  if (menuUpdate) {
    menuUpdate.onclick = async e => {
      e.stopPropagation();
      const origHtml = `${svg(ICON.refresh)}<span>Check for updates</span>`;
      menuUpdate.disabled = true;
      menuUpdate.innerHTML = `${svg(ICON.refresh)}<span>Checking…</span>`;
      const s = menuUpdate.querySelector('svg');
      let anim = null;
      if (s) anim = s.animate?.([{ transform: 'rotate(0)' }, { transform: 'rotate(360deg)' }], { duration: 600, iterations: Infinity });

      let res;
      try { res = await checkBuild(true); }
      finally {
        anim?.cancel();
        menuUpdate.disabled = false;
      }

      if (res?.type === 'downloaded') {
        menuUpdate.innerHTML = `${svg(ICON.refresh)}<span style="color:var(--wt-p);font-weight:600">Build ${res.build} downloaded · Tap to reload</span>`;
        menuUpdate.onclick = ev => { ev.stopPropagation(); reloadPage(); };
      } else if (res?.type === 'installed') {
        menuUpdate.innerHTML = `${svg(ICON.out)}<a href="${res.url}" target="_blank" rel="noopener" style="color:inherit">Reinstall for build ${res.build}</a>`;
      } else if (res?.type === 'bookmarklet') {
        menuUpdate.innerHTML = `${svg(ICON.refresh)}<span>Build ${res.build}: reload, tap bookmark</span>`;
      } else if (res?.type === 'available') {
        menuUpdate.innerHTML = `${svg(ICON.out)}<a href="${res.url}" target="_blank" rel="noopener" style="color:inherit">Build ${res.build} available</a>`;
      } else if (res?.type === 'current') {
        menuUpdate.innerHTML = `${svg(ICON.check)}<span style="color:oklch(65% .18 140)">Build ${BUILD} is current</span>`;
        setTimeout(() => { if (menuUpdate && !menuUpdate.textContent.includes('downloaded')) menuUpdate.innerHTML = origHtml; }, 3500);
      } else {
        menuUpdate.innerHTML = `<span style="color:oklch(65% .18 30)">Check failed (${res?.error || 'network error'})</span>`;
        setTimeout(() => { if (menuUpdate && !menuUpdate.textContent.includes('downloaded')) menuUpdate.innerHTML = origHtml; }, 3500);
      }
    };
  }

  q('[data-hide]').onclick = () => { ttsStop(); stopCollecting(); host.remove(); };
  menu.addEventListener('click', e => { if (e.target.closest('.row')) setMenu(false); });
  // What is typed in the launcher's own boxes is not for the page, which would
  // take a letter for one of its shortcuts. Escape goes on, to close the drawer.
  for (const type of ['keydown', 'keypress', 'keyup', 'beforeinput', 'input', 'paste']) {
    root.addEventListener(type, e => {
      if (e.key !== 'Escape' && e.target.matches?.('input, textarea, select')) e.stopPropagation();
    });
  }
  addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if (!menu.hidden) setMenu(false);
    else if (state.headMenuOpen) setHeadMenu(false);
    else closeDrawer();
  });

  // ---- The launcher's three gestures, in the fab's order ------------------
  //
  // Tap opens the drawer, a held finger opens the short menu, a drag moves it.
  // Past 6px the pointer sequence is a drag and the tap is spent; a fired long
  // press spends it too, so the pointerup behind the menu cannot toggle the
  // drawer as well. Position is per-origin and survives reloads: a launcher
  // that lands on the reader's content and cannot be moved off it is worse
  // than none.
  const POS = 'wt-launcher-pos';
  let pos = { right: 24, bottom: 24 };
  try { Object.assign(pos, JSON.parse(localStorage.getItem(POS) || '{}')); } catch {}
  const seen = () => ({ w: window.visualViewport?.width || innerWidth, h: window.visualViewport?.height || innerHeight });
  const within = (n, most) => Math.max(4, Math.min(most, Number(n) || 0));
  // Drawn where it can be seen, and kept where it was put: a place chosen with
  // the phone on its side is right again when the phone is.
  const drawnAt = () => { const { w, h } = seen(); return { right: within(pos.right, w - 60), bottom: within(pos.bottom, h - 60) }; };
  let embedRaf = 0;
  const syncEmbeddedPos = () => {
    const plaque = q('.plaque');
    if (!plaque || !wrap.classList.contains('embedded')) return;
    const pr = plaque.getBoundingClientRect();
    if (!pr || (!pr.width && !pr.height)) return;
    const vr = vp.getBoundingClientRect();
    const left = Math.round(pr.left - (vr.left || 0));
    const top = Math.round(pr.top - (vr.top || 0));
    wrap.style.left = left + 'px';
    wrap.style.top = top + 'px';
    wrap.style.right = 'auto';
    wrap.style.bottom = 'auto';
  };
  const embedIntoPlaque = (animate = true) => {
    const plaque = q('.plaque');
    if (!plaque) return;
    const oldRect = animate ? wrap.getBoundingClientRect() : null;
    wrap.classList.add('embedded');
    btn.classList.add('embedded');
    plaque.classList.add('hosted');
    wrap.style.transition = 'none';
    wrap.style.transform = '';
    const follow = left => {
      syncEmbeddedPos();
      if (left > 0) embedRaf = requestAnimationFrame(() => follow(left - 1));
    };
    const pr = plaque.getBoundingClientRect();
    if (pr && (pr.width > 0 || pr.height > 0)) {
      syncEmbeddedPos();
      const nowRect = wrap.getBoundingClientRect();
      if (animate && oldRect && nowRect && oldRect.width && nowRect.width) {
        const dx = oldRect.left - nowRect.left;
        const dy = oldRect.top - nowRect.top;
        wrap.style.transform = `translate(${dx}px, ${dy}px)`;
        requestAnimationFrame(() => requestAnimationFrame(() => {
          wrap.style.transition = '';
          wrap.style.transform = 'translate(0px, 0px)';
          setTimeout(() => { if (wrap.classList.contains('embedded')) wrap.style.transform = ''; }, 300);
        }));
      } else {
        wrap.style.transition = '';
      }
      if (typeof window.cancelAnimationFrame === 'function') window.cancelAnimationFrame(embedRaf);
      embedRaf = requestAnimationFrame(() => follow(22));
    } else {
      wrap.style.transition = '';
    }
  };
  const unembedFromPlaque = (animate = true) => {
    if (typeof window.cancelAnimationFrame === 'function') window.cancelAnimationFrame(embedRaf);
    if (!wrap.classList.contains('embedded')) return;
    const oldRect = animate ? wrap.getBoundingClientRect() : null;
    const plaque = q('.plaque');
    plaque?.classList.remove('hosted');
    wrap.classList.remove('embedded');
    btn.classList.remove('embedded');
    wrap.style.left = 'auto';
    wrap.style.top = 'auto';
    wrap.style.transition = 'none';
    wrap.style.transform = '';
    place();
    if (animate && oldRect && oldRect.width) {
      const nowRect = wrap.getBoundingClientRect();
      if (nowRect && nowRect.width) {
        const dx = oldRect.left - nowRect.left;
        const dy = oldRect.top - nowRect.top;
        wrap.style.transform = `translate(${dx}px, ${dy}px)`;
        requestAnimationFrame(() => requestAnimationFrame(() => {
          wrap.style.transition = 'transform .28s cubic-bezier(.22, 1, .36, 1)';
          wrap.style.transform = 'translate(0px, 0px)';
          setTimeout(() => { if (!wrap.classList.contains('embedded')) { wrap.style.transition = ''; wrap.style.transform = ''; } }, 300);
        }));
        return;
      }
    }
    wrap.style.transition = '';
  };
  panel.addEventListener('transitionend', () => { if (wrap.classList.contains('embedded')) syncEmbeddedPos(); });

  function place() {
    if (wrap.classList.contains('embedded')) { syncEmbeddedPos(); return; }
    const at = drawnAt();
    wrap.classList.toggle('home', at.right === 24 && at.bottom === 24);
    wrap.style.left = 'auto';
    wrap.style.top = 'auto';
    wrap.style.right = at.right + 'px';
    wrap.style.bottom = at.bottom + 'px';
  }
  fit();

  let drag = null, held = 0;
  btn.addEventListener('pointerdown', e => {
    const isEmbedded = wrap.classList.contains('embedded');
    drag = isEmbedded
      ? { x: e.clientX, y: e.clientY, moved: false, spent: false, embedded: true }
      : { x: e.clientX, y: e.clientY, ...drawnAt(), moved: false, spent: false };
    if (!isEmbedded) btn.setPointerCapture(e.pointerId);
    held = setTimeout(() => {
      if (!drag || drag.moved) return;
      drag.spent = true;
      closeDrawer();
      setMenu(true);
    }, 500);
  });
  btn.addEventListener('pointermove', e => {
    if (!drag || drag.embedded) return;
    const dx = drag.x - e.clientX, dy = drag.y - e.clientY;
    if (!drag.moved && Math.hypot(dx, dy) < 6) return;
    drag.moved = true;
    clearTimeout(held);
    const { w, h } = seen();
    pos.right = within(drag.right + dx, w - 60);
    pos.bottom = within(drag.bottom + dy, h - 60);
    place();
  });
  const press = () => {
    if (!menu.hidden) setMenu(false);
    else panel.classList.contains('open') ? closeDrawer() : openDrawer();
  };
  const letGo = tapped => {
    if (!drag) return;
    clearTimeout(held);
    if (drag.moved) { try { localStorage.setItem(POS, JSON.stringify(pos)); } catch {} }
    else if (tapped && !drag.spent) press();
    drag = null;
  };
  btn.addEventListener('pointerup', () => letGo(true));
  // The phone took the touch over, for a swipe from the edge or a second finger.
  btn.addEventListener('pointercancel', () => letGo(false));
  btn.addEventListener('keydown', e => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    press();
  });
  // A right-click raises the SAME menu and does only that, spending the gesture
  // the way a fired long press does.
  btn.addEventListener('contextmenu', e => {
    e.preventDefault();
    if (drag) drag.spent = true;
    closeDrawer();
    setMenu(true);
  });

  const headTitle = q('.head-title .title-text');
  if (headTitle) headTitle.textContent = page.title;
  setHeadSub();

  // Asked on drawer open (if autoCheck) and on refresh, and never allowed to fail
  // loudly: a check nobody asked for leaves its failure on the Details slide.
  let lastBuildCheck = 0;
  const CHECK_COOLDOWN = 30 * 1000;
  // The bookmarklet runs from a script tag and has no storage to keep a build in.
  const asBookmarklet = !hasRealGm && !!document.querySelector('script[src$="/userscripts/lib/launcher.js"]');
  // What the store held when this page loaded. The installed copy reads it: the
  // build it finds there is one the stub could not start on this page.
  const buildAtStart = (!stored && gmGetFn)
    ? Promise.resolve(gmGetFn('wt_launcher_build')).catch(() => '') : Promise.resolve('');
  const holdsBuild = (code, build) => String(code || '').includes('window.wtLauncher') &&
    String(code).includes(`const BUILD = '${build}';`);
  const checkBuild = async (force = false) => {
    const now = Date.now();
    if (!force && (now - lastBuildCheck < CHECK_COOLDOWN)) return { type: 'cooldown' };
    lastBuildCheck = now;
    const el = q('.stale');
    try {
      const raw = await fetchText(MANIFEST + '?_=' + Date.now(), { Accept: 'application/json, */*' });
      const info = JSON.parse(raw)?.launcher;
      const current = info?.build;
      const currentBuilt = info?.built || '';
      if (!current) throw new Error('the list of builds has no launcher row');
      if (gmSetFn) Promise.resolve(gmSetFn('wt_launcher_checked', new Date().toISOString())).catch(() => {});
      if (current === BUILD && (hasRealGm || asBookmarklet)) {
        if (el) {
          if (force) {
            const sCount = (state.shadowRoots && state.shadowRoots.length) || 0;
            const fCount = (state.frames && state.frames.length) || 0;
            const sMsg = sCount ? `${sCount} shadow root${sCount > 1 ? 's' : ''}` : 'no shadow DOM';
            const fMsg = fCount ? ` · ${fCount} frame${fCount > 1 ? 's' : ''}` : '';
            el.textContent = `Build ${BUILD} is current · ${sMsg}${fMsg} on page`;
            el.style.color = 'oklch(60% .18 140)';
            el.hidden = false;
            setTimeout(() => { if (el.textContent.includes('is current')) el.hidden = true; }, 3500);
          } else {
            el.hidden = true;
          }
        }
        if (force) {
          setHeadSub(`Build ${BUILD} is current`);
        }
        return { type: 'current', build: BUILD };
      }

      const updateUrl = `https://raw.githubusercontent.com/mehrlander/web-tools/${REF}/userscripts/launcher.user.js?_=${Date.now()}`;
      const say = (html, color = '') => {
        if (!el) return;
        el.innerHTML = html;
        el.style.color = color;
        el.hidden = false;
      };

      if (gmSetFn && current !== BUILD) {
        try {
          // The stored text itself is read, not the name beside it, which an
          // older updater could put on another build.
          if (!holdsBuild(gmGetFn && await gmGetFn('wt_launcher_code'), current)) {
            say(`Downloading build ${current}…`, 'var(--wt-p)');
            setHeadSub(`Downloading build ${current}…`);
            const freshCode = await fetchText(`https://raw.githubusercontent.com/mehrlander/web-tools/${REF}/userscripts/lib/launcher.js?_=${Date.now()}`, undefined, LONG_READ);
            if (!holdsBuild(freshCode, current)) throw new Error(`the file is not build ${current} yet`);
            await gmSetFn('wt_launcher_code', freshCode);
            await gmSetFn('wt_launcher_build', current);
            if (currentBuilt) await gmSetFn('wt_launcher_built', currentBuilt);
          } else if (await buildAtStart === current) {
            say(`This site runs the installed build · <a href="${updateUrl}" target="_blank" rel="noopener" class="said-link">Reinstall for build ${current}</a>`);
            setHeadSub('Runs the installed build');
            return { type: 'installed', build: current, url: updateUrl };
          }
          say(`Build ${current} downloaded · <a href="#" class="said-link">Reload page to apply</a>`, 'oklch(60% .18 140)');
          el?.querySelector('a')?.addEventListener('click', e => { e.preventDefault(); reloadPage(); });
          setHeadSub(`Build ${current} ready · Tap to reload`);
          return { type: 'downloaded', build: current };
        } catch (err) { noteFailure('download of a new build', err); /* and fall through to the link */ }
      }

      if (asBookmarklet) {
        say(`Build ${current} is out · Reload the page and tap the bookmark again`);
        setHeadSub(`Build ${current} is out`);
        return { type: 'bookmarklet', build: current };
      }
      const label = (current !== BUILD)
        ? `Build ${current} available · Tap to update`
        : 'Wrapper update available · Tap to update';
      say(`<a href="${updateUrl}" target="_blank" rel="noopener" class="said-link">${label}</a>`);
      setHeadSub(current !== BUILD ? `Build ${current} available` : 'Wrapper update available');
      return { type: 'available', build: current, url: updateUrl };
    } catch (err) {
      noteFailure('update check', err);
      if (force) {
        if (el) {
          el.textContent = `Check failed: ${err.message || 'network error'}`;
          el.style.color = 'oklch(60% .18 30)';
          el.hidden = false;
          setTimeout(() => { if (el.textContent.includes('Check failed')) el.hidden = true; }, 3500);
        }
        setHeadSub(`Check failed (${err.message || 'offline'})`);
      }
      return { type: 'error', error: err.message };
    }
  };
  // ---- GitHub Document Propositions (badge + 4-way slide) ----------------
  const GH_RESERVED = new Set(['settings', 'explore', 'notifications', 'marketplace', 'topics', 'trending', 'orgs', 'users', 'new', 'login', 'logout', 'sponsors', 'pulls', 'issues', 'search', 'features', 'pricing', 'about', 'site', 'codespaces']);
  const parseGitHubDoc = (loc = location) => {
    if (loc.hostname !== 'github.com') return null;
    const parts = loc.pathname.split('/').filter(Boolean);
    if (parts.length < 2 || GH_RESERVED.has(parts[0].toLowerCase())) return null;
    const owner = parts[0], repoName = parts[1];
    const repo = `${owner}/${repoName}`;
    if (parts.length === 2) return { owner, repo, rest: '', isRoot: true, url: loc.href };
    if (parts[2] === 'blob' && parts.length >= 5) {
      let rest = parts.slice(3).join('/');
      try { rest = decodeURIComponent(rest); } catch {}
      return { owner, repo, rest, isRoot: false, url: loc.href };
    }
    return null;
  };
  const parsePropFile = fileStr => {
    const clean = String(fileStr || '').split('#')[0];
    const idx = clean.indexOf(':');
    if (idx < 0) return null;
    const head = clean.slice(0, idx), path = clean.slice(idx + 1).replace(/^\/+/, '');
    const at = head.indexOf('@');
    const repo = at >= 0 ? head.slice(0, at) : head;
    const branch = at >= 0 ? head.slice(at + 1) : '';
    return repo && path ? { repo, branch, path } : null;
  };
  const matchPropDoc = (fileStr, ghDoc) => {
    if (!ghDoc) return null;
    const parsed = parsePropFile(fileStr);
    if (!parsed || parsed.repo.toLowerCase() !== ghDoc.repo.toLowerCase()) return null;
    if (ghDoc.isRoot) return /^readme\.md$/i.test(parsed.path) ? parsed : null;
    if (ghDoc.rest === parsed.path || ghDoc.rest.endsWith('/' + parsed.path)) return parsed;
    return null;
  };
  const normalizePlain = s => String(s || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/(^|\n)\s*[-*+]\s+/g, '$1')
    .replace(/[`*_~>#]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

  // ── Surgical md-diff-style redline preview on GitHub's native DOM ─────────
  const PROP_ABSORB = 4;
  const PROP_REWRITE = 0.6;
  const PROP_PAIR_FLOOR = 0.34;
  const PROP_BIGRAM_FLOOR = 0.5;
  const PROP_MAX_WORDS = 700;

  const propFlatText = s => String(s || '').replace(/\s+/g, ' ').trim();
  const propTokens = s => String(s || '').toLowerCase().match(/[\w']+/g) || [];
  const propBigrams = s => {
    const t = String(s || '').toLowerCase().replace(/[^\w]+/g, ' ').trim();
    const out = [];
    for (let k = 0; k + 1 < t.length; k++) {
      if (t[k] !== ' ' && t[k + 1] !== ' ') out.push(t.slice(k, k + 2));
    }
    return out;
  };
  const propDice = (a, b) => {
    if (!a.length || !b.length) return 0;
    const have = new Map();
    for (const w of a) have.set(w, (have.get(w) || 0) + 1);
    let hit = 0;
    for (const w of b) {
      const n = have.get(w);
      if (n) { hit++; have.set(w, n - 1); }
    }
    return (2 * hit) / (a.length + b.length);
  };

  // Unwrap soft line wraps inside list items and paragraphs, and resolve relative
  // markdown links against the GitHub file URL before calling renderMarkdownToHtml.
  const propPrepareMd = (md, baseUrl) => {
    const lines = String(md || '').replace(/\r\n?/g, '\n').split('\n');
    const out = [];
    let inFence = false;
    const isStart = line => /^(?:\s*(?:[-*+]|\d+[.)])\s+|#{1,6}\s+|>\s?|\|.+\|\s*$|---+\s*$)/.test(line);
    for (const rawLine of lines) {
      const trimmed = rawLine.trim();
      if (/^(?:`{3,}|~{3,})/.test(trimmed)) {
        inFence = !inFence;
        out.push(rawLine);
        continue;
      }
      if (inFence) { out.push(rawLine); continue; }
      if (!trimmed) { out.push(''); continue; }
      if (isStart(rawLine)) {
        out.push(rawLine.replace(/^(\s*\d+)\)\s+/, '$1. '));
        continue;
      }
      const prev = out.length ? out[out.length - 1] : '';
      if (prev && !/^(?:---+\s*$|#{1,6}\s+|\|.+\|\s*$)/.test(prev.trim())) {
        out[out.length - 1] = prev.replace(/\s+$/, '') + ' ' + trimmed;
      } else {
        out.push(rawLine);
      }
    }
    let text = out.join('\n');
    if (baseUrl) {
      const parts = text.split(/(```[\s\S]*?```|`[^`\n]+`)/g);
      text = parts.map((chunk, idx) => {
        if (idx % 2 === 1) return chunk;
        return chunk.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, label, target) => {
          if (/^(?:https?:\/\/|mailto:)/i.test(target)) return m;
          try {
            return `[${label}](${new URL(target, baseUrl).href})`;
          } catch {
            return m;
          }
        });
      }).join('');
    }
    return text;
  };

  const propRenderMd = (md, baseUrl) => renderMarkdownToHtml(propPrepareMd(md, baseUrl));

  const propStripClasses = root => {
    const walker = (root.ownerDocument || document).createTreeWalker(root, 1);
    for (let el = root; el; el = walker.nextNode()) {
      if (el.nodeType === 1 && el.hasAttribute?.('class')) {
        const kept = String(el.getAttribute('class') || '').split(/\s+/).filter(c => c && !c.startsWith('md-'));
        if (kept.length) el.setAttribute('class', kept.join(' '));
        else el.removeAttribute('class');
      }
      if (el.nodeType === 1 && el.hasAttribute?.('data-tts-block')) {
        el.removeAttribute('data-tts-block');
      }
    }
  };

  const propExtractBlocks = html => {
    const box = document.createElement('div');
    box.innerHTML = html;
    const out = [];
    for (const child of Array.from(box.children)) {
      if (child.tagName === 'DIV' && child.hasAttribute('data-tts-block')) {
        for (const inner of Array.from(child.children)) {
          propStripClasses(inner);
          out.push(inner);
        }
      } else {
        propStripClasses(child);
        out.push(child);
      }
    }
    return out;
  };

  const propWordRuns = (oldText, newText) => {
    const os = String(oldText || ''), ns = String(newText || '');
    const oa = os.split(/(\s+)/).filter(Boolean);
    const na = ns.split(/(\s+)/).filter(Boolean);
    if (!oa.length && !na.length) return [];
    if (oa.length > PROP_MAX_WORDS || na.length > PROP_MAX_WORDS) {
      return os === ns ? [{ type: 'equal', text: os }] : [{ type: 'change', o: os, n: ns }];
    }
    const n = oa.length, m = na.length;
    const dp = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        dp[i][j] = oa[i] === na[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
    const coarse = [];
    let cur = null;
    const flush = () => {
      if (cur) { coarse.push({ type: 'change', o: cur.o, n: cur.n }); cur = null; }
    };
    const pushEq = text => {
      flush();
      const prev = coarse[coarse.length - 1];
      if (prev && prev.type === 'equal') prev.text += text;
      else coarse.push({ type: 'equal', text });
    };
    let i = 0, j = 0;
    while (i < n && j < m) {
      if (oa[i] === na[j]) { pushEq(oa[i++]); j++; }
      else if (dp[i + 1][j] >= dp[i][j + 1]) { (cur ||= { o: '', n: '' }).o += oa[i++]; }
      else { (cur ||= { o: '', n: '' }).n += na[j++]; }
    }
    while (i < n) (cur ||= { o: '', n: '' }).o += oa[i++];
    while (j < m) (cur ||= { o: '', n: '' }).n += na[j++];
    flush();
    for (let again = true; again;) {
      again = false;
      for (let k = 1; k < coarse.length - 1; k++) {
        const e = coarse[k];
        if (e.type === 'equal' && e.text.trim().length <= PROP_ABSORB
            && coarse[k - 1].type === 'change' && coarse[k + 1].type === 'change') {
          const x = coarse[k - 1], y = coarse[k + 1];
          coarse.splice(k - 1, 3, { type: 'change', o: x.o + e.text + y.o, n: x.n + e.text + y.n });
          again = true;
          break;
        }
      }
    }
    return coarse;
  };

  const propChangedShare = (rs, a, b) => {
    let n = 0;
    for (const r of rs) if (r.type === 'change') n += (r.o || '').length + (r.n || '').length;
    return a.length + b.length ? n / (a.length + b.length) : 0;
  };

  // Port of lib/kits/md-diff.js mark() using numeric 4 for createTreeWalker (NodeFilter.SHOW_TEXT).
  const propMarkDom = (root, coarse) => {
    const doc = root.ownerDocument || document;
    const walker = doc.createTreeWalker(root, 4);
    const nodes = [];
    let total = 0;
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      nodes.push({ node: n, start: total, len: n.data.length });
      total += n.data.length;
    }
    const real = t => t && t.trim();
    const ops = [];
    let pos = 0;
    for (const r of coarse) {
      if (r.type === 'equal') { pos += r.text.length; continue; }
      if (real(r.o)) ops.push({ kind: 'del', at: pos, text: r.o });
      if (r.n) {
        if (real(r.n)) {
          const lead = r.n.length - r.n.replace(/^\s+/, '').length;
          const trail = r.n.length - r.n.replace(/\s+$/, '').length;
          ops.push({ kind: 'ins', at: pos + lead, to: pos + r.n.length - trail });
        }
        pos += r.n.length;
      }
    }
    const perNode = new Map();
    const pushOp = (rec, op) => {
      if (!perNode.has(rec)) perNode.set(rec, []);
      perNode.get(rec).push(op);
    };
    const last = [...nodes].reverse().find(r => real(r.node.data)) || nodes[nodes.length - 1];
    const mk = (tag, cls, txt) => {
      const el = doc.createElement(tag);
      el.className = cls;
      if (txt != null) el.textContent = txt;
      return el;
    };
    for (const op of ops) {
      if (op.kind === 'ins') {
        for (const rec of nodes) {
          const s = Math.max(op.at, rec.start), e = Math.min(op.to, rec.start + rec.len);
          if (e > s && real(rec.node.data.slice(s - rec.start, e - rec.start))) {
            pushOp(rec, { kind: 'ins', from: s - rec.start, to: e - rec.start });
          }
        }
      } else {
        let rec = nodes.find(r => op.at >= r.start && op.at < r.start + r.len);
        if (rec && !real(rec.node.data) && op.at === rec.start) {
          rec = nodes.find(r => r.start + r.len === op.at && real(r.node.data)) || rec;
        }
        rec = rec || last;
        if (!rec) { root.append(mk('del', 'wt-rl-del', op.text)); continue; }
        pushOp(rec, { kind: 'del', from: Math.min(op.at - rec.start, rec.len), text: op.text });
      }
    }
    const rank = o => (o.kind === 'ins' ? 0 : 1);
    for (const [rec, list] of perNode) {
      list.sort((x, y) => y.from - x.from || rank(x) - rank(y));
      for (const op of list) {
        const tail = rec.node.splitText(op.from);
        if (op.kind === 'del') {
          tail.parentNode.insertBefore(mk('del', 'wt-rl-del', op.text), tail);
        } else {
          if (op.to - op.from < tail.data.length) tail.splitText(op.to - op.from);
          const ins = mk('ins', 'wt-rl-ins');
          tail.replaceWith(ins);
          ins.append(tail);
        }
      }
    }
    return root;
  };

  // Dice + bigram pairing over a non-equal gap, modeled on lib/kits/md-diff.js pairUp().
  const propPairUp = (olds, news) => {
    if (!olds.length) return news.map((el, j) => ({ kind: 'added', o: null, n: el, oi: -1, ni: j, at: j }));
    if (!news.length) return olds.map((el, i) => ({ kind: 'removed', o: el, n: null, oi: i, ni: -1, at: 0 }));
    if (olds.length === 1 && news.length === 1 && olds[0].tagName === news[0].tagName) {
      return [{ kind: 'changed', o: olds[0], n: news[0], oi: 0, ni: 0, at: 0 }];
    }
    const ot = olds.map(el => propTokens(el.textContent));
    const nt = news.map(el => propTokens(el.textContent));
    const ob = olds.map(el => propBigrams(el.textContent));
    const nb = news.map(el => propBigrams(el.textContent));
    const cand = [];
    for (let i = 0; i < olds.length; i++) {
      for (let j = 0; j < news.length; j++) {
        const score = propDice(ot[i], nt[j]);
        if (score >= PROP_PAIR_FLOOR) { cand.push({ i, j, score }); continue; }
        const b = olds[i].tagName === news[j].tagName ? propDice(ob[i], nb[j]) : 0;
        if (b >= PROP_BIGRAM_FLOOR) cand.push({ i, j, score: PROP_PAIR_FLOOR * b });
      }
    }
    cand.sort((x, y) => y.score - x.score);
    const forOld = new Array(olds.length).fill(-1);
    const forNew = new Array(news.length).fill(-1);
    for (const c of cand) {
      if (forOld[c.i] >= 0 || forNew[c.j] >= 0) continue;
      forOld[c.i] = c.j; forNew[c.j] = c.i;
    }
    const events = [];
    for (let j = 0; j < news.length; j++) {
      events.push(forNew[j] >= 0
        ? { at: j, rank: 1, kind: 'changed', o: olds[forNew[j]], n: news[j], oi: forNew[j], ni: j }
        : { at: j, rank: 1, kind: 'added', o: null, n: news[j], oi: -1, ni: j });
    }
    for (let i = 0; i < olds.length; i++) {
      if (forOld[i] >= 0) continue;
      let at = news.length;
      for (let k = i + 1; k < olds.length; k++) if (forOld[k] >= 0) { at = forOld[k]; break; }
      events.push({ at, rank: 0, kind: 'removed', o: olds[i], n: null, oi: i, ni: -1 });
    }
    events.sort((x, y) => x.at - y.at || x.rank - y.rank);
    return events;
  };

  const propAlignUnits = (oldEls, newEls) => {
    const ot = oldEls.map(el => propFlatText(el.textContent));
    const nt = newEls.map(el => propFlatText(el.textContent));
    const n = ot.length, m = nt.length;
    const dp = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        dp[i][j] = ot[i] === nt[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
    const out = [];
    let pendO = [], pendN = [];
    const flush = () => {
      if (!pendO.length && !pendN.length) return;
      const evs = propPairUp(pendO, pendN);
      const expanded = [];
      for (const e of evs) {
        if (e.kind !== 'changed') { expanded.push(e); continue; }
        const aTxt = propFlatText(e.o.textContent);
        const bTxt = propFlatText(e.n.textContent);
        const rs = propWordRuns(aTxt, bTxt);
        if (propChangedShare(rs, aTxt, bTxt) > PROP_REWRITE) {
          expanded.push({ kind: 'removed', o: e.o, n: null });
          expanded.push({ kind: 'added', o: null, n: e.n });
        } else {
          expanded.push({ kind: 'changed', o: e.o, n: e.n, runs: rs });
        }
      }
      // Keep removals ordered before additions inside each contiguous run.
      for (let a = 0; a < expanded.length;) {
        let b = a;
        while (b < expanded.length && expanded[b].kind !== 'changed') b++;
        if (b > a) {
          const part = expanded.slice(a, b);
          expanded.splice(a, b - a, ...part.filter(x => x.kind === 'removed'), ...part.filter(x => x.kind !== 'removed'));
          a = b;
        } else {
          a++;
        }
      }
      out.push(...expanded);
      pendO = []; pendN = [];
    };
    let i = 0, j = 0;
    while (i < n && j < m) {
      if (ot[i] === nt[j]) {
        flush();
        out.push({ kind: 'same', o: oldEls[i++], n: newEls[j++] });
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        pendO.push(oldEls[i++]);
      } else {
        pendN.push(newEls[j++]);
      }
    }
    while (i < n) pendO.push(oldEls[i++]);
    while (j < m) pendN.push(newEls[j++]);
    flush();
    return out;
  };

  const propUnitMatches = (liveEl, oldEl) => {
    const lt = normalizePlain(liveEl.textContent);
    const ot = normalizePlain(oldEl.textContent);
    if (!ot || !lt) return false;
    if (lt === ot) return true;
    const prefix = ot.slice(0, Math.min(40, ot.length));
    return prefix.length >= 16 && (lt.startsWith(prefix) || ot.startsWith(lt.slice(0, Math.min(40, lt.length))));
  };

  let activePreviewReplaced = [];
  let activePreviewInserted = [];
  let activePreviewTags = [];
  let activePreviewBanners = [];
  const clearPagePreviews = () => {
    for (const tag of activePreviewTags) { try { tag.remove(); } catch {} }
    activePreviewTags = [];
    for (const el of activePreviewInserted) { try { el.remove(); } catch {} }
    activePreviewInserted = [];
    for (let i = activePreviewReplaced.length - 1; i >= 0; i--) {
      const r = activePreviewReplaced[i];
      try { if (r.current.parentNode) r.current.replaceWith(r.original); } catch {}
    }
    activePreviewReplaced = [];
    for (const b of activePreviewBanners) { try { b.remove(); } catch {} }
    activePreviewBanners = [];
    document.getElementById('wt-prop-preview-style')?.remove();
  };
  const ensurePreviewStyle = () => {
    if (document.getElementById('wt-prop-preview-style')) return;
    const st = document.createElement('style');
    st.id = 'wt-prop-preview-style';
    st.textContent = `
      .wt-rl-changed{border-left:3px solid rgba(217,119,6,.68);padding-left:10px;margin-left:-13px;border-radius:1px}
      li.wt-rl-changed{padding-left:8px;margin-left:-11px}
      .wt-rl-ins{background:rgba(22,163,74,.16);border-radius:2px;padding:0 2px;text-decoration:none;color:inherit}
      .wt-rl-del{background:rgba(220,38,38,.16);border-radius:2px;padding:0 2px;text-decoration:line-through;text-decoration-color:rgba(185,28,28,.7);color:inherit}
      .wt-rl-removed{background:rgba(220,38,38,.055);border-left:3px solid rgba(220,38,38,.58);padding:4px 8px 4px 10px;margin:4px 0 4px -13px;border-radius:3px;text-decoration:line-through;text-decoration-color:rgba(185,28,28,.55);opacity:.8}
      li.wt-rl-removed{list-style:none;padding:4px 8px;margin:4px 0 4px -11px}
      .wt-rl-added{background:rgba(22,163,74,.06);border-left:3px solid rgba(22,163,74,.68);padding:4px 8px 4px 10px;margin:4px 0 4px -13px;border-radius:3px}
      li.wt-rl-added{list-style:none;padding:4px 8px;margin:4px 0 4px -11px}
      .wt-rl-added ul,.wt-rl-added ol{margin-top:4px;margin-bottom:2px;padding-left:1.35em}
      .wt-rl-added li{margin:3px 0}
      .wt-rl-pill{display:inline-flex;align-items:center;gap:3px;font:600 10.5px/1.2 ui-sans-serif,-apple-system,system-ui,sans-serif;padding:2px 6px;border-radius:9999px;background:rgba(241,245,249,.94);border:1px solid rgba(148,163,184,.42);color:#475569;text-decoration:none;margin:0 6px 2px 0;vertical-align:middle}
      .wt-rl-pill:hover{background:#e2e8f0;color:#0f172a;text-decoration:none}
      .wt-prop-banner{margin:0 0 12px;border:1px solid rgba(148,163,184,.35);border-left:3px solid rgba(217,119,6,.68);background:rgba(248,250,252,.9);color:#334155;border-radius:6px;padding:7px 10px;font:12px/1.4 ui-sans-serif,-apple-system,system-ui,sans-serif}
      .wt-prop-banner a{color:#1d4ed8;font-weight:600;text-decoration:none}
      @media (prefers-color-scheme:dark){
        .wt-rl-ins{background:rgba(46,160,67,.28)}
        .wt-rl-del{background:rgba(248,81,73,.28);text-decoration-color:rgba(255,123,114,.8)}
        .wt-rl-removed{background:rgba(248,81,73,.1);border-left-color:rgba(248,81,73,.65);text-decoration-color:rgba(255,123,114,.6)}
        .wt-rl-added{background:rgba(46,160,67,.12);border-left-color:rgba(46,160,67,.7)}
        .wt-rl-pill{background:rgba(30,41,59,.92);border-color:rgba(100,116,139,.45);color:#cbd5e1}
        .wt-rl-pill:hover{background:#334155;color:#f8fafc}
        .wt-prop-banner{background:rgba(30,41,59,.6);border-color:rgba(100,116,139,.4);color:#e2e8f0}
        .wt-prop-banner a{color:#60a5fa}
      }
    `;
    document.head.append(st);
  };

  const makePropPill = (item, openUrl) => {
    const a = document.createElement('a');
    a.className = 'wt-rl-pill';
    a.href = openUrl;
    a.target = '_blank';
    a.rel = 'noopener';
    a.textContent = `${item.animal ? item.animal + ' ' : ''}#${item.n} \u2197`;
    return a;
  };

  const attachPill = (targetEl, item, openUrl) => {
    if (!targetEl) return;
    const pill = makePropPill(item, openUrl);
    targetEl.insertBefore(pill, targetEl.firstChild);
    activePreviewTags.push(pill);
  };

  const applyAlignedToLive = (aligned, liveMatches, parentEl, item, openUrl) => {
    let firstTouched = null;
    let cursor = 0;
    const nextLiveAfter = idx => {
      for (let k = idx; k < aligned.length; k++) {
        if (aligned[k].kind === 'same' || aligned[k].kind === 'changed' || aligned[k].kind === 'removed') {
          const hit = aligned[k].live;
          if (hit && hit.parentNode === parentEl) return hit;
        }
      }
      return null;
    };
    const oldLiveList = [];
    for (const op of aligned) {
      if (op.o) op.live = liveMatches[cursor++] || null;
      if (op.live) oldLiveList.push(op.live);
    }
    const afterLast = oldLiveList.length ? oldLiveList[oldLiveList.length - 1].nextSibling : null;

    for (let k = 0; k < aligned.length; k++) {
      const op = aligned[k];
      if (op.kind === 'same') continue;
      if (op.kind === 'changed' && op.live && op.live.parentNode) {
        const original = op.live.cloneNode(true);
        const replacement = op.n.cloneNode(true);
        propMarkDom(replacement, op.runs);
        replacement.classList.add('wt-rl-changed');
        replacement.setAttribute('data-wt-prop-preview', item.holdId);
        op.live.replaceWith(replacement);
        op.live = replacement;
        activePreviewReplaced.push({ current: replacement, original });
        if (!firstTouched) firstTouched = replacement;
      } else if (op.kind === 'removed' && op.live && op.live.parentNode) {
        const original = op.live.cloneNode(true);
        const removedEl = op.live.cloneNode(true);
        removedEl.classList.add('wt-rl-removed');
        removedEl.setAttribute('data-wt-prop-preview', item.holdId);
        op.live.replaceWith(removedEl);
        op.live = removedEl;
        activePreviewReplaced.push({ current: removedEl, original });
        if (!firstTouched) firstTouched = removedEl;
      } else if (op.kind === 'added') {
        const addedEl = op.n.cloneNode(true);
        addedEl.classList.add('wt-rl-added');
        addedEl.setAttribute('data-wt-prop-preview', item.holdId);
        const before = nextLiveAfter(k + 1) || afterLast;
        if (before && before.parentNode === parentEl) parentEl.insertBefore(addedEl, before);
        else parentEl.append(addedEl);
        activePreviewInserted.push(addedEl);
        if (!firstTouched) firstTouched = addedEl;
      }
    }
    if (firstTouched) attachPill(firstTouched, item, openUrl);
    return firstTouched;
  };

  const applyPagePreviews = () => {
    clearPagePreviews();
    const selected = state.propsItems.filter(it => state.propsPreviewAll || state.propsPreviewIds.has(it.holdId));
    if (!selected.length) return;
    const container = document.querySelector('article.markdown-body, .markdown-body');
    if (!container) return;
    ensurePreviewStyle();
    const unmatched = [];
    let firstEl = null;

    for (const item of selected) {
      const openUrl = `https://mehrlander.github.io/web-tools/app/?view=props&item=${encodeURIComponent(item.holdId)}`;
      const baseUrl = `https://github.com/${item.repo}/blob/${encodeURIComponent(item.base || 'main')}/${item.path}`;
      const edits = item.new ? [{ from: '', to: item.content || '' }] : (item.edits || []);
      for (const ed of edits) {
        if (!ed.from) {
          unmatched.push({ item, openUrl });
          continue;
        }
        const oldBlocks = propExtractBlocks(propRenderMd(ed.from, baseUrl));
        const newBlocks = propExtractBlocks(propRenderMd(ed.to || '', baseUrl));
        let touched = null;

        // Single-list edit fast path: patch individual <li> elements inside GitHub's native list.
        if (oldBlocks.length === 1 && newBlocks.length === 1
            && (oldBlocks[0].tagName === 'UL' || oldBlocks[0].tagName === 'OL')
            && (newBlocks[0].tagName === 'UL' || newBlocks[0].tagName === 'OL')) {
          const oldLis = Array.from(oldBlocks[0].children).filter(el => el.tagName === 'LI');
          const newLis = Array.from(newBlocks[0].children).filter(el => el.tagName === 'LI');
          const lists = Array.from(container.querySelectorAll('ul, ol'));
          let matchList = null, matchSlice = null;
          for (const ul of lists) {
            const kids = Array.from(ul.children).filter(el => el.tagName === 'LI' && !el.hasAttribute('data-wt-prop-preview'));
            if (kids.length < oldLis.length) continue;
            for (let start = 0; start <= kids.length - oldLis.length; start++) {
              let ok = true;
              for (let k = 0; k < oldLis.length; k++) {
                if (!propUnitMatches(kids[start + k], oldLis[k])) { ok = false; break; }
              }
              if (ok) { matchList = ul; matchSlice = kids.slice(start, start + oldLis.length); break; }
            }
            if (matchList) break;
          }
          if (matchList && matchSlice) {
            const aligned = propAlignUnits(oldLis, newLis);
            touched = applyAlignedToLive(aligned, matchSlice, matchList, item, openUrl);
          }
        }

        // General block path: match top-level blocks sequentially inside container.
        if (!touched && oldBlocks.length) {
          const liveBlocks = Array.from(container.querySelectorAll('p, h1, h2, h3, h4, h5, h6, blockquote, pre, ul, ol, table'))
            .filter(el => !el.hasAttribute('data-wt-prop-preview') && !el.closest('[data-wt-prop-preview]'));
          const topBlocks = liveBlocks.filter(el => !el.parentElement?.closest('li, blockquote'));
          let matchSlice = null, parentEl = null;
          for (const pool of [topBlocks, liveBlocks]) {
            for (let start = 0; start <= pool.length - oldBlocks.length; start++) {
              let ok = true;
              for (let k = 0; k < oldBlocks.length; k++) {
                if (!propUnitMatches(pool[start + k], oldBlocks[k])) { ok = false; break; }
              }
              if (ok) {
                const candidate = pool.slice(start, start + oldBlocks.length);
                const p0 = candidate[0]?.parentNode;
                if (p0 && candidate.every(el => el.parentNode === p0)) {
                  matchSlice = candidate;
                  parentEl = p0;
                  break;
                }
              }
            }
            if (matchSlice) break;
          }
          if (matchSlice && parentEl) {
            const aligned = propAlignUnits(oldBlocks, newBlocks);
            touched = applyAlignedToLive(aligned, matchSlice, parentEl, item, openUrl);
          }
        }

        if (touched) {
          if (!firstEl) firstEl = touched;
        } else {
          unmatched.push({ item, openUrl });
        }
      }
    }
    if (unmatched.length) {
      const seen = new Set();
      const unique = unmatched.filter(u => !seen.has(u.item.holdId) && seen.add(u.item.holdId));
      const banner = document.createElement('div');
      banner.className = 'wt-prop-banner';
      banner.innerHTML = `${unique.length} proposition${unique.length === 1 ? '' : 's'} not matched inline: `
        + unique.map(u => `<a href="${esc(u.openUrl)}" target="_blank" rel="noopener">${esc((u.item.animal ? u.item.animal + ' ' : '') + '#' + u.item.n)} \u2197</a>`).join(', ');
      container.prepend(banner);
      activePreviewBanners.push(banner);
      if (!firstEl) firstEl = banner;
    }
    try { firstEl?.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch {}
  };

  const updatePropBadge = () => {
    const badge = q('.fab-prop-badge');
    const count = state.propsItems.length;
    if (badge) {
      badge.textContent = count > 9 ? '9+' : String(count);
      badge.hidden = count === 0;
    }
    btn.title = count > 0
      ? `Web tools (${count} open proposition${count === 1 ? '' : 's'} on this document)`
      : 'Web tools';
    btn.setAttribute('aria-label', btn.title);
    syncDynamicSlides();
  };

  const ghGetJson = (url, token) => new Promise((resolve, reject) => {
    try {
      gmXhrFn({
        method: 'GET', url, timeout: 12000, anonymous: true,
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' },
        onload: r => {
          if (r?.status >= 200 && r.status < 300) {
            try { resolve(JSON.parse(r.responseText)); } catch (e) { reject(e); }
          } else {
            reject(new Error('HTTP ' + (r?.status || 0)));
          }
        },
        onerror: () => reject(new Error('Network error')),
        ontimeout: () => reject(new Error('Request timed out')),
      });
    } catch (e) { reject(e); }
  });
  const ghGetText = (url, token) => new Promise((resolve, reject) => {
    try {
      gmXhrFn({
        method: 'GET', url, timeout: 12000, anonymous: true,
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github.raw+json' },
        onload: r => (r?.status >= 200 && r.status < 300) ? resolve(String(r.responseText || '')) : reject(new Error('HTTP ' + (r?.status || 0))),
        onerror: () => reject(new Error('Network error')),
        ontimeout: () => reject(new Error('Request timed out')),
      });
    } catch (e) { reject(e); }
  });

  const loadGitHubPropositions = async (force = false) => {
    const ghDoc = parseGitHubDoc(location);
    state.ghDoc = ghDoc;
    if (!ghDoc) {
      state.propsItems = [];
      state.propsStatus = 'idle';
      updatePropBadge();
      return;
    }
    if (!force && state.propsUrl === ghDoc.url && (state.propsStatus === 'ready' || state.propsStatus === 'loading')) return;
    state.propsUrl = ghDoc.url;
    state.propsAutoSelected = false;
    state.propsPreviewAll = false;
    state.propsPreviewIds = new Set();
    clearPagePreviews();
    if (!hasRealGm || !gmXhrFn) {
      state.propsStatus = 'no-gm';
      state.propsItems = [];
      updatePropBadge();
      return;
    }
    let token = '';
    try { token = String(await gmGetFn(GH_TOKEN_KEY) || '').trim(); } catch {}
    if (!isGhToken(token)) {
      state.propsStatus = 'no-token';
      state.propsItems = [];
      updatePropBadge();
      renderPropsSlide();
      return;
    }
    state.propsStatus = 'loading';
    state.propsError = '';
    updatePropBadge();
    renderPropsSlide();
    try {
      const tree = await ghGetJson(`https://api.github.com/repos/${PROPS_REPO}/git/trees/main:propositions`, token);
      const entries = Array.isArray(tree?.tree) ? tree.tree : [];
      let cache = {};
      try {
        const raw = await gmGetFn(PROPS_CACHE_KEY);
        if (raw) cache = JSON.parse(raw) || {};
      } catch {}
      const jsonEntries = entries.filter(e => e.type === 'blob' && /^\d+\.json$/.test(e.path));
      const decByNum = new Map();
      for (const e of entries) {
        const m = e.type === 'blob' && e.path.match(/^(\d+)\.decisions\.jsonl$/);
        if (m) decByNum.set(m[1], e);
      }
      const unseen = jsonEntries.filter(e => !cache[e.sha]);
      let nextIdx = 0;
      const worker = async () => {
        while (nextIdx < unseen.length) {
          const entry = unseen[nextIdx++];
          try {
            const text = await ghGetText(`https://api.github.com/repos/${PROPS_REPO}/git/blobs/${entry.sha}`, token);
            const rec = JSON.parse(text);
            if (!rec || rec.status !== 'open' || !Array.isArray(rec.documents)) {
              cache[entry.sha] = { closed: true };
            } else {
              cache[entry.sha] = {
                n: rec.n, animal: rec.animal || '', title: rec.title || '', why: rec.why || '',
                role: rec.role || '', needs: Array.isArray(rec.needs) ? rec.needs : [],
                documents: rec.documents.map(d => ({
                  status: d.status, draft: d.draft || 1, file: d.file || '', base: d.base || 'main',
                  summary: d.summary || '', why: d.why || '', pr: d.pr || '',
                  new: !!d.new, content: d.new ? String(d.content || '').slice(0, 6000) : '',
                  edits: Array.isArray(d.edits) ? d.edits.map(x => ({ from: x.from || '', to: x.to || '', why: x.why || '' })) : [],
                })),
              };
            }
          } catch {}
        }
      };
      await Promise.all(Array.from({ length: Math.min(6, unseen.length) }, worker));
      if (unseen.length) {
        try { await gmSetFn(PROPS_CACHE_KEY, JSON.stringify(cache)); } catch {}
      }

      const matches = [];
      for (const entry of jsonEntries) {
        const rec = cache[entry.sha];
        if (!rec || rec.closed || !Array.isArray(rec.documents)) continue;
        for (let i = 0; i < rec.documents.length; i++) {
          const doc = rec.documents[i];
          if (doc.status !== 'held') continue;
          const hit = matchPropDoc(doc.file, ghDoc);
          if (!hit) continue;
          const docIndex = i + 1;
          let decided = false;
          const decEntry = decByNum.get(String(rec.n));
          if (decEntry) {
            try {
              const dText = await ghGetText(`https://api.github.com/repos/${PROPS_REPO}/git/blobs/${decEntry.sha}`, token);
              for (const line of dText.split('\n')) {
                if (!line.trim()) continue;
                const d = JSON.parse(line);
                if (d.document === docIndex && (d.draft || 1) === (doc.draft || 1)) { decided = true; break; }
              }
            } catch {}
          }
          if (decided) continue;
          matches.push({
            holdId: `${rec.n}-${docIndex}`,
            n: rec.n, animal: rec.animal, title: rec.title, why: rec.why || doc.why || '',
            role: rec.role, summary: doc.summary || rec.title, base: doc.base || 'main',
            file: doc.file, path: hit.path, repo: hit.repo, branch: hit.branch, pr: doc.pr,
            needs: rec.needs || [], new: doc.new, content: doc.content, edits: doc.edits || [],
          });
        }
      }
      if (state.propsUrl !== ghDoc.url) return;
      state.propsItems = matches;
      state.propsStatus = 'ready';
      updatePropBadge();
      renderPropsSlide();
    } catch (err) {
      if (state.propsUrl !== ghDoc.url) return;
      state.propsStatus = 'error';
      state.propsError = String(err?.message || err || 'Could not load propositions');
      updatePropBadge();
      renderPropsSlide();
    }
  };

  const PROP_ICONS = {
    eye: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>',
    eyeOff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.9 4.24A10.94 10.94 0 0 1 12 4c6.5 0 10 8 10 8a17.5 17.5 0 0 1-2.16 3.19"/><path d="M14.12 14.12a3 3 0 1 1-4.24-4.24"/><path d="M17.94 17.94A10.94 10.94 0 0 1 12 20c-6.5 0-10-8-10-8a18.45 18.45 0 0 1 5.06-5.94"/><line x1="2" y1="2" x2="22" y2="22"/></svg>',
    refresh: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36L21 8"/><path d="M21 3v5h-5"/></svg>',
    open: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3h7v7"/><path d="M10 14 21 3"/><path d="M21 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5"/></svg>',
    doc: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6"/><path d="M8 13h8"/><path d="M8 17h5"/></svg>',
    json: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 4C6.5 4 6 5 6 6.5V9c0 1.2-.5 2-1.8 2.5V12.5C5.5 13 6 13.8 6 15v2.5C6 19 6.5 20 8 20"/><path d="M16 4c1.5 0 2 1 2 2.5V9c0 1.2.5 2 1.8 2.5v1C18.5 13 18 13.8 18 15v2.5c0 1.5-.5 2.5-2 2.5"/></svg>',
    pr: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M13 6h3a2 2 0 0 1 2 2v7"/><line x1="6" y1="9" x2="6" y2="21"/></svg>',
    branch: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="6" y1="3" x2="6" y2="15"/><circle cx="18" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M18 9a9 9 0 0 1-9 9"/></svg>',
  };

  function renderPropsSlide() {
    const body = q('.props-body');
    if (!body) return;
    const ghDoc = state.ghDoc;
    if (!ghDoc) { body.innerHTML = '<p class="none">Open a GitHub file or repo page to check propositions.</p>'; return; }
    const fullPath = ghDoc.isRoot ? `${ghDoc.repo}:README.md` : `${ghDoc.repo}:${ghDoc.rest}`;
    const shortPath = ghDoc.isRoot ? 'README.md' : (ghDoc.rest || ghDoc.repo);
    if (state.propsStatus === 'no-gm') {
      body.innerHTML = `<div class="props-setup"><p class="props-setup-text">Propositions lookup requires the installed Userscripts extension (GM storage &amp; cross-origin fetch).</p></div>`;
      return;
    }
    if (state.propsStatus === 'no-token') {
      body.innerHTML = `<div class="props-setup">
        <p class="props-setup-title">Connect GitHub token for propositions</p>
        <p class="props-setup-sub">Visit Web Tools once to sync automatically into private GM storage, or paste a token here (stored only in GM storage, never on github.com).</p>
        <div class="props-cta-row props-cta-tight">
          <a class="props-btn primary" href="${esc(app)}" target="_blank" rel="noopener">Open Web Tools to sync</a>
        </div>
        <input type="password" class="props-token-input" data-prop-token-input placeholder="ghp_... or github_pat_..." />
        <button type="button" class="props-btn" data-prop-token-save>Save to GM storage</button>
      </div>`;
      body.querySelector('[data-prop-token-save]')?.addEventListener('click', async () => {
        const val = String(body.querySelector('[data-prop-token-input]')?.value || '').trim();
        if (!isGhToken(val)) return;
        await gmSetFn(GH_TOKEN_KEY, val);
        state.propsUrl = '';
        loadGitHubPropositions(true);
      });
      return;
    }
    const count = state.propsItems.length;
    const headHtml = `<div class="props-head">
      <span class="props-path" title="${esc(fullPath)}">${esc(shortPath)}</span>
      <span class="props-head-actions">
        ${count > 0 ? `<button type="button" class="props-icon-btn ${state.propsPreviewAll ? 'active' : ''}" data-props-preview-all title="${state.propsPreviewAll ? 'Restore page' : 'Preview all on page'}" aria-label="${state.propsPreviewAll ? 'Restore page' : 'Preview all on page'}">${state.propsPreviewAll ? PROP_ICONS.eyeOff : PROP_ICONS.eye}</button>` : ''}
        <button type="button" class="props-icon-btn ${state.propsStatus === 'loading' ? 'spin' : ''}" data-props-refresh title="Refresh propositions" aria-label="Refresh propositions">${PROP_ICONS.refresh}</button>
      </span>
    </div>`;
    let inner = '';
    if (state.propsStatus === 'loading' && !count) {
      inner = '<p class="none">Checking propositions…</p>';
    } else if (state.propsStatus === 'error') {
      inner = `<p class="none">Could not load propositions (${esc(state.propsError)}).</p>`;
    } else if (!count) {
      inner = '<p class="none">No open propositions affect this document.</p>';
    } else {
      inner = state.propsItems.map(it => {
        const wtItemUrl = `https://mehrlander.github.io/web-tools/app/?view=props&item=${encodeURIComponent(it.holdId)}`;
        const wtMatterUrl = `https://mehrlander.github.io/web-tools/pages/matter.html#id=${encodeURIComponent(it.n)}`;
        const recordUrl = `https://github.com/${PROPS_REPO}/blob/main/propositions/${encodeURIComponent(it.n)}.json`;
        const branchUrl = it.branch ? `https://github.com/${it.repo}/blob/${it.branch.split('/').map(encodeURIComponent).join('/')}/${it.path.split('/').map(encodeURIComponent).join('/')}` : '';
        let prLink = '';
        const prRef = it.pr || (it.needs.find(x => x?.pull)?.pull || '');
        const prMatch = String(prRef).match(/^([^/#]+)\/([^/#]+)#(\d+)$/);
        if (prMatch) prLink = `https://github.com/${prMatch[1]}/${prMatch[2]}/pull/${prMatch[3]}`;
        const isPreview = state.propsPreviewAll || state.propsPreviewIds.has(it.holdId);
        const editCount = it.new ? 'New doc' : `${(it.edits || []).length} edit${(it.edits || []).length === 1 ? '' : 's'}`;
        const showSummary = it.summary && it.summary !== it.title;
        return `<article class="props-card" data-prop-hold="${esc(it.holdId)}">
          <div class="props-card-top">
            <span class="props-animal">${esc(it.animal || '📄')}</span>
            <div class="props-title">#${esc(it.n)} · ${esc(it.title)}</div>
          </div>
          ${showSummary ? `<p class="props-summary">${esc(it.summary)}</p>` : ''}
          <div class="props-actions">
            <span class="props-meta-quiet">${esc(editCount)}</span>
            <span class="props-icon-row">
              <button type="button" class="props-icon-btn ${isPreview ? 'active' : ''}" data-prop-preview="${esc(it.holdId)}" title="${isPreview ? 'Restore page' : 'Preview on page'}" aria-label="${isPreview ? 'Restore page' : 'Preview on page'}">${isPreview ? PROP_ICONS.eyeOff : PROP_ICONS.eye}</button>
              <a class="props-icon-btn accent" href="${esc(wtItemUrl)}" target="_blank" rel="noopener" title="Open diff in Web Tools" aria-label="Open diff in Web Tools">${PROP_ICONS.open}</a>
              <a class="props-icon-btn" href="${esc(wtMatterUrl)}" target="_blank" rel="noopener" title="Proposition #${esc(it.n)}" aria-label="Proposition #${esc(it.n)}">${PROP_ICONS.doc}</a>
              <a class="props-icon-btn" href="${esc(recordUrl)}" target="_blank" rel="noopener" title="Record JSON on GitHub" aria-label="Record JSON on GitHub">${PROP_ICONS.json}</a>
              ${prLink ? `<a class="props-icon-btn" href="${esc(prLink)}" target="_blank" rel="noopener" title="PR #${esc(prMatch[3])}" aria-label="PR #${esc(prMatch[3])}">${PROP_ICONS.pr}</a>` : ''}
              ${branchUrl ? `<a class="props-icon-btn" href="${esc(branchUrl)}" target="_blank" rel="noopener" title="Branch ${esc(it.branch)}" aria-label="Branch ${esc(it.branch)}">${PROP_ICONS.branch}</a>` : ''}
            </span>
          </div>
        </article>`;
      }).join('');
    }
    body.innerHTML = headHtml + inner;
    body.querySelector('[data-props-refresh]')?.addEventListener('click', () => loadGitHubPropositions(true));
    body.querySelector('[data-props-preview-all]')?.addEventListener('click', () => {
      state.propsPreviewAll = !state.propsPreviewAll;
      if (!state.propsPreviewAll) state.propsPreviewIds.clear();
      applyPagePreviews();
      renderPropsSlide();
    });
    body.querySelectorAll('[data-prop-preview]').forEach(btnEl => {
      btnEl.addEventListener('click', () => {
        const id = btnEl.getAttribute('data-prop-preview');
        if (state.propsPreviewAll) {
          state.propsPreviewAll = false;
          state.propsPreviewIds = new Set(state.propsItems.map(x => x.holdId).filter(x => x !== id));
        } else if (state.propsPreviewIds.has(id)) {
          state.propsPreviewIds.delete(id);
        } else {
          state.propsPreviewIds.add(id);
        }
        applyPagePreviews();
        renderPropsSlide();
      });
    });
  }

  const checkGitHubNav = () => {
    if (location.hostname !== 'github.com') return;
    if (location.href !== state.propsUrl) loadGitHubPropositions(false);
  };
  if (location.hostname === 'github.com') {
    window.addEventListener('turbo:load', checkGitHubNav);
    window.addEventListener('pjax:end', checkGitHubNav);
    window.addEventListener('popstate', checkGitHubNav);
    loadGitHubPropositions(false);
  }

  document.documentElement.append(host);
  window.__wtLauncherMounted = true;
  window.__wtLauncherMounting = false;

  // The second half of the yield rule. A web-tools page boots its loader and
  // mounts the real fab after document-end, so the synchronous check above can
  // miss it; watching until it appears is what keeps the two from standing side
  // by side. After the bounded observation window, the normal FAB's own
  // registration request still hands over a page whose loader arrived late.
  const yieldToNormalFab = () => {
    if (!normalFabHost()) return false;
    bindBridgeRegistration();
    strip('');
    stopCollecting();
    host.remove();
    window.__wtLauncherMounted = false;
    window.removeEventListener('wt:bridge-registration-request', requestHandoff);
    return true;
  };
  const requestHandoff = () => {
    if (yieldToNormalFab()) watch.disconnect();
  };
  const watch = new MutationObserver(() => {
    if (typeof document === 'undefined' || !document) { watch.disconnect(); return; }
    if (yieldToNormalFab()) watch.disconnect();
  });
  window.addEventListener('wt:bridge-registration-request', requestHandoff);
  watch.observe(document.documentElement, { childList: true, subtree: true });
  setTimeout(() => watch.disconnect(), 10000);
};

// A mistake in this file must not end the stub that calls it. The stub asks for a
// newer build after this returns, and stubs installed before 2026-12-27 catch
// nothing, so a throw would keep the broken build on the phone until someone
// reinstalled. The copy the stub came with starts in its place.
window.wtLauncher = (installed => (opts = {}) => {
  for (const mount of [mountLauncher, installed]) {
    if (typeof mount !== 'function') continue;
    try { return mount(opts, !!installed); }
    catch (err) {
      console.warn('[wt launcher] a build threw as it mounted, called from build ' + BUILD + ':', err);
      if (opts?.gm) keepFailure(opts.gm, 'start', err);
      document.getElementById('wt-launcher')?.remove();
      window.__wtLauncherMounting = window.__wtLauncherMounted = false;
    }
  }
})(window.wtLauncher);
