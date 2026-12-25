// kits/recent-renders.js: the FAB floor panel's New list, as data.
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
// Narrowed to one session (the floor panel's &floor.session=), the New list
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
    'docs/(?:tests|tests-authored|harness|kits|components|floor-anatomy|view-models|registries|themes|docs|doc-versions|dropped-reads)\\.csv$',
    'docs/(?:README|house-policies)\\.md$', 'docs/glossary/stats\\.csv$',
    'skills/default/', 'skills/hooks/doc-versions\\.csv$', 'skills/peeves/peeves\\.(?:md|csv)$',
    'data/comments/', 'data/code-map/', 'data/skill-flows/', 'data/csv-census\\.csv$',
  ].join('|') + ')');
  const rank = p => /\.html?$/i.test(p) ? 0 : /\.(md|markdown)$/i.test(p) ? 1 : 2;

  const viewable = p => VIEWABLE.test(p || '') && !GENERATED.test(p || '');

  // The open PRs across the cache's repos, newest push first. `paths` is every
  // path the PR changes, as the crawl read them at its head, null where it holds
  // none or a cut list. It names a removed file too, so `pages`, which does not,
  // is what a row links.
  function prs(repos) {
    const out = [];
    for (const [repo, e] of Object.entries(repos || {})) {
      for (const p of (e && e.openPRs) || []) {
        if (!p || !p.head) continue;
        out.push({ repo, number: p.number, title: p.title || '', branch: p.head,
                   updatedAt: p.updatedAt || '', draft: !!p.draft,
                   session: (p.sessions || [])[0] || '', sessions: p.sessions || [], pages: p.pages || [],
                   headSha: p.headSha || '', paths: Array.isArray(p.paths) && !p.pathsCapped ? p.paths : null,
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
      const listed = files[filesKey(pr)] || pr.paths;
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

  // THE NEW LIST, one row per change: a pull request, open or merged, with
  // the pages it changed as its items. The FAB floor panel's New page
  // (lib/kits/fab-new.js, PAGES_BODY) draws a row as the change's
  // guide line with a pill per item. Two sources, both read mechanically:
  //
  //   open      the open PRs in the activity cache (prs above), each with its
  //             viewable files, as cards() reads them: `files` maps
  //             filesKey(pr) to a fetched file list, and `seen` holds the
  //             filesKey of each PR a render has opened since its last push.
  //   merged    [{ repo, number, at, title?, targets, walk, summary, line,
  //             hkey }], one per merged PR: `targets` the pages it changed,
  //             each { kind: 'view' | 'page' | 'app', id, label?, repo, path,
  //             url, tone, title }, `at` its merge time, `walk` its guide's
  //             Walkthrough, `line` and `hkey` a headline that cites it, where
  //             one does (optional: a headline is never a source).
  //
  // A page changed by several PRs is an item of each (the owner, 2026-12-16:
  // one PR touching eight views had made eight rows repeating its line).
  // Every PR read is a row, whether or not it changed a page or its guide
  // carries a Walkthrough; a PR with no page is a row with no items. A row
  // opens its Walkthrough where it has one, else its diff (`diff`).
  //
  // A row: { id: '<repo>#<n>', key, kind: 'change', repo, branch, state:
  // 'open' | 'main', number, at, seen?, card?, headline?, hkey?, title,
  // summary, walk, diff, appCode?, items, was }. `key` is filesKey(pr) for an
  // open PR, so a push makes a new row, and 'main:<repo>#<n>' for a merged
  // one. `summary` is the guide line (summary above) and `walk` its
  // Walkthrough, '' where it has none. `diff` is the PR on the branch page
  // (diffHref below). `was` lists the keys of the rows this row replaces, as
  // the list drew them before 2026-12-16 (one per item, or the walkthrough
  // row's), so a review mark made on those rows still reads.
  //
  // An item: { id, key, kind, label?, repo, path?, url?, branch, state,
  // number, at, seen?, card?, tone?, title?, appCode? }, named by `id`: an app
  // view by 'view:<key>', any other page by '<repo>:<path>'. Kinds: 'view',
  // 'page' (an HTML page of `hub`), 'app' (another repo's HTML page), 'doc'
  // (a document or data file). With `renderable`, an open PR's documents and
  // data files make no items, so the items are pages and views alone; a
  // merged PR's are left out by its caller's targets.
  //
  // `session`, a claude.ai session's cloud id or URL, keeps only the open PRs
  // whose commits name that session (the cache's `sessions`). Its merged
  // changes are the caller's to pass as `merged`: landed() below shapes them
  // from the session's commits, since a merged PR carries no session of its own.
  function changes(repos, { files = {}, seen = {}, merged = [], perPr = 6, hub = 'mehrlander/web-tools', renderable = false, session = '' } = {}) {
    const at = new Map();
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
      // appCode: whether the PR changes the app's own code (APP_CODE), null
      // while no file list of it is at hand. walkHref reads it.
      const base = { repo: pr.repo, branch: pr.branch, state: 'open', number: pr.number,
                     at: pr.updatedAt, seen: card.seen, card,
                     appCode: listed || pr.paths ? (listed || pr.paths).some(p => APP_CODE.test(p)) : null };
      const items = paths.map(path => ({ ...base, id: pr.repo + ':' + path, key: key + ':' + path, kind: kindOf(pr.repo, path), path }));
      put({ ...base, id: pr.repo + '#' + pr.number, key, kind: 'change', title: pr.title,
            summary: pr.summary || '', walk: pr.walk || '', diff: diffHref(pr.repo, pr.number), items,
            was: items.length ? items.map(i => i.key) : [key + ':walk'] });
    }
    for (const m of merged || []) {
      const base = { repo: m.repo, branch: 'main', state: 'main', number: m.number, at: m.at || '' };
      const items = (m.targets || []).filter(t => t && (t.kind === 'view' || t.path)).map(t => {
        const id = t.kind === 'view' ? t.id : t.repo + ':' + t.path;
        return { ...base, repo: t.repo || m.repo, id, key: 'main:' + id, kind: t.kind, label: t.label,
                 path: t.path, url: t.url, tone: t.tone || '', title: t.title };
      });
      // A commit no pull request brought in carries its own name, repo@sha,
      // and its sha, which the row opens at.
      const pr = m.number ? m.repo + '#' + m.number : m.pr;
      put({ ...base, id: pr, key: 'main:' + pr, kind: 'change', title: m.title || '',
            headline: m.line || '', hkey: m.hkey || '', summary: m.summary || '', walk: m.walk || '',
            sha: m.number ? '' : m.sha || '', diff: m.number ? diffHref(m.repo, m.number) : '', items,
            was: items.length ? items.map(i => i.key) : ['main:walk:' + pr] });
    }
    const rows = [...at.values()].sort((a, b) => (b.at || '').localeCompare(a.at || ''));
    return { rows };
  }

  // A pull request's diff on the branch page, which reads its head and base:
  // where a change row with no Walkthrough opens.
  const diffHref = (repo, number, site = SITE_ROOT) => site + 'pages/branch.html#gh=' + repo + '&pr=' + number;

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

  // ONE SESSION'S LANDED WORK, as changes() takes it in `merged`. `commits` is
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
  const SITE_ROOT = 'https://mehrlander.github.io/web-tools/';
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
  // A place's name in a few words, for a stop's button and a kind chip's
  // tip: an app view by its key ("Map view"), a file by its name, a page by
  // its file name less .html, a framed address (?app=) by the page it frames.
  function walkPlaceLabel(place) {
    const a = String(place || '').trim().replace(SITE, '').replace(/^\/+/, '');
    if (!a) return '';
    const [head, query = ''] = a.split('#')[0].split('?');
    const q = new URLSearchParams(query);
    const base = p => String(p || '').split(/[?#]/)[0].split(/[/:]/).pop();
    if (/^app\/?(index\.html)?$/.test(head)) {
      if (q.get('file')) return base(q.get('file'));
      if (q.get('app')) return base(q.get('app')).replace(/\.html?$/i, '');
      const v = q.get('view') || '';
      return v ? v[0].toUpperCase() + v.slice(1) + ' view' : 'Web Tools';
    }
    if (/(^|\/)data-view\.html$/.test(head) && q.get('src')) return base(q.get('src'));
    return base(head).replace(/\.html?$/i, '') || head;
  }
  // walkShape(steps, start) -> { steps, kinds: [{ id, icon, n, one, many,
  // places }], stops: [{ n, kind, page, label, say }] }: kinds in WALK_KINDS
  // order, those with no step left out, each with the names of its places;
  // stops one per step, in order, `page` the place the stop stands on ('' for
  // a note card). `start` is the page the walkthrough opens on (a stored
  // record's `page`, or the link's).
  function walkShape(steps, start = '') {
    const list = Array.isArray(steps) ? steps.filter(s => s && typeof s === 'object' && (s.at || s.say)) : [];
    const n = {}, places = {};
    const stops = list.map((s, i) => {
      const { page, at } = walkStepPlace(s);
      const id = !at && !page ? 'note' : walkPlaceKind(page || start);
      const where = id === 'note' ? '' : (page || start);
      const label = id === 'note' ? 'Note' : walkPlaceLabel(where);
      n[id] = (n[id] || 0) + 1;
      if (id !== 'note') (places[id] = places[id] || new Set()).add(label);
      return { n: i + 1, kind: id, page: where, label, say: String(s.say || '').slice(0, 160) };
    });
    return { steps: list.length, stops,
             kinds: WALK_KINDS.filter(k => n[k.id]).map(k => ({ ...k, n: n[k.id], places: [...(places[k.id] || [])] })) };
  }
  // A kind chip's tip: its count, kind and places, "2 pages: branch, index".
  const walkKindWords = k => !k ? '' : k.n + ' ' + (k.n === 1 ? k.one : k.many)
    + (k.places && k.places.length ? ': ' + k.places.join(', ') : '');

  // WHERE A WALKTHROUGH OPENS FROM THE NEW LIST, at its start (i null) or at
  // stop i (counted from 0), as one address the app's link resolver places.
  // The stop's own page, with the walkthrough's keys (look=, or steps= and
  // intro=) and `stop=` in its fragment, as kits/look.js walkthroughUrl
  // writes one. Three rules re-address a walkthrough of an OPEN pull request
  // of `hub` (`state` 'open'), so it shows the branch without reloading the
  // app at another build:
  //   a hub page (pages/*.html) opens framed at the branch, `?app=<hub>@
  //     <branch>:<page>`, which also runs the library at that branch
  //     (toss-render's libRef), so its ?use= is dropped;
  //   an app address keeps the link's ?use= only when the PR changes the
  //     app's own code (`appCode` true: APP_CODE), or its file list is not
  //     read yet (`appCode` null); otherwise the ?use= is dropped;
  //   any other address is left as it is.
  // `use` is the build the reader's app runs, put where a ?use= was dropped
  // or none was given, so the address names the app's own build and opens
  // in place. `site` is the site root the address is written against.
  const APP_CODE = /^(app|lib|dist)\//;
  function walkHref(url, i = null, { stops = [], state = '', hub = 'mehrlander/web-tools', repo = '', branch = '', appCode = null, use = '', site = SITE_ROOT } = {}) {
    const s = String(url || ''), h = s.indexOf('#');
    if (!walkRef(s) || h < 0) return s;
    const frag = new URLSearchParams(s.slice(h + 1));
    const ownKeys = ['look', 'steps', 'intro'].filter(k => frag.has(k)).map(k => k + '=' + encodeURIComponent(frag.get(k)));
    const startPage = s.slice(0, h).replace(SITE, '').replace(/^\/+/, '');
    const stop = i == null ? null : stops[i];
    const away = stop && stop.page && stop.page !== startPage;
    // The page part and the fragment keys that ride with it.
    let page = away ? stop.page : startPage;
    let keys = away ? ownKeys : s.slice(h + 1).split('&').filter(x => x && !/^stop=/.test(x));
    if (i != null) keys = [...keys, 'stop=' + (i + 1)];
    const pc = page.indexOf('#');
    if (pc >= 0) { keys = [...page.slice(pc + 1).split('&').filter(Boolean), ...keys]; page = page.slice(0, pc); }
    const [path, query = ''] = page.split('?');
    const q = new URLSearchParams(query);
    const linkUse = q.get('use') || new URLSearchParams(startPage.split('#')[0].split('?')[1] || '').get('use') || '';
    q.delete('use');
    const open = state === 'open' && repo === hub && branch;
    let pin = linkUse;
    if (open && /^pages\/[^?#]+\.html?$/i.test(path)) {
      keys = [...[...q].map(([k, v]) => k + '=' + encodeURIComponent(v)), ...keys];
      const app = new URLSearchParams({ app: hub + '@' + branch + ':' + path });
      if (use) app.set('use', use);
      return site + 'app/?' + app.toString().replace(/%2F/gi, '/').replace(/%3A/gi, ':').replace(/%40/gi, '@') + (keys.length ? '#' + keys.join('&') : '');
    }
    // On main, a walkthrough's own ?use= named a branch that has since merged.
    if (/^app\/?(index\.html)?$/.test(path) && !(open && appCode !== false)) pin = use;
    if (pin) q.set('use', pin);
    const qs = q.toString().replace(/%2F/gi, '/');
    return site + path + (qs ? '?' + qs : '') + (keys.length ? '#' + keys.join('&') : '');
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
      return { page, steps: JSON.parse(window.GH.decode(v)) };
    } catch (e) { return null; }
  }
  // Where a stored walkthrough lives in the registry, as kits/look.js reads it.
  const walkPath = id => { const m = /^(\d{2})(\d{2})\d{2}-[a-z0-9]{6}$/.exec(id || ''); return m ? `looks/20${m[1]}/${m[2]}/${id}.json` : ''; };
  // The words of a shape, for a title-tip: "5 steps: 3 pages, 2 documents".
  const walkWords = shape => !shape ? '' : shape.steps + (shape.steps === 1 ? ' step' : ' steps')
    + (shape.kinds.length ? ': ' + shape.kinds.map(k => k.n + ' ' + (k.n === 1 ? k.one : k.many)).join(', ') : '');

  window.RecentRenders = { VIEWABLE, GENERATED, viewable, prs, filesKey, rows, cards, targets, walkthrough, summary, changes, diffHref, sessionId, sessionQuery, landed, sessionShort, label,
    WALK_KINDS, walkShape, walkRef, walkPath, walkWords, walkKindWords, walkPlaceLabel, walkHref, APP_CODE };
})();
