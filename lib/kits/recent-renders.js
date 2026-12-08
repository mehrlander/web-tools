// kits/recent-renders.js: the FAB floor panel's pages list, as data.
//
// Inquiry fab-sidebar-state-y2oe6d, question 10: the newest viewable changes
// from across sessions' work, newest first, each one tap from a render. This
// kit adds no source of its own. It reads two things the estate already has:
//
//   the activity cache   state/activity.json in the registry, which the app's
//                        crawl writes (lib/kits/activity-crawl.js). Each open
//                        PR row carries its head branch, `updatedAt`, the
//                        sessions its commits name (newest first) and up to six
//                        changed HTML pages (`pages`).
//   a PR's file list     pulls/<n>/files, read by the caller for the newest
//                        few PRs only, since the cache keeps HTML pages and no
//                        documents or data files. Optional: a PR without one
//                        lists its cached pages alone.
//
// Which address a row opens is not decided here. The caller hands the file to
// GuideRender.pageTargets / renderTarget (kits/guide-render.js), the browser
// copy of the rules python/showing.py applies.
//
// Narrowed to one session (the floor panel's &floor.session=), the pages list
// reads a third source: the session's commits on the default branch, from one
// commit search on its Claude-Session trailer, and the merged pull request
// each one came in by (landed, below), so work that has merged still lists.
//
// Pure: no fetch, no DOM, no Alpine. Attaches to window.RecentRenders.
(() => {
  // The extensions a row may name: a page, or a file the data view reads.
  // Matches guide-render.js's DATA_EXT plus .html, which is what renderTarget
  // answers for without `any`.
  const VIEWABLE = /\.(html?|md|markdown|csv|tsv|json|txt|ya?ml)$/i;
  // Files a commit hook or a build writes. A session did not make them to be
  // looked at, and on most branches they outnumber what it did make. These are
  // web-tools' own outputs, the `outputs` column of docs/commit-rules.csv;
  // node/test/recent-renders.test.mjs fails when a rule there writes a file
  // this does not match. Another repo's generated files still list.
  const GENERATED = new RegExp('^(?:' + [
    'dist/', 'console/suite\\.js$', 'plugins/h/skills/',
    'pages/(?:README\\.md|index\\.html|pages\\.csv)$',
    'docs/(?:tests|tests-authored|harness|kits|components|registries|themes|docs)\\.csv$',
    'docs/(?:README|house-policies)\\.md$', 'docs/glossary/stats\\.csv$',
    'skills/default/', 'skills/peeves/peeves\\.(?:md|csv)$',
    'data/comments/', 'data/csv-census\\.csv$',
  ].join('|') + ')');
  const rank = p => /\.html?$/i.test(p) ? 0 : /\.(md|markdown)$/i.test(p) ? 1 : 2;

  const viewable = p => VIEWABLE.test(p || '') && !GENERATED.test(p || '');

  // The open PRs across the cache's repos, newest push first.
  function prs(repos) {
    const out = [];
    for (const [repo, e] of Object.entries(repos || {})) {
      for (const p of (e && e.openPRs) || []) {
        if (!p || !p.head) continue;
        out.push({ repo, number: p.number, title: p.title || '', branch: p.head,
                   updatedAt: p.updatedAt || '', draft: !!p.draft,
                   session: (p.sessions || [])[0] || '', sessions: p.sessions || [], pages: p.pages || [],
                   walk: walkthrough(p.body), summary: summary(p.body) });
      }
    }
    return out.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  }

  // The key a fetched file list is stored under: a PR's files cannot change
  // while its `updatedAt` holds, so the pair names one answer.
  const filesKey = pr => pr.repo + '#' + pr.number + '@' + pr.updatedAt;

  // One row per viewable file, PRs newest first, pages before documents before
  // data within a PR. `files` maps filesKey(pr) to the PR's changed paths
  // (removed files already left out). `perPr` caps a sweeping branch so one PR
  // cannot fill the list; the row it stops at says how many it left.
  function rows(repos, { files = {}, perPr = 3, cap = 40 } = {}) {
    const out = [];
    for (const pr of prs(repos)) {
      const listed = files[filesKey(pr)];
      const paths = [...new Set([...(pr.pages || []), ...(listed || [])])]
        .filter(viewable)
        .sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
      if (!paths.length) continue;
      paths.slice(0, perPr).forEach((path, i) => out.push({
        key: pr.repo + '#' + pr.number + ':' + path,
        repo: pr.repo, number: pr.number, title: pr.title, branch: pr.branch,
        updatedAt: pr.updatedAt, session: pr.session, path,
        more: i === perPr - 1 ? paths.length - perPr : 0,
        fromCache: !listed,
      }));
      if (out.length >= cap) break;
    }
    return out.slice(0, cap);
  }

  // One card per PR, PRs newest push first, for the tab's "up next" layout:
  // its viewable files (pages, then documents, then data, at most `perPr`),
  // its title, and whether the reader has rendered from it since its last
  // push. `seen` holds filesKey(pr) for each PR a render has opened; a push
  // moves `updatedAt`, so a PR with new work counts as unseen again. `next` is
  // the newest unseen card, which the tab features and its Next control opens.
  // `follow`, a session URL, keeps only the PRs whose commits name that
  // session: the branches one session has open, for the tab's follow mode.
  function cards(repos, { files = {}, seen = {}, perPr = 6, cap = 24, follow = '' } = {}) {
    const out = [];
    for (const pr of prs(repos)) {
      if (follow && !pr.sessions.includes(follow)) continue;
      const listed = files[filesKey(pr)];
      const paths = [...new Set([...(pr.pages || []), ...(listed || [])])]
        .filter(viewable)
        .sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
      if (!paths.length) continue;
      const key = filesKey(pr);
      out.push({ key, repo: pr.repo, number: pr.number, title: pr.title, branch: pr.branch,
                 updatedAt: pr.updatedAt, draft: pr.draft, session: pr.session, summary: pr.summary,
                 files: paths.slice(0, perPr), more: Math.max(0, paths.length - perPr),
                 seen: !!seen[key] });
      if (out.length >= cap) break;
    }
    const next = out.find(c => !c.seen) || null;
    return { cards: out, next };
  }

  // The renderables one PR's changed files reach: views of this app (the
  // route table's reading, kits/route-activity.js routesTouched, routes the
  // PR is ON and not merely near), pages/*.html of this app, and another
  // repo's HTML pages. Documents and data files are not renderables (the
  // owner, 2026-12-08). `routes` is routeActivity.manifest's output and `RA`
  // the routeActivity kit; without either, this app's views are not read.
  // Generated files (GENERATED) are left out of the route join: the commit
  // hook restamps registries such as docs/kits.csv on most commits, and the
  // route table names them as the Map and Docs views' files, so counting them
  // would put those views on nearly every PR.
  // Each target: { id, kind: 'view' | 'page' | 'app', label?, repo?, path?,
  // url?, title }. The FAB floor panel's merged list and the Walkthrough check
  // (node/walkthrough-check.mjs) both read renderables through this.
  function targets(repo, paths, routes, RA, { hub = 'mehrlander/web-tools' } = {}) {
    const out = [], seen = new Set();
    const add = (t) => { if (!seen.has(t.id)) { seen.add(t.id); out.push(t); } };
    const list = Array.isArray(paths) ? paths : [];
    if (repo === hub) {
      if (RA && routes)
        for (const r of RA.routesTouched(routes, list.filter(p => !GENERATED.test(p))).on)
          add({ id: 'view:' + r.key, kind: 'view', label: r.tab ? r.label + ' · ' + r.tab : r.label,
                url: RA.viewUrl(r, ''), title: 'The ' + r.label + ' view of the app' });
      for (const p of list.filter(p => /^pages\/[^/]+\.html$/.test(p) && viewable(p)))
        add({ id: 'page:' + p, kind: 'page', repo, path: p, title: p });
    } else {
      for (const p of list.filter(p => /\.html?$/i.test(p) && viewable(p)))
        add({ id: 'app:' + repo + ':' + p, kind: 'app', repo, path: p, title: repo + ': ' + p });
    }
    return out;
  }

  // A PR guide's Walkthrough address: the link on the guide's
  // `👁️‍🗨️ [Walkthrough](<page>#look=<id>)` line (docs/CONVERSATION.md, "The
  // PR guide"), read between the `[//]: # (guide)` markers when the body has
  // them. '' when the guide names none.
  function walkthrough(body) {
    const text = String(body || '');
    const a = text.indexOf('[//]: # (guide)'), b = text.indexOf('[//]: # (/guide)');
    const guide = a >= 0 && b > a ? text.slice(a, b) : text;
    const m = /\[Walkthrough\]\((\S+?[#&?]look=[^)\s]+)\)/.exec(guide);
    return m ? m[1] : '';
  }

  // A PR guide's one line under "## What this PR does": the first line of
  // prose after that heading, between the `[//]: # (guide)` markers when the
  // body has them, with its Walkthrough line and Markdown emphasis left out.
  // '' when the guide has no such section.
  function summary(body) {
    const text = String(body || '');
    const a = text.indexOf('[//]: # (guide)'), b = text.indexOf('[//]: # (/guide)');
    const guide = a >= 0 && b > a ? text.slice(a, b) : text;
    const lines = guide.split(/\r?\n/);
    const h = lines.findIndex(l => /^#{1,6}\s*What this PR does\s*$/i.test(l.trim()));
    if (h < 0) return '';
    for (const l of lines.slice(h + 1)) {
      const t = l.trim();
      if (!t || /\[Walkthrough\]\(/.test(t)) continue;
      if (/^#{1,6}\s/.test(t) || /^---+$/.test(t)) return '';
      return t.replace(/\*\*([^*]+)\*\*/g, '$1').replace(/`([^`]+)`/g, '$1').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
    }
    return '';
  }

  // THE PAGES LIST, one row per page: something that renders at an address.
  // The FAB floor panel's New page (lib/alpineComponents/fab.js, PAGES_BODY)
  // draws these rows. Two sources, both read mechanically:
  //
  //   open      the open PRs in the activity cache (prs above), each with its
  //             viewable files, as cards() reads them: `files` maps
  //             filesKey(pr) to a fetched file list, and `seen` holds the
  //             filesKey of each PR a render has opened since its last push.
  //   merged    [{ repo, number, at, targets, walk, line, hkey }], one per
  //             merged PR: `targets` the pages it changed, each
  //             { kind: 'view' | 'page' | 'app', id, label?, repo, path, url,
  //             tone, title }, `at` its merge time, `walk` its guide's
  //             Walkthrough, `line` and `hkey` a headline that cites it,
  //             where one does (optional: a headline is never a source).
  //
  // A page is named by `id`: an app view by 'view:<key>', any other page by
  // '<repo>:<path>'. A page changed by several PRs is one row, under its
  // newest change. A PR with no page but a Walkthrough in its guide is one
  // row that opens the walkthrough; a PR with neither is left out, and
  // `left` counts those, open and merged.
  //
  // A row: { id, key, kind, label?, repo, path?, url?, branch, state:
  // 'open' | 'main', number, at, seen?, card?, headline?, hkey?, tone?,
  // title?, summary, walk }. `summary` is the changing PR's guide line
  // (summary above) and `walk` its Walkthrough, '' where it has none. Kinds:
  // 'view', 'page' (an HTML page of `hub`), 'app' (another repo's HTML page),
  // 'doc' (a document or data file), 'walk'. With `renderable`, an open PR's
  // documents and data files make no rows, so the list is pages and views
  // alone; a merged PR's are left out by its caller's targets.
  //
  // `session`, a claude.ai session's cloud id or URL, keeps only the open PRs
  // whose commits name that session (the cache's `sessions`). Its merged
  // changes are the caller's to pass as `merged`: landed() below shapes them
  // from the session's commits, since a merged PR carries no session of its own.
  function pages(repos, { files = {}, seen = {}, merged = [], perPr = 6, hub = 'mehrlander/web-tools', renderable = false, session = '' } = {}) {
    const at = new Map();
    let left = 0;
    const put = (row) => { const was = at.get(row.id); if (!was || (row.at || '') > (was.at || '')) at.set(row.id, row); };
    const kindOf = (repo, path) => !/\.html?$/i.test(path) ? 'doc' : repo === hub ? 'page' : 'app';
    const id = session ? sessionId(session) : '';
    const mine = id ? 'https://claude.ai/code/session_' + id : '';
    for (const pr of prs(repos)) {
      if (session && !(mine && pr.sessions.includes(mine))) continue;
      const key = filesKey(pr), listed = files[key];
      const paths = [...new Set([...(pr.pages || []), ...(listed || [])])]
        .filter(p => viewable(p) && (!renderable || /\.html?$/i.test(p)))
        .sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
        .slice(0, perPr);
      const card = { key, repo: pr.repo, number: pr.number, title: pr.title, branch: pr.branch,
                     updatedAt: pr.updatedAt, seen: !!seen[key] };
      const base = { repo: pr.repo, branch: pr.branch, state: 'open', number: pr.number,
                     at: pr.updatedAt, seen: card.seen, card, summary: pr.summary || '', walk: pr.walk || '' };
      for (const path of paths) put({ ...base, id: pr.repo + ':' + path, key: key + ':' + path, kind: kindOf(pr.repo, path), path });
      if (paths.length) continue;
      if (pr.walk) put({ ...base, id: 'walk:' + pr.repo + '#' + pr.number, key: key + ':walk', kind: 'walk',
                         url: pr.walk, title: pr.title });
      else left++;
    }
    for (const m of merged || []) {
      const base = { repo: m.repo, branch: 'main', state: 'main', number: m.number, at: m.at || '',
                     headline: m.line || '', hkey: m.hkey || '', summary: m.summary || '', walk: m.walk || '' };
      const targets = (m.targets || []).filter(t => t && (t.kind === 'view' || t.path));
      for (const t of targets) {
        const id = t.kind === 'view' ? t.id : t.repo + ':' + t.path;
        put({ ...base, repo: t.repo || m.repo, id, key: 'main:' + id, kind: t.kind, label: t.label,
              path: t.path, url: t.url, tone: t.tone || '', title: t.title });
      }
      if (targets.length) continue;
      if (m.walk) put({ ...base, id: 'walk:' + m.repo + '#' + m.number, key: 'main:walk:' + m.repo + '#' + m.number,
                        kind: 'walk', url: m.walk });
      else left++;
    }
    const rows = [...at.values()].sort((a, b) => (b.at || '').localeCompare(a.at || ''));
    return { rows, left };
  }

  // A session's cloud id from what an address or a trailer may hold: the
  // bare id, `session_<id>`, `cse_<id>` or a claude.ai session URL. The
  // first eight characters are not enough here: one account's ids share a
  // long prefix (session_01Ug8CX...), so a filter takes the whole id.
  function sessionId(s) {
    const m = /(?:session_|cse_)?([A-Za-z0-9]{12,})\/?$/.exec(String(s || '').trim());
    return m ? m[1] : '';
  }

  // The commit search that finds a session's commits across the estate's
  // owners: the trailer's id as a phrase, one `user:` per owner. GitHub's
  // commit search indexes default branches alone, so it answers with exactly
  // the session's commits that landed.
  function sessionQuery(session, owners = []) {
    const id = sessionId(session);
    return id ? ['"session_' + id + '"', ...[...new Set(owners)].map(o => 'user:' + o)].join(' ') : '';
  }

  // ONE SESSION'S LANDED WORK, as pages() takes it in `merged`. `commits` is
  // the search above, as [{ repo, sha, at, subject }]; `pulls` maps a sha to
  // the merged PRs GitHub associates with that commit (commits/<sha>/pulls),
  // as [{ number, title, at, walk, summary }], [] where none did, and no
  // entry where it was not read. One change per merged PR, under its merge
  // time; a commit no PR brought in (a push straight to the default branch) is
  // its own change in `loose`, which the caller reads at the commit. Both
  // newest first.
  function landed(commits, pulls = {}) {
    const byPr = new Map(), loose = [];
    for (const c of commits || []) {
      const got = pulls[c.sha];
      if (!c.repo || !got) continue;
      if (!got.length) { loose.push({ repo: c.repo, sha: c.sha, at: c.at || '', subject: c.subject || '' }); continue; }
      for (const p of got) {
        const pr = c.repo + '#' + p.number;
        if (!byPr.has(pr)) byPr.set(pr, { pr, repo: c.repo, number: p.number, at: p.at || c.at || '',
                                          title: p.title || '', walk: p.walk || '', summary: p.summary || '' });
      }
    }
    const newest = (a, b) => String(b.at).localeCompare(String(a.at));
    return { prs: [...byPr.values()].sort(newest), loose: loose.sort(newest) };
  }

  // A session URL's short id, the first eight characters after "session_",
  // which is the form pages/session.html#id= takes.
  const sessionShort = url => (/session_([A-Za-z0-9]{8})/.exec(url || '') || [])[1] || '';

  // A file's chip label: DocKinds.label (kits/doc-kinds.js), so a document
  // reads the same here as wherever else a file is named in text alone
  // ("user-calls skill", "node README").
  const label = path => window.DocKinds.label(path);

  // WHAT A WALKTHROUGH SHOWS, counted by the kind of place each step lands
  // on, so a row can say "5 steps" and which kinds without opening it. A step
  // is { at, say?, page? } as python/look-link.py save stores it in
  // web-tools-private looks/<yyyy>/<mm>/<id>.json and as a #steps= link carries
  // it; its place is the page part of `at` (before the first '!', when that
  // part reads as a page, as kits/look.js address() reads it), else its
  // `page`, else the page the walkthrough starts on. A step with neither an
  // anchor nor a page of its own is a note card; `<page>!` with no anchor
  // visits that page. A place's kind, the first that fits:
  //   note  no target and no page: a card of text
  //   view  an app view (app/?view=…), other than the Files view
  //   doc   a Markdown file, shown by the Files view or pages/data-view.html
  //   data  a CSV, TSV, JSON or YAML file, shown the same ways
  //   code  any other file the Files view or data-view shows
  //   page  anything else: a rendered page (pages/*.html, another repo's app)
  // WALK_KINDS lists them in the order a row draws them, with a Phosphor
  // icon and the words a title-tip uses.
  const WALK_KINDS = [
    { id: 'page', icon: 'ph-browser', one: 'page', many: 'pages' },
    { id: 'view', icon: 'ph-app-window', one: 'app view', many: 'app views' },
    { id: 'doc', icon: 'ph-file-text', one: 'document', many: 'documents' },
    { id: 'data', icon: 'ph-table', one: 'data file', many: 'data files' },
    { id: 'code', icon: 'ph-file-code', one: 'source file', many: 'source files' },
    { id: 'note', icon: 'ph-chat-text', one: 'note card', many: 'note cards' },
  ];
  const SITE = /^https?:\/\/mehrlander\.github\.io\/web-tools\//;
  function walkFileKind(path) {
    const p = String(path || '').split(/[?#]/)[0];
    if (/\.(md|markdown)$/i.test(p)) return 'doc';
    if (/\.(csv|tsv|json|jsonl|ya?ml)$/i.test(p)) return 'data';
    if (/\.html?$/i.test(p)) return 'page';
    return 'code';
  }
  function walkPlaceKind(place) {
    const a = String(place || '').trim().replace(SITE, '').replace(/^\/+/, '');
    const [head, query = ''] = a.split('#')[0].split('?');
    const q = new URLSearchParams(query);
    if (/^app\/?(index\.html)?$/.test(head)) {
      if (q.get('file')) return walkFileKind(q.get('file'));
      return 'view';
    }
    if (/(^|\/)data-view\.html$/.test(head) && q.get('src')) return walkFileKind(q.get('src').replace(/^[^:]*:/, ''));
    return 'page';
  }
  function walkStepPlace(step) {
    const at = String((step && step.at) || '').trim();
    const k = at.indexOf('!');
    if (k > 0) {
      const page = at.slice(0, k).trim();
      if (!/^(text|css):/.test(page) && /[/?]|\.html?(#|$)/.test(page)) return { page, at: at.slice(k + 1).trim() };
    }
    return { page: String((step && step.page) || ''), at };
  }
  // walkShape(steps, start) -> { steps, kinds: [{ id, icon, n, one, many }] },
  // kinds in WALK_KINDS order, those with no step left out. `start` is the
  // page the walkthrough opens on (a stored record's `page`, or the link's).
  function walkShape(steps, start = '') {
    const list = Array.isArray(steps) ? steps.filter(s => s && typeof s === 'object' && (s.at || s.say)) : [];
    const n = {};
    for (const s of list) {
      const { page, at } = walkStepPlace(s);
      const id = !at && !page ? 'note' : walkPlaceKind(page || start);
      n[id] = (n[id] || 0) + 1;
    }
    return { steps: list.length, kinds: WALK_KINDS.filter(k => n[k.id]).map(k => ({ ...k, n: n[k.id] })) };
  }
  // A walkthrough link's parts: { page, id } for a stored one (#look=<id>),
  // { page, steps } for one that carries its steps (#steps=<base64url JSON>),
  // null for anything else (a page's declared walkthrough=<name>, which only
  // the page can count).
  function walkRef(url) {
    const u = String(url || '');
    const h = u.indexOf('#');
    if (h < 0) return null;
    const page = u.slice(0, h).replace(SITE, '').replace(/^\/+/, '');
    const keys = new URLSearchParams(u.slice(h + 1));
    const id = keys.get('look');
    if (id && /^\d{6}-[a-z0-9]{6}$/.test(id)) return { page, id };
    const raw = keys.get('steps');
    if (!raw) return null;
    try {
      const v = raw.trim();
      if (v.startsWith('[')) return { page, steps: JSON.parse(v) };
      const b = v.replace(/\s+/g, '').replace(/ /g, '+').replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '');
      const bin = atob(b + '='.repeat((4 - b.length % 4) % 4));
      return { page, steps: JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0)))) };
    } catch (e) { return null; }
  }
  // Where a stored walkthrough lives in the registry, as kits/look.js reads it.
  const walkPath = id => { const m = /^(\d{2})(\d{2})\d{2}-[a-z0-9]{6}$/.exec(id || ''); return m ? `looks/20${m[1]}/${m[2]}/${id}.json` : ''; };
  // The words of a shape, for a title-tip: "5 steps: 3 pages, 2 documents".
  const walkWords = shape => !shape ? '' : shape.steps + (shape.steps === 1 ? ' step' : ' steps')
    + (shape.kinds.length ? ': ' + shape.kinds.map(k => k.n + ' ' + (k.n === 1 ? k.one : k.many)).join(', ') : '');

  window.RecentRenders = { VIEWABLE, GENERATED, viewable, prs, filesKey, rows, cards, targets, walkthrough, summary, pages, sessionId, sessionQuery, landed, sessionShort, label,
    WALK_KINDS, walkShape, walkRef, walkPath, walkWords };
})();
