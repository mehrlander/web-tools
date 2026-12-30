// The `owner/repo[@ref]:path` address, in one place.
//
// The grammar is the estate's one addressing convention: stage items, manifest
// entries, toss and data-view sources, and the inbox/outbox destinations below
// all speak it. It had grown three copies that agreed on shape and disagreed on
// one thing, what a missing `@ref` means. Those three (StageLink.parseItem,
// DataPayload.parseSpec, ShorterPayload.parseSpec) now delegate here, keeping
// their exported names, so the grammar has one implementation.
//
// Every other reader in lib/, pages/, app/ and node/build/ followed on
// 2026-10-20: about thirty copies, which had drifted on which characters a
// repo, a ref or a path may hold. node/test/address-one-owner.test.mjs fails
// on a new one, and names the copies that stay and why. The main one is the
// inline parser in pages/toss-render.html: that page's critical render path
// loads no lib on purpose, and its head comment says so. That copy is
// generated from this file (node/build/toss-inline.mjs), not kept by hand.
//
// node/test/repo-address.test.mjs holds the delegates to this module's answers,
// and holds the load order the delegation depends on. Both boot paths carry
// this module ahead of any component: gh-boot.js's BOOT list on a chain page,
// and the pre-build's boot list on a built one.
//
// THE REF RULE, since it is the whole question: parse() reports what the
// address SAID, so a missing ref is '' (unspecified), never a guess. '' is
// correct for fetching, because the contents API falls through to the repo's
// default branch, which is right even when that branch is not named main. A
// concrete ref is only needed when BUILDING A LINK (blob/raw/CDN URLs all
// interpolate it and break on ''), and that is the caller's boundary, so
// ref(addr, fallback) is where a fallback belongs. Parse honestly; resolve
// late.
//
// A PINNED ADDRESS names the branch beside the commit it was read at:
// owner/repo@branch@commit:path, the commit 7 to 40 hex characters. The commit
// is the version, so it is `ref`, and every caller fetching or linking by ref
// reads exactly what a commit-only address would. The branch rides as `branch`,
// for a reader to see where the version came from and for a check of whether
// that branch has moved past it. python/showing.py mints the form;
// pages/toss-render.html reads it with copies of parse and splitPin below,
// which node/build/toss-inline.mjs writes in at commit.
//
// Attaches to window.RepoAddress, loaded via gh.load('kits/repo-address.js').
(() => {
  // ':' cannot appear in a git ref name, which is what makes the split
  // unambiguous. The repo half is non-greedy so `a/b@feat/x:p` splits at the
  // first '@', leaving slashed ref names intact.
  const ADDR_RE = /^([\w.-]+\/[\w.-]+?)(?:@([^:]+))?:(.+)$/;

  // "owner/repo[@ref]:path" -> { repo, ref, path } | null. Null means the
  // string is not an address, so a caller may read it as a bare path in
  // whatever repo it already has.
  function parse(spec) {
    const m = String(spec == null ? '' : spec).trim().match(ADDR_RE);
    return m ? { repo: m[1], ...splitPin(m[2]), path: m[3] } : null;
  }

  // "branch@commit" -> { ref: commit, branch }, anything else -> { ref }. Git
  // allows '@' in a branch name, so a branch that ends in '@' and seven hex
  // characters would read as pinned; none exists in the estate.
  const PIN_RE = /^(.+)@([0-9a-f]{7,40})$/;
  function splitPin(ref) {
    const m = PIN_RE.exec(ref || '');
    return m ? { ref: m[2], branch: m[1] } : { ref: ref || '' };
  }

  // "owner/repo[@ref]" -> { repo, ref } | null: the grammar with no path, which
  // names a repo or a branch rather than a file (a review target, a stage
  // destination's root, a finding about a branch). Kept beside parse() so the
  // two halves cannot come to disagree about what a repo or a ref is.
  const REPO_RE = /^([\w.-]+\/[\w.-]+?)(?:@([^:]+))?$/;
  function parseRepo(spec) {
    const m = String(spec == null ? '' : spec).trim().match(REPO_RE);
    return m ? { repo: m[1], ...splitPin(m[2]) } : null;
  }

  // A PROGRAM'S WATCHED PATHS are addresses with a default repository, so
  // they are read here, beside the grammar, by every JavaScript reader of a
  // declaration (the app's Program, Map and Docs views, the manifest test, the
  // Alignment boundaries map); skills/programs/watches.py is the Python reader.
  // A declaration (`programs[]` in a .web-tools.json) lists them under
  // `watches`, or under `governs`, the deprecated name, when `watches` is
  // absent. An entry is a path, read in the declaration's `repo` when it names
  // an owner/repo and in the declaring repository otherwise, or an
  // owner/repo:path address naming another repository (a ref, if written, is
  // ignored: a watched path is watched on the default branch). An entry ending
  // in / covers everything under it.
  //
  //   watches(decl, repo)          -> [{ repo, path }], `repo` declaring it
  //   watching(pairs, repo, path)  -> the entry in pairs covering repo:path most
  //                                   closely, or null
  function watchEntries(decl) {
    const raw = decl && typeof decl === 'object' ? ('watches' in decl ? decl.watches : decl.governs) : null;
    return Array.isArray(raw) ? raw.filter((e) => typeof e === 'string' && e) : [];
  }
  function watches(decl, repo) {
    const home = decl && typeof decl.repo === 'string' && /^[\w.-]+\/[\w.-]+$/.test(decl.repo) ? decl.repo : repo;
    return watchEntries(decl).map((e) => {
      const a = parse(e);
      return a ? { repo: a.repo, path: a.path } : { repo: home, path: e };
    });
  }
  function watching(pairs, repo, path) {
    let best = null;
    for (const w of pairs || []) {
      if (w.repo !== repo) continue;
      if (!(path === w.path.replace(/\/$/, '') || (w.path.endsWith('/') && path.startsWith(w.path)))) continue;
      if (!best || w.path.length > best.path.length) best = w;
    }
    return best;
  }

  // AN INQUIRY RECORD is one file in web-tools-private: inquiries/<id>.json, or
  // <id>.md where the record is still Markdown, and tracker/inquiries/ in older
  // links. A link that names either opens the record as it is now kept, so a
  // surface asks here for its id, '' where there is none: inquiryId of a path,
  // inquiryAt of an address, which must be the registry's at main.
  const REGISTRY = 'mehrlander/web-tools-private';
  const inquiryId = (path) => (/^(?:tracker\/)?inquiries\/(?!README\.)([^/]+)\.(?:md|json)$/.exec(String(path || '')) || [])[1] || '';
  const inquiryAt = (a) => (a && a.repo === REGISTRY && (!a.ref || a.ref === 'main') ? inquiryId(a.path) : '');

  // What a manifest's path names: the address it is, for a page kept in another
  // repository, or a file of the repository that wrote it.
  const from = (raw, repo, ref = '') => parse(raw) || { repo, ref, path: raw };

  // The link-building boundary: the only place a fallback is legitimate. Pass
  // the repo's real default branch when it is known (the shell scans it), and
  // 'main' only as a last resort.
  function ref(addr, fallback) {
    return (addr && addr.ref) || fallback || '';
  }

  function fmt(addr) {
    if (!addr || !addr.repo || !addr.path) return '';
    const at = addr.ref ? '@' + (addr.branch ? addr.branch + '@' : '') + addr.ref : '';
    return addr.repo + at + ':' + addr.path;
  }

  // ── What a pasted string NAMES ────────────────────────────────────────────
  //
  // parse() answers "is this string an address". This answers the question a
  // paste actually asks, which is one step wider: a reader who copies something
  // and pastes it into a surface that can open files has, in practice, copied
  // one of three things, and only the first is an address.
  //
  //   owner/repo[@ref]:path                the grammar itself
  //   …/toss-render.html#gh=<address>      a toss, whose subject is the point
  //   …/toss-render.html#<route>=<address> a typed toss, ditto
  //
  // A toss link is the shape most likely to be in a clipboard, because it is
  // what gets handed over in chat, and the renderer wrapping the file is never
  // the thing meant by pasting it. Any route key is accepted rather than a list
  // of them: toss-render is itself schema-blind about which page a key names
  // (docs/routes-modes.csv, the `<route>` row), so a list here would be a second
  // registry to keep in step with docs/routes-routes.csv for no gain.
  //
  // The `?query` tail an address may carry is SPLIT OFF rather than left on the
  // path, which is the difference from parse(): a caller opening the result has
  // a filename, and toss-render's own handling of that tail is to hand it to the
  // page as its query, so both halves stay usable. `#frag` is dropped, since it
  // belongs to the rendered page rather than to the file being named.
  //
  // Pure: no location read, so a caller decides for itself what counts as its
  // own origin. Returns { repo, ref, path, query }, plus `branch` when the
  // address is pinned, or null.
  function fromPaste(text) {
    const s = String(text == null ? '' : text).trim();
    // Multi-line is never an address. A block of refs is content, and a caller
    // that stages content needs that decision made here rather than guessed at.
    if (!s || /[\r\n]/.test(s)) return null;
    let addr = parse(s);
    if (!addr && /^https?:\/\//i.test(s)) {
      let u; try { u = new URL(s); } catch (e) { return null; }
      if (!/\/toss-render\.html$/.test(u.pathname)) return null;
      const seg = u.hash.replace(/^#/, '').split('&')[0];
      const at = seg.indexOf('=');
      if (at < 1) return null;
      let named = seg.slice(at + 1);
      try { named = decodeURIComponent(named); } catch (e) { /* a bare percent sign: the address as written */ }
      addr = parse(named);
    }
    if (!addr) return null;
    const q = addr.path.indexOf('?');
    const rest = q < 0 ? '' : addr.path.slice(q + 1);
    return {
      repo: addr.repo,
      ref: addr.ref,
      ...(addr.branch ? { branch: addr.branch } : {}),
      path: (q < 0 ? addr.path : addr.path.slice(0, q)).replace(/#.*$/, ''),
      query: rest.replace(/#.*$/, ''),
    };
  }

  // ── inbox / outbox ────────────────────────────────────────────────────────
  // A repo declares two optional locations in its .web-tools.json:
  //   inbox   where an unaddressed deposit lands (the receiver's choice)
  //   outbox  where it stages material for others to pull
  //
  // FOLDER OR BRANCH was the open design question, and the answer is: one
  // field shape that can express either, defaulting to a folder on the repo's
  // default branch. So the fork stops being a global decision and becomes a
  // per-repo one, with the discoverable option as the default.
  //
  //   "inbox"                     the folder inbox/ on the default branch
  //   "@drop:incoming"            the folder incoming/ on the branch `drop`
  //   "owner/repo@ref:dir"        a full address, for a box that lives elsewhere
  //
  // Folder is the default for two reasons. A folder is visible in ordinary
  // browsing, while a branch is invisible unless something points at it, and a
  // consumer that forgets the ref reads the default branch and silently finds
  // nothing. And writing into a branch presumes the branch exists: the Contents
  // API can PUT to an existing one and creates none. A repo that wants transient bulk kept off
  // its main history can still say so, by naming a ref.
  //
  // Returns { repo, ref, dir } or null when nothing is declared. `dir` is
  // normalized without leading or trailing slashes; '' means the repo root.
  function parseBox(spec, selfRepo) {
    const s = String(spec == null ? '' : spec).trim();
    if (!s) return null;
    const full = parse(s);
    if (full) return { repo: full.repo, ref: full.ref, dir: trimDir(full.path) };
    const m = s.match(/^@([^:]+):(.*)$/);          // "@ref:dir", this repo
    if (m) return { repo: selfRepo || '', ref: m[1], dir: trimDir(m[2]) };
    return { repo: selfRepo || '', ref: '', dir: trimDir(s) };   // a bare folder
  }

  const trimDir = (d) => String(d || '').replace(/^\/+|\/+$/g, '');

  // The declared box, or null. Reads a config object the caller already has;
  // fetching the receiver's manifest is the caller's job, since only it knows
  // whether it holds one already.
  function box(config, which, selfRepo) {
    return parseBox(config && config[which], selfRepo);
  }

  // ── Where an address lives on GitHub ──────────────────────────────────────
  //
  // Every github.com URL a view builds, built one way. Until 2026-10-20 about
  // 130 places concatenated these themselves and encoded a ref three ways:
  // raw, whole-string (`claude%2Ffoo`), and per segment. GitHub answered all
  // three, so the drift showed only as links that read differently, but it was
  // drift, and a ref or path with a '#', a '?' or a space broke the raw form.
  // Here a ref and a path are encoded per segment, so slashes stay readable
  // and everything else is escaped. An empty ref is HEAD, GitHub's own name
  // for the default branch, which saves a caller a lookup it may not have.
  //
  // In this module rather than kits/github-links.js because every page boots
  // this one (gh-boot's BOOT list, the pre-build's boot list); github-links.js
  // keeps the menus of destinations and builds them here.
  // node/test/address-one-owner.test.mjs fails on a new hand-built URL.
  const GITHUB = 'https://github.com/';
  const enc = (s) => String(s == null ? '' : s).split('/').map(encodeURIComponent).join('/');
  const at = (ref) => (ref ? enc(ref) : 'HEAD');
  const tail = (path) => {
    const p = String(path == null ? '' : path).replace(/^\/+/, '');
    return p ? '/' + enc(p) : '';
  };
  const github = {
    BASE: GITHUB,
    enc,
    // The repo itself, or a page of it named by a fixed tail: 'pulls',
    // 'issues', 'actions', 'branches', 'settings'.
    repo: (repo, page) => GITHUB + repo + (page ? '/' + page : ''),
    // A file, optionally at a line ('#L12') or a range ('#L12-L20').
    blob: (repo, ref, path, line) => GITHUB + repo + '/blob/' + at(ref) + tail(path)
      + (line ? '#L' + String(line).replace(/^#?L?/, '').replace(/-L?/, '-L') : ''),
    // A folder, or the repo's tree at a ref when no path is named.
    tree: (repo, ref, path) => GITHUB + repo + '/tree/' + at(ref) + tail(path),
    // The history of a ref, or of one path on it.
    commits: (repo, ref, path) => GITHUB + repo + '/commits/' + at(ref) + tail(path),
    commit: (repo, sha) => GITHUB + repo + '/commit/' + sha,
    compare: (repo, base, head) => GITHUB + repo + '/compare/' + enc(base) + '...' + enc(head),
    pull: (repo, n) => GITHUB + repo + '/pull/' + n,
    issue: (repo, n) => GITHUB + repo + '/issues/' + n,
    // GitHub's new-file form on a ref, with the folder and file name filled.
    newFile: (repo, ref, path) => {
      const p = String(path == null ? '' : path).replace(/^\/+/, '');
      const cut = p.lastIndexOf('/');
      return GITHUB + repo + '/new/' + at(ref) + (cut > 0 ? '/' + enc(p.slice(0, cut)) : '')
        + '?filename=' + encodeURIComponent(p.slice(cut + 1));
    },
    // A parsed address ({ repo, ref, path }) as its file on GitHub.
    of: (addr, line) => (addr && addr.repo ? github.blob(addr.repo, addr.ref, addr.path, line) : ''),
  };

  // A page of this app's own repository, and a place in the app itself, at the
  // version this page runs at: main's published address, or on a preview the
  // toss renderer at its ref, which carries the query and fragment through to
  // the page, and the app under ?use=.
  const HUB = 'mehrlander/web-tools', SITE = 'https://mehrlander.github.io/web-tools/';
  const running = () => { const at = window.GH?.refFor?.(HUB); return at && at !== 'main' ? at : ''; };
  const page = (name, tail = '') => SITE + 'pages/' + (running() ? 'toss-render.html#gh=' + HUB + '@' + running() + ':pages/' : '') + name + tail;
  // The page itself, for a control that opens it on its own: a form page opened
  // without the mark goes to the app (kits/page-forward.js). The renderer frames
  // the page, so a preview's link needs none.
  const ownPage = (name, tail = '') => page(name + (running() ? '' : '?standalone=1'), tail);
  // A page of any repository, drawn by toss-render, which reads it with the saved token:
  // from this site as it is served, for the app to frame or link to.
  const toss = (addr, query = '') => '../pages/toss-render.html#gh=' + fmt(addr) + (query ? '?' + query.replace(/^\?/, '') : '');
  // A page as a manifest declares it, { path, query }: its address, its query without the
  // mark, where toss-render draws it and its source on GitHub. A path with no repository
  // is the declaring one's, `at` as the app has it open, { repo, ref, defaultRef }.
  const declared = (e, { repo, ref, defaultRef }) => {
    const t = from(e.path, repo, ref && ref !== defaultRef ? ref : ''), query = typeof e.query === 'string' ? e.query.replace(/^\?/, '') : '';
    return { ...t, query, url: toss(t, query), code: github.blob(t.repo, t.ref || (t.repo === repo && defaultRef) || 'main', t.path) };
  };
  const app = (query) => SITE + 'app/?' + (running() ? 'use=' + enc(running()) + '&' : '')
    + Object.entries(query).map(([k, v]) => k + '=' + enc(v).replace(/%3A/g, ':').replace(/%40/g, '@')).join('&');

  // A SESSION is named by its claude.ai id (session_…) or by its record's short
  // id, eight hex characters. sessionId finds the first in a link, a trailer or
  // an agent field, '' for none. session is where either opens: on claude.ai, or
  // on the session page, with `tail` ('&turn=3') on its address.
  const sessionId = (text) => (/session_[A-Za-z0-9]+/.exec(String(text || '')) || [''])[0];
  const session = (id, tail = '') => sessionId(id) ? 'https://claude.ai/code/' + sessionId(id)
    : id ? page('session.html', '#id=' + enc(String(id).slice(0, 8)) + tail) : '';
  // The branch page (pages/branch.html) on a branch, a pull request, or both.
  const branch = (repo, name, pr) => page('branch.html', '#gh=' + repo + (name ? '@' + enc(name) : '') + (pr ? '&pr=' + pr : ''));

  // A repo-relative path: no scheme, drive, query or climb.
  const isPath = (path) => typeof path === 'string' && !/[:\\\r\n?#]/.test(path) && path.split('/').every((s) => s && s !== '.' && s !== '..');

  window.RepoAddress = { page, ownPage, app, toss, from, declared, session, sessionId, branch, isPath, parse, parseRepo, splitPin, ref, fmt, fromPaste, parseBox, box, github, watches, watchEntries, watching, inquiryId, inquiryAt, ADDR_RE };
})();
