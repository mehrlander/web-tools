// What a link handed to the app names, and how the app opens it.
//
// The app takes a link two ways: a drop (a `text/uri-list` dragged onto the
// window or a page it frames) and a paste (`text/plain`, outside a field).
// Until 2026-12-03 each had its own recognizer in app/index.html, and they
// disagreed: the drop took this app's address and pages/*.html, the paste took
// addresses, toss links, session ids and branches but not pages. This kit is
// the one rule list both call (inquiries/app-link-drop-jur75f.json in
// web-tools-private, question 7). docs/routes-paste.csv records each rule as a
// row, and node/test/link-route.test.mjs holds the two in step.
//
// Pure: it reads the location it is GIVEN, never `location`, and opens
// nothing. resolve() answers what the link names; the app's openLinkRoute()
// does the opening, since only the shell can route, reach the sessions cache,
// or resolve a short repo name against the estate.
//
// resolve(text, ctx) -> a route, or null for "stage it". ctx:
//   loc        a Location-like { href, pathname, search } for the app's page
//   hub        the repo the app's own pages live in (DEFAULT_REPO)
//   appViews   the estate's declared app views, for a render link's slug
//   gesture    'drop' or 'paste': a dropped link with a #stage= stages
//   estate     the estate's repos (owner/name); a GitHub URL into one, or into
//              any mehrlander repo, opens in the app (the github rule)
//   branches   { 'owner/name': [branch names] } where the shell knows them,
//              so a GitHub URL's ref with slashes splits where the name ends
//
// A route is { rule, kind, ... }, by kind:
//   app            { href, here }  push href and route; `here` false means it
//                  names another build (?use=), so the tab must load it
//   address        { addr }        a RepoAddress.fromPaste result: open the
//                  declared app view at that path, else the file
//   session        { agent }       a Claude session id: open its deck
//   session-short  { id, report, fallback? }  a record's short id: open its
//                  deck; on a miss, toast when `report`, else open
//                  `fallback` when there is one, else decline to the Stage
//   branch         { repo, name }  open the branch deck; `repo` is as
//                  written, possibly a short name or '', for the app to place
//
// A repository document also has a place in the app: the Map tab that holds
// it (PLACES, below). place(path) names that tab for any path, and the Map's
// distOwner reads it; mapSearch(repo, path, hub) gives the Map address of the
// entry, or '' where the Map holds none, for a document page to link to
// (inquiries/record-addresses-j78nq4.json in web-tools-private,
// question 6).
//
// Attaches to window.LinkRoute, loaded via gh.load('kits/link-route.js').
(() => {
  // THE RULES, IN ORDER. The first that answers wins, so a shape two rules
  // could read goes to the earlier: a link to pages/session.html is a page
  // before it is a session id. A drop's link and a paste's text both pass
  // through every rule. `label` is the row's surface name in
  // docs/routes-paste.csv.
  const RULES = [
    { id: 'document', label: 'App link: repository document' },
    { id: 'app-address', label: 'App link: app address' },
    { id: 'repo-page', label: 'App link: Web Tools page' },
    { id: 'toss-link', label: 'App link: toss link' },
    { id: 'repo-address', label: 'App link: repo address' },
    { id: 'github', label: 'App link: GitHub URL' },
    { id: 'session', label: 'App link: Claude session' },
    { id: 'branch', label: 'App link: branch address' },
    { id: 'short-id', label: 'App link: bare short id' },
  ];

  // The link a `text/uri-list` carries: its first line that is not a comment.
  function firstUri(list) {
    return String(list || '').split(/\r?\n/).map(l => l.trim()).find(l => l && !l.startsWith('#')) || '';
  }

  const pin = (q) => new URLSearchParams(q).get('use') || '';
  // Encode a query the way the router writes one: '/', ':' and '@' left bare,
  // since an address reads better with them and URLSearchParams decodes both.
  const bare = (p) => p.toString().replace(/%2F/gi, '/').replace(/%3A/gi, ':').replace(/%40/gi, '@');

  // The app's directory and its sibling pages/ directory, or '' where the app
  // is not laid out as <root>/app/ beside <root>/pages/.
  function dirs(loc) {
    const appDir = String(loc.pathname || '').replace(/[^/]*$/, '');
    const pagesDir = /\/app\/$/.test(appDir) ? appDir.replace(/app\/$/, 'pages/') : '';
    return { appDir, pagesDir };
  }

  function urlOf(text, loc) {
    try { return new URL(text, loc.href); } catch (e) { return null; }
  }
  function originOf(loc) {
    try { const o = new URL(loc.href).origin; return o === 'null' ? '' : o; } catch (e) { return ''; }
  }

  // ── Where a repository document lives in the app ──────────────────────
  // One rule, not a mapping per document: the Map tab whose inventory holds
  // the path, tried in order, the first that answers winning. `of` returns
  // the value of the tab's item key (`key`, an address key the Map reads into
  // mapCtx), true for the tab alone, or nothing.
  //   an agent definition                         Agents, &agent=<name>
  //   a file in a skill's folder under skills/    Skills, &skill=<folder>
  //   skills/ itself, or a file directly in it    Skills
  //   a script in a docs/harness.csv layer        Automation, &tool=<path>
  //   a file under docs/ (docs/docs.csv's scope)  Docs, &doc=<path>
  // A path no row answers has no Map entry. Script layers are docs/harness.csv's
  // outside skills/, whose files Skills holds; node/test/ is docs/tests.csv's.
  const SCRIPT_DIR = /^(?:python|node|\.githooks|\.github\/workflows|\.claude\/hooks)\//;
  const SCRIPT_FILE = /(?:^|\/)[^./]+$|\.(?:py|mjs|cjs|js|sh|ya?ml|ps1)$/;
  const PLACES = [
    { tab: 'agents', label: 'Agents', key: 'agent', of: p => (p.match(/^(?:skills\/agents|\.claude\/agents)\/([^/]+)\.md$/) || [])[1] },
    { tab: 'skills', label: 'Skills', key: 'skill', of: p => (p.match(/^skills\/([^/.]+)(?:\/|$)/) || [])[1] },
    { tab: 'skills', label: 'Skills', of: p => /^skills(?:\/[^/]+)?$/.test(p) },
    { tab: 'harness', label: 'Automation', key: 'tool',
      of: p => (p === '.claude/environment-setup.sh' || (SCRIPT_DIR.test(p) && !p.startsWith('node/test/') && SCRIPT_FILE.test(p))) && p },
    { tab: 'docs', label: 'Docs', key: 'doc', of: p => /^docs\/./.test(p) && p },
  ];
  // { tab, label, key, value } for a repository-relative path, or null.
  function place(path) {
    const p = String(path || '').replace(/^\/+|\/+$/g, '');
    for (const r of PLACES) {
      const v = r.of(p);
      if (v) return { tab: r.tab, label: r.label, key: v === true ? '' : r.key, value: v === true ? '' : v };
    }
    return null;
  }
  // The Map address of a document's entry, '?view=map&tab=…[&<key>=…]', or ''.
  // The Map reads the hub's own registries, so another repo's file has none.
  // A document's entry is the Docs view's Documents tab since 2026-12-06,
  // '?view=docs&doc=…'.
  function mapSearch(repo, path, hub = 'mehrlander/web-tools') {
    const at = repo === hub ? place(path) : null;
    if (!at) return '';
    const q = at.tab === 'docs' ? new URLSearchParams({ view: 'docs' })
      : new URLSearchParams({ view: 'map', tab: at.tab });
    if (at.key) q.set(at.key, at.value);
    return '?' + bare(q);
  }

  // ── document ─────────────────────────────────────────────────────────────
  // A link naming one repository document through what renders it: a toss
  // link's #data= or #gh= (when the path is not a page), pages/data-view.html's
  // src=, this app's address framing either page, or a GitHub blob URL. It
  // opens the document's Map entry when the Map can show that file: the hub's,
  // at no ref or main, since the Map reads the hub at the build's own ref. A
  // link pinned to another ref, another repo's file, or a path with no entry
  // declines to the next rule, which keeps the document page; that page links
  // to the entry (mapSearch, through toss-render's data view). An inquiry
  // record, by any of these or a bare address, opens in the Inquiries view.
  function addrOf(s) {
    let t = String(s || '');
    try { t = decodeURIComponent(t); } catch (e) {}
    const a = window.RepoAddress?.parse(t);
    return a ? { repo: a.repo, ref: a.ref || '', path: a.path.replace(/[?#].*$/, '') } : null;
  }
  function tossDoc(hash) {
    const f = String(hash || '').replace(/^#/, '');
    const m = f.match(/^(data|gh)=([^#&]+)/);
    const a = m && addrOf(m[2]);
    return a && !(m[1] === 'gh' && /\.html?$/i.test(a.path)) ? a : null;
  }
  function srcDoc(u, hub) {
    const src = new URLSearchParams(u.hash.replace(/^#/, '')).get('src') || u.searchParams.get('src') || '';
    if (!src) return null;
    return addrOf(src) || { repo: hub, ref: '', path: src.replace(/^\//, '') };
  }
  // The document a page link names, by the page's repo-relative path.
  function pageDoc(page, u, hub) {
    if (page === 'pages/toss-render.html') return tossDoc(u.hash);
    if (page === 'pages/data-view.html') return srcDoc(u, hub);
    return null;
  }
  function docOf(u, loc, ctx) {
    const gf = githubFile(u, ctx);
    if (gf) return gf;
    if (u.origin !== originOf(loc)) return /\/toss-render\.html$/.test(u.pathname) ? tossDoc(u.hash) : null;
    const { appDir } = dirs(loc);
    if (u.pathname === appDir || u.pathname === appDir + 'index.html') {
      const q = u.searchParams;
      const app = q.get('app') ? addrOf(q.get('app')) : q.get('appPath')
        ? { repo: q.get('appRepo') || ctx.hub, ref: q.get('appRef') || '', path: q.get('appPath') } : null;
      return app && app.repo === ctx.hub ? pageDoc(app.path, u, ctx.hub) : null;
    }
    const page = pageOf(u, loc);
    return page ? pageDoc(page, u, ctx.hub) : null;
  }
  function documentLink(u, loc, ctx) {
    const doc = docOf(u, loc, ctx);
    if (!doc || (doc.ref && doc.ref !== 'main')) return null;
    return docHref(doc, loc, ctx);
  }
  // An inquiry record has a place of its own, the Inquiries view, whichever
  // extension the link names it by.
  function docHref(doc, loc, ctx) {
    const id = window.RepoAddress?.inquiryAt(doc);
    const search = id ? '?view=inquiries&item=' + encodeURIComponent(id) : mapSearch(doc.repo, doc.path, ctx.hub);
    if (!search) return null;
    // The app's current ?use= rides along, so the entry opens in this build.
    const use = pin(loc.search);
    const href = dirs(loc).appDir + search + (use ? '&use=' + encodeURIComponent(use) : '');
    return { kind: 'app', href, here: true };
  }

  // ── github ───────────────────────────────────────────────────────────────
  // A github.com or raw.githubusercontent.com URL into an estate repo: one
  // whose owner is mehrlander, or one ctx.estate lists. Each shape opens the
  // view that already shows it; a shape with none (an issue, a single commit)
  // and any other repo's URL decline, so the link stages as before.
  //   /<repo>                          the repo's landing, ?repo=
  //   /blob/<ref>/<path>, raw          the file in the Repos browser at that
  //                                    ref (a hub document at main took the
  //                                    document rule first)
  //   /tree/<ref>/<dir>                the folder in the repo's Files view
  //   /pull/<n>[/files|/commits]       pages/branch.html#gh=<repo>&pr=<n>
  //   /compare/<base>...<head>         pages/branch.html#gh=<repo>@<head>&base=
  //   /commits/<ref>                   the branch deck, as /tree/<ref> is
  // A bare /tree/<ref>, and any /tree/ URL on an assistant branch, falls to
  // the branch rule.
  // A ref is a pin, main reading as none, as in the document rule. GitHub
  // writes a ref and a path with one slash between; splitRef finds the end.
  const OWNER = 'mehrlander';
  const ours = (repo, ctx) => repo.split('/')[0] === OWNER || (ctx.estate || []).includes(repo);
  // `names` is the repo's branch names where the shell knows them
  // (ctx.branches): the longest that the segments start with is the ref, so
  // docs/skills.naming splits where the branch ends. Without them, a
  // ref with an assistant prefix takes two segments and any other one.
  function splitRef(segs, names) {
    const dec = (x) => { try { return decodeURIComponent(x); } catch (e) { return x; } };
    const known = new Set(names || []);
    let n = 0;
    if (known.size) for (let k = segs.length; k >= 1 && !n; k--) if (known.has(dec(segs.slice(0, k).join('/')))) n = k;
    if (!n) {
      const PREFIX_RE = window.AssistantMark?.PREFIX_RE;
      n = segs.length > 2 && PREFIX_RE && PREFIX_RE.test(segs[0] + '/') ? 2 : 1;
    }
    const ref = dec(segs.slice(0, n).join('/'));
    return { ref: ref === 'main' ? '' : ref, path: dec(segs.slice(n).join('/')), known: n > 0 && known.has(ref) };
  }
  // { repo, ref, path } for a blob or raw file URL, on any repo, or null.
  function githubFile(u, ctx = {}) {
    const segs = u.pathname.split('/').filter(Boolean);
    const names = (ctx.branches || {})[segs[0] + '/' + segs[1]];
    const file = (rest) => { const { ref, path } = splitRef(rest, names); return { repo: segs[0] + '/' + segs[1], ref, path }; };
    if (u.host === 'raw.githubusercontent.com' && segs.length > 3)
      return file(segs[2] === 'refs' && segs[3] === 'heads' ? segs.slice(4) : segs.slice(2));
    if (u.host === 'github.com' && segs[2] === 'blob' && segs.length > 4) return file(segs.slice(3));
    return null;
  }
  function github(u, loc, ctx) {
    if (u.host !== 'github.com' && u.host !== 'raw.githubusercontent.com') return null;
    const segs = u.pathname.split('/').filter(Boolean);
    if (segs.length < 2) return null;
    const repo = segs[0] + '/' + segs[1];
    if (!ours(repo, ctx)) return null;
    const appHref = (q, frag = '') => {
      const search = '?' + bare(new URLSearchParams(q));
      return { kind: 'app', href: dirs(loc).appDir + search + (frag ? '#' + frag : ''), here: pin(search) === pin(loc.search) };
    };
    const page = (frag) => appHref({ app: ctx.hub + ':pages/branch.html' }, frag);
    const file = githubFile(u, ctx);
    if (file) return file.path ? { kind: 'address', addr: { ...file, query: '' } } : null;
    if (u.host !== 'github.com') return null;
    const [, , kind, ...rest] = segs;
    if (!kind) return appHref({ repo });
    // A tree URL is a folder where the ref ends before the path: at a branch
    // name the shell knows, or else at one segment. On an assistant branch
    // the shell does not list, it is the branch rule's (its deck), as before
    // this rule, since the URL does not mark where the name ends.
    if (kind === 'tree' && rest.length > 1) {
      const at = splitRef(rest, (ctx.branches || {})[repo]);
      const guessed = !at.known && window.AssistantMark?.PREFIX_RE?.test(rest[0] + '/');
      if (at.path && !guessed) return appHref({ repo, ...(at.ref ? { ref: at.ref } : {}), view: 'files', path: at.path });
      return null;
    }
    if (kind === 'pull' && /^\d+$/.test(rest[0] || ''))
      return page('gh=' + repo + '&pr=' + rest[0] + (rest[1] === 'files' ? '&pane=files' : ''));
    if (kind === 'compare' && rest.length) {
      let spec = rest.join('/');
      try { spec = decodeURIComponent(spec); } catch (e) {}
      const m = spec.match(/^(.+?)\.\.\.?(.+)$/);
      return m ? page('gh=' + repo + '@' + m[2] + '&base=' + m[1]) : null;
    }
    if (kind === 'commits' && rest.length) {
      let name = rest.join('/');
      try { name = decodeURIComponent(name); } catch (e) {}
      return { kind: 'branch', repo, name };
    }
    return null;
  }

  // ── app-address ──────────────────────────────────────────────────────────
  // Same origin, the app's own directory. The query and fragment are the
  // router's, unchanged. A dropped stage link (`#stage=`) declines: it already
  // means "stage these", and the Stage reads it. A pasted one replays as the
  // app's address, as the paste always did, since a paste's text would
  // otherwise land as a staged text file rather than as the set it names.
  function appAddress(u, loc, ctx) {
    const { appDir } = dirs(loc);
    if (u.pathname !== appDir && u.pathname !== appDir + 'index.html') return null;
    if (ctx.gesture === 'drop' && new URLSearchParams(u.hash.replace(/^#/, '')).has('stage')) return null;
    // An app view of a hub page that forwards into the app opens where the
    // page would send it (PAGE_FORWARDS), not as a frame of the page.
    const q = new URLSearchParams(u.search);
    const viewed = q.get('appPath') && (q.get('appRepo') || ctx.hub) === ctx.hub && !q.get('appRef') ? q.get('appPath')
      : (q.get('app') || '').startsWith(ctx.hub + ':') ? q.get('app').slice(ctx.hub.length + 1) : '';
    const fw = viewed && forwarded(viewed, new URLSearchParams(u.hash.replace(/^#/, '')), q.get('use') || '', loc);
    if (fw) return fw;
    return { kind: 'app', href: u.pathname + u.search + u.hash, here: pin(u.search) === pin(loc.search) };
  }

  // PAGES THAT FORWARD INTO THE APP. A page whose first script replaces its
  // own address with an app address is read here to that address, so a drop
  // or paste opens it directly rather than framing a page that would load
  // the app inside the app. Each entry mirrors the page's own script and
  // returns the app query it forwards to, or null. Today one page:
  // pages/session.html, where a session's short id with a user call opens
  // that call in Props (the page's first script).
  const PAGE_FORWARDS = {
    'pages/session.html': (p) => {
      const sid = String(p.get('id') || '').toLowerCase();
      const want = p.get('user-call') || p.get('call');
      if (!/^[0-9a-f]{8}$/.test(sid) || !want) return null;
      return { view: 'props', item: want.startsWith(sid + '-') ? want : sid + '-' + want, session: sid };
    },
  };
  function forwarded(page, params, use, loc) {
    const f = PAGE_FORWARDS[page] && PAGE_FORWARDS[page](params);
    if (!f) return null;
    const q = new URLSearchParams(f);
    if (use) q.set('use', use);
    const search = '?' + bare(q);
    return { kind: 'app', href: dirs(loc).appDir + search, here: pin(search) === pin(loc.search) };
  }

  // ── repo-page ────────────────────────────────────────────────────────────
  // Same origin, pages/*.html beside the app. It opens as the app view
  // `?app=<hub>:pages/<file>`, the route any page of a repo has, with the
  // page's own query and fragment as the view's fragment, the subject's
  // namespace (subjectParamsFor in app/index.html), so a look or walkthrough
  // fragment reaches the framed page whole. The page's ?use= picks the build.
  //
  // A session page naming only a record (`#id=<8 hex>`, `branch=` allowed)
  // opens that record's deck in the Sessions view, the page's app route, and
  // falls back to framing the page when the sessions cache has no such record.
  // toss-render is not a page here; the toss-link rule reads it.
  function framedPage(u, loc, ctx, page) {
    const { appDir } = dirs(loc);
    const q = new URLSearchParams(u.search), use = q.get('use') || '';
    q.delete('use');
    const sub = [q.toString(), u.hash.replace(/^#/, '')].filter(Boolean).join('&');
    const app = new URLSearchParams({ app: ctx.hub + ':' + page });
    if (use) app.set('use', use);
    const search = '?' + bare(app);
    return { kind: 'app', href: appDir + search + (sub ? '#' + sub : ''), here: pin(search) === pin(loc.search) };
  }
  function pageOf(u, loc) {
    const { pagesDir } = dirs(loc);
    if (!pagesDir || !u.pathname.startsWith(pagesDir) || !/\.html$/.test(u.pathname)) return '';
    return 'pages/' + u.pathname.slice(pagesDir.length);
  }
  // A turn page naming its turn by instant (`#id=<8 hex>&at=<instant>`), and
  // a session page naming a tab (`&pane=`), open the Sessions view at that
  // place, the address docs/APP.md gives a session's tab and turn (`item`,
  // `itemtab`, `at`). A turn named by number (`turn=`) keeps the framed page,
  // since the app's address names a turn by its instant alone.
  const SESSION_PANES = ['calls', 'overview', 'turns', 'views', 'files', 'record'];
  function sessionsAt(loc, id, tab, at) {
    const q = new URLSearchParams({ view: 'sessions', item: id.toLowerCase() });
    if (tab) q.set('itemtab', tab);
    if (at) q.set('at', at);
    const search = '?' + bare(q);
    return { kind: 'app', href: dirs(loc).appDir + search, here: pin(search) === pin(loc.search) };
  }
  function repoPage(u, loc, ctx) {
    const page = pageOf(u, loc);
    if (!page || page === 'pages/toss-render.html') return null;
    const fw = forwarded(page, new URLSearchParams([u.search.slice(1), u.hash.slice(1)].filter(Boolean).join('&')),
      new URLSearchParams(u.search).get('use') || '', loc);
    if (fw) return fw;
    const framed = framedPage(u, loc, ctx, page);
    const f = new URLSearchParams(u.hash.replace(/^#/, ''));
    const id = f.get('id') || '', only = (...ks) => [...f.keys()].every(k => ks.includes(k));
    if (u.search || !/^[0-9a-f]{8}$/i.test(id)) return framed;
    if (page === 'pages/session.html') {
      if (only('id', 'branch'))
        return { kind: 'session-short', id: id.toLowerCase(), report: false, fallback: framed };
      if (only('id', 'at') && f.get('at')) return sessionsAt(loc, id, 'turns', f.get('at'));
      if (only('id', 'branch', 'pane') && SESSION_PANES.includes(f.get('pane'))) return sessionsAt(loc, id, f.get('pane'), '');
    }
    if (page === 'pages/turn.html' && only('id', 'at') && f.get('at')) return sessionsAt(loc, id, 'turns', f.get('at'));
    return framed;
  }

  // ── toss-link ────────────────────────────────────────────────────────────
  // pages/toss-render.html with a route key in its fragment.
  //
  //   #gh=<repo>[@ref]:<path>[?query], same origin: the app address of the
  //   page it NAMES, not of toss-render, so a full app leaves for its own
  //   address (leaveForFullApp) and anything else frames. A declared app view
  //   for that repo and path, at no ref and with no manifest query, opens by
  //   its slug; otherwise `?app=<address>`, the pin kept whole. The page's
  //   ?query rides as the fragment, and toss-render's ?lib= moves to ?use=.
  //   What this cannot carry (a fragment after the query, a ?w=, ?refs= or
  //   ?top) frames toss-render itself as a hub page, which loses nothing.
  //
  //   any other route key, same origin (#data=, #audit=, #gz=): toss-render
  //   framed as a hub page, so the route's renderer shows it.
  //
  //   another origin: the file the fragment names, read by
  //   RepoAddress.fromPaste, opened as a repo address would be.
  function namedPage(u, loc, ctx) {
    const m = u.hash.match(/^#gh=([\s\S]+)$/);
    const RA = window.RepoAddress;
    if (!m || !RA) return null;
    let gh = m[1];
    try { gh = decodeURIComponent(gh); } catch (e) {}
    if (gh.includes('#')) return null;
    const qAt = gh.indexOf('?');
    const addr = RA.parse(qAt < 0 ? gh : gh.slice(0, qAt));
    const query = qAt < 0 ? '' : gh.slice(qAt + 1);
    if (!addr) return null;
    const tq = new URLSearchParams(u.search);
    if ([...tq.keys()].some(k => k !== 'lib' && k !== 'use')) return null;
    const use = tq.get('use') || tq.get('lib') || '';
    const view = !addr.ref && (ctx.appViews || []).find(v =>
      v.slug && !v.ref && !v.query && v.repo === addr.repo && v.path === addr.path);
    const app = new URLSearchParams({ app: view ? view.slug : RA.fmt(addr) });
    if (use) app.set('use', use);
    const search = '?' + bare(app);
    return { kind: 'app', href: dirs(loc).appDir + search + (query ? '#' + query : ''), here: pin(search) === pin(loc.search) };
  }
  function tossLink(u, loc, ctx, text) {
    if (!/\/toss-render\.html$/.test(u.pathname)) return null;
    if (u.origin === originOf(loc) && pageOf(u, loc) === 'pages/toss-render.html')
      return namedPage(u, loc, ctx) || framedPage(u, loc, ctx, 'pages/toss-render.html');
    const addr = window.RepoAddress?.fromPaste(text);
    return addr ? { kind: 'address', addr } : null;
  }

  // ── repo-address ─────────────────────────────────────────────────────────
  // The bare `owner/repo[@ref]:path[?query]` grammar, RepoAddress's to read.
  function repoAddress(text) {
    if (/^https?:\/\//i.test(text)) return null;
    const addr = window.RepoAddress?.fromPaste(text);
    return addr ? { kind: 'address', addr } : null;
  }

  // ── session ──────────────────────────────────────────────────────────────
  // A Claude session URL or bare `session_…` id, and a record's short id in
  // the two forms this estate hands one over: the bracketed id a rundown's
  // copy line ends with (`[8fbc1397]`, or `[8fbc1397]()`), and a session page
  // link on another origin (the same origin's is a page, above). Both are
  // this estate's own shapes, so a miss is reported rather than staged.
  function session(text) {
    const sm = text.match(/^(?:https?:\/\/claude\.ai\/code\/)?(session_[A-Za-z0-9]+)(?:[?#].*)?$/i);
    if (sm) return { kind: 'session', agent: sm[1] };
    const link = text.match(/\/pages\/session\.html#(?:[^#]*&)?id=([0-9a-f]{8})(?:&|$)/i);
    if (link) return { kind: 'session-short', id: link[1].toLowerCase(), report: true };
    const tag = text.match(/\[([0-9a-f]{8})\](?:\(\))?$/i);
    return tag ? { kind: 'session-short', id: tag[1].toLowerCase(), report: true } : null;
  }

  // ── branch ───────────────────────────────────────────────────────────────
  // A GitHub tree URL, `repo@branch` (the repo full or short, never with a
  // ':', which would make it an address), or a bare branch with an assistant
  // prefix (kits/assistant-mark.js). The repo is returned as written. Under
  // resolve(), which passes ctx, a GitHub URL into another repo stages, as the
  // github rule says.
  function branch(text, ctx = null) {
    const s = String(text || '').trim();
    if (!s || /[\r\n]/.test(s)) return null;
    const gm = s.match(/^https?:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/tree\/(.+)$/i);
    if (gm) return ctx && !ours(gm[1], ctx) ? null
      : { kind: 'branch', repo: gm[1], name: gm[2].replace(/[?#].*$/, '').replace(/\/$/, '') };
    const em = s.match(/^([\w.-]+(?:\/[\w.-]+)?)@([^:]+)$/);
    if (em) {
      const name = em[2].replace(/[?#].*$/, '').replace(/\/$/, '');
      return name ? { kind: 'branch', repo: em[1], name } : null;
    }
    const PREFIX_RE = window.AssistantMark?.PREFIX_RE;
    if (PREFIX_RE && PREFIX_RE.test(s) && /^[^/]+\/[A-Za-z0-9_.-]+$/.test(s)) return { kind: 'branch', repo: '', name: s };
    return null;
  }

  // ── short-id ─────────────────────────────────────────────────────────────
  // Eight hex characters, last because it is also an abbreviated commit SHA,
  // which is content: it opens only when the sessions cache holds it, and a
  // miss declines to the Stage without a word.
  function shortId(text) {
    return /^[0-9a-f]{8}$/i.test(text) ? { kind: 'session-short', id: text.toLowerCase(), report: false } : null;
  }

  function resolve(raw, ctx = {}) {
    const text = String(raw == null ? '' : raw).trim();
    // Multi-line is never a link: a block of refs is content for the Stage.
    if (!text || /[\r\n]/.test(text)) return null;
    const loc = ctx.loc || { href: '', pathname: '', search: '' };
    const c = { hub: 'mehrlander/web-tools', appViews: [], gesture: 'paste', ...ctx };
    const isUrl = /^https?:\/\//i.test(text);
    const u = isUrl ? urlOf(text, loc) : null;
    const same = !!u && !!originOf(loc) && u.origin === originOf(loc);
    const read = {
      'document': () => {
        if (u) return documentLink(u, loc, c);
        const a = window.RepoAddress?.parse(text);
        return a && window.RepoAddress.inquiryAt(a) ? docHref(a, loc, c) : null;
      },
      'app-address': () => same ? appAddress(u, loc, c) : null,
      'repo-page': () => same ? repoPage(u, loc, c) : null,
      'toss-link': () => u ? tossLink(u, loc, c, text) : null,
      'repo-address': () => repoAddress(text),
      'github': () => u ? github(u, loc, c) : null,
      'session': () => session(text),
      'branch': () => branch(text, c),
      'short-id': () => shortId(text),
    };
    for (const r of RULES) {
      const got = read[r.id]();
      if (got) return { rule: r.id, ...got };
    }
    return null;
  }

  // ── describe ─────────────────────────────────────────────────────────────
  // WHAT THE ADDRESS ALONE SAYS, for the reception card a drop on the FAB's
  // disc opens in the floor panel (inquiries/drop-reception-ty6mwn.json
  // in web-tools-private, question 2 (A)). It reads the route resolve() gave
  // for the same text, so the card and the drop cannot disagree about where
  // the link goes, and reads the link's own shape only for what the route
  // folds away (a GitHub URL's parts, the page an app address frames). It
  // fetches nothing. Returns { kind, repo, ref, path, pr, opens }:
  //   kind   'app address', 'page', 'repository file', 'repository' (a repo's
  //          landing or one of its folders), 'branch', 'pull request',
  //          'session' or 'other'
  //   opens  what Open here does: the app address it pushes, the view it
  //          opens, or 'the Stage' where no rule places the link
  //   where  that destination in words, the view and its subject ("Program
  //          view, Content"), or '' where none can be named
  //   view   the short name of the destination ('Repos', 'Sessions',
  //          'Branch page'), for a button that opens it, or ''
  const KIND_OF_RULE = { 'app-address': 'app address', 'repo-page': 'page', 'toss-link': 'page', 'document': 'repository file' };
  // An app view's name by its ?view= key: its label in docs/app-routes.csv,
  // listed here only where that is not the key with a capital.
  // link-route.test.mjs holds the two together.
  const VIEW_NAMES = { app: 'App view', docs: 'Context', here: 'This browser', public: 'Public browse', tools: 'Content', 'token-usage': 'Token usage' };
  // The ?view= keys a view had before, or its address still writes, by the key
  // the app opens for each (parseUrl in app/index.html).
  const OLD_VIEWS = { context: 'docs', content: 'tools', usage: 'token-usage', looks: 'rendered', waiting: 'calls' };
  const viewKey = (v) => OLD_VIEWS[v] || v || '';
  const cap = (s) => String(s || '').replace(/^./, c => c.toUpperCase());
  const viewName = (v) => VIEW_NAMES[viewKey(v)] || cap(viewKey(v).replace(/-/g, ' '));
  // { where, view } for an app address: the view it opens and its subject,
  // read from the address's own keys. A framed page is named for its file
  // (pages/branch.html, 'Branch page'); an address no key names is the
  // hub's landing.
  function whereOf(href, loc, hub) {
    const h = urlOf(href, loc);
    if (!h) return { where: '', view: '' };
    const q = h.searchParams, f = new URLSearchParams(h.hash.replace(/^#/, ''));
    const say = (view, ...subject) => {
      const s = subject.filter(Boolean).join(', ');
      return { where: view + (s ? ', ' + s : ''), view: view.replace(/ view$/, '') };
    };
    const app = q.get('app') || (q.get('appPath') ? (q.get('appRepo') || hub) + ':' + q.get('appPath') : '');
    if (app) {
      const page = app.startsWith(hub + ':') ? app.slice(hub.length + 1) : app.includes(':') ? '' : app;
      const name = page ? cap(page.replace(/^.*\//, '').replace(/\.html?$/i, '').replace(/[-_]+/g, ' ')) : '';
      if (!name) return say('Page in the app', app);
      if (page === 'pages/branch.html' && f.get('pr')) return say(name + ' page', (f.get('gh') || '') + ' pull request #' + f.get('pr'));
      if (page === 'pages/branch.html' && f.get('gh')) return say(name + ' page', f.get('gh'));
      return say(page.includes('/') ? name + ' page' : 'App view ' + name);
    }
    const v = viewKey(q.get('view'));
    if (!v) return q.get('repo') ? { where: 'Repository page, ' + q.get('repo'), view: 'Repository page' } : { where: 'Web Tools landing', view: '' };
    const name = (VIEW_NAMES[v] || cap(v)) + ' view';
    if (v === 'program') return say(name, cap(q.get('program')));
    if (v === 'files') return say(name, [q.get('repo'), q.get('path')].filter(Boolean).join(':'));
    if (v === 'map') {
      const at = PLACES.find(p => p.tab === q.get('tab'));
      const val = at?.key ? q.get(at.key) : '';
      return say(name, [at ? at.label : cap(q.get('tab')), val].filter(Boolean).join(': '));
    }
    return say(name, q.get('doc') || q.get('item') || q.get('program') || q.get('tab') || '');
  }
  function describe(raw, route, ctx = {}) {
    const text = String(raw == null ? '' : raw).trim();
    const loc = ctx.loc || { href: '', pathname: '', search: '' };
    const c = { hub: 'mehrlander/web-tools', ...ctx };
    const u = /^https?:\/\//i.test(text) ? urlOf(text, loc) : null;
    const out = { kind: 'other', repo: '', ref: '', path: '', pr: '', opens: 'the Stage', where: '', view: '' };
    const set = (o) => Object.assign(out, Object.fromEntries(Object.entries(o || {}).filter(([k, v]) => k in out && v != null && v !== '')));
    // A GitHub URL's own parts, read whether or not a rule placed it.
    const segs = u && /^(github\.com|raw\.githubusercontent\.com)$/.test(u.host) ? u.pathname.split('/').filter(Boolean) : [];
    if (segs.length >= 2) {
      const file = githubFile(u, c);
      set({ repo: segs[0] + '/' + segs[1] });
      if (file) set({ kind: 'repository file', ...file });
      else if (segs[2] === 'pull' && /^\d+$/.test(segs[3] || '')) set({ kind: 'pull request', pr: segs[3] });
      else if (segs[2] === 'compare' || segs[2] === 'commits') set({ kind: 'branch' });
      else if (!segs[2] || segs[2] === 'tree') {
        const at = segs[2] ? splitRef(segs.slice(3), (c.branches || {})[out.repo]) : { ref: '', path: '' };
        set({ kind: 'repository', ref: at.ref, path: at.path });
      }
    }
    const r = route;
    if (!r) return out;
    if (r.kind === 'session' || r.kind === 'session-short') {
      set({ kind: 'session', opens: 'its deck in Sessions (' + (r.agent || r.id) + ')', where: 'Sessions view, ' + (r.agent || r.id), view: 'Sessions' });
      return out;
    }
    if (r.kind === 'branch') {
      const at = (r.repo ? r.repo + '@' : '') + r.name;
      set({ kind: 'branch', repo: r.repo, ref: r.name, opens: 'the branch deck (' + at + ')', where: 'Branches view, ' + at, view: 'Branches' });
      return out;
    }
    if (r.kind === 'address') {
      if (out.kind === 'other') out.kind = 'repository file';
      const named = window.RepoAddress?.fmt(r.addr) || r.addr.path;
      set({ ...r.addr, opens: named + ' in Repos, or its app view', where: 'Repos, ' + named, view: 'Repos' });
      return out;
    }
    if (r.kind !== 'app') return out;
    out.opens = r.href + (r.here ? '' : ' (in the build it names)');
    Object.assign(out, whereOf(r.href, loc, c.hub));
    if (r.rule === 'github') return out;
    if (KIND_OF_RULE[r.rule]) out.kind = KIND_OF_RULE[r.rule];
    if (r.rule === 'document') {
      if (u) set(docOf(u, loc, c));
      if (/[?&]view=inquiries&/.test(r.href)) out.kind = 'app address';   // the record, not its file
      return out;
    }
    // The page an app address frames, or the page itself beside the app.
    const h = urlOf(r.href, loc);
    const q = h ? h.searchParams : new URLSearchParams();
    if (q.get('view') === 'sessions' && q.get('item')) out.kind = 'session';
    const framed = q.get('app') ? (window.RepoAddress?.parse(q.get('app')) || null)
      : q.get('appPath') ? { repo: q.get('appRepo') || c.hub, ref: q.get('appRef') || '', path: q.get('appPath') }
      : q.get('repo') ? { repo: q.get('repo'), ref: q.get('ref') || '', path: q.get('path') || '' } : null;
    set(framed);
    const pr = new URLSearchParams((h ? h.hash : '').replace(/^#/, '')).get('pr');
    if (pr && /pages\/branch\.html$/.test(out.path)) {
      set({ kind: 'pull request', pr, repo: new URLSearchParams(h.hash.slice(1)).get('gh') || '' });
      out.path = '';
    }
    return out;
  }

  // A plain click on a link the open app answers in place takes the app there,
  // without loading it again. A modified click, and any other link, stays the
  // browser's own. For an @click: LinkRoute.follow($event).
  function follow(e, href = e.currentTarget?.href) {
    const a = window.__app;
    if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || !a?.openLinkRoute) return;
    const r = a.linkRoute(href, 'drop');
    if (r?.kind !== 'app' || !r.here) return;
    e.preventDefault();
    return a.openLinkRoute(r);
  }

  window.LinkRoute = { RULES, PLACES, PAGE_FORWARDS, resolve, follow, describe, firstUri, branch, place, mapSearch, viewKey, viewName };
})();
