// kits/recent-renders.js — the FAB floor panel's Recent tab, as data.
//
// Inquiry fab-sidebar-state-y2oe6d, question 10: the newest viewable changes
// from across sessions' work, newest first, each one tap from a render. This
// kit adds no source of its own. Across all work it reads two things the
// estate already has:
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
// Filtered to one session (sessionCards), it reads a third: the session's
// commits, from one commit search on its Claude-Session trailer, and each
// commit's file list, so work that has merged still lists.
//
// Which address a row opens is not decided here. The caller hands the file to
// GuideRender.pageTargets / renderTarget (kits/guide-render.js), the browser
// copy of the rules python/showing.py applies.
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
                   session: (p.sessions || [])[0] || '', sessions: p.sessions || [], pages: p.pages || [] });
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
  // `only` 'pages' keeps the HTML pages alone, for an address that asks for
  // pages (the floor panel's &floor.only=pages).
  function cards(repos, { files = {}, seen = {}, perPr = 6, cap = 24, follow = '', only = '' } = {}) {
    const out = [];
    for (const pr of prs(repos)) {
      if (follow && !pr.sessions.includes(follow)) continue;
      const listed = files[filesKey(pr)];
      const paths = [...new Set([...(pr.pages || []), ...(listed || [])])]
        .filter(p => kept(p, only))
        .sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
      if (!paths.length) continue;
      const key = filesKey(pr);
      out.push({ key, repo: pr.repo, number: pr.number, title: pr.title, branch: pr.branch,
                 updatedAt: pr.updatedAt, draft: pr.draft, session: pr.session,
                 files: paths.slice(0, perPr), more: Math.max(0, paths.length - perPr),
                 seen: !!seen[key] });
      if (out.length >= cap) break;
    }
    const next = out.find(c => !c.seen) || null;
    return { cards: out, next };
  }

  const kept = (p, only) => viewable(p) && (only !== 'pages' || /\.html?$/i.test(p));

  // ONE SESSION'S WORK, open or landed (the floor panel's &floor.session=).
  // The open PRs above drop out the moment a PR merges, which is just when
  // its pages are live. A session's commits do not: each carries the
  // session's Claude-Session trailer, so a commit search for the session's id
  // finds them wherever they now sit. `commits` is that search, newest first,
  // as { repo, sha, date, subject }; `details` maps a sha to its files as
  // [{ path, status }] (commits/<sha>, read by the caller and immutable).
  //
  // A file the session's own open PR changed is that PR's card, read at its
  // branch, as `cards` would draw it. Every other file is read at the repo's
  // default branch, where a merged PR put it: one card per commit, keyed by
  // its sha, holding the files that commit is the newest to touch. A file
  // whose newest touch removed it lists nowhere. Cards come newest first.
  function sessionCards(repos, { session = '', commits = [], details = {}, files = {}, seen = {}, only = '', perPr = 12, cap = 40 } = {}) {
    const id = sessionId(session);
    if (!id) return { cards: [], next: null };
    const url = 'https://claude.ai/code/session_' + id;
    const open = cards(repos, { files, seen, perPr, cap, follow: url, only }).cards;
    const held = new Set(open.flatMap(c => c.files.map(f => c.repo + ':' + f)));
    const out = [...open], done = new Set();
    for (const c of [...commits].sort((a, b) => (b.date || '').localeCompare(a.date || ''))) {
      const list = details[c.sha];
      if (!list) continue;
      const paths = [];
      for (const f of list) {
        const k = c.repo + ':' + f.path;
        if (done.has(k)) continue;
        done.add(k);
        if (f.status === 'removed' || held.has(k) || !kept(f.path, only)) continue;
        paths.push(f.path);
      }
      if (!paths.length) continue;
      paths.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
      const key = c.repo + '@' + c.sha;
      out.push({ key, repo: c.repo, number: null, title: c.subject || '', sha: c.sha,
                 branch: (repos?.[c.repo]?.defaultBranch) || 'main', landed: true,
                 updatedAt: c.date || '', draft: false, session: url,
                 files: paths.slice(0, perPr), more: Math.max(0, paths.length - perPr),
                 seen: !!seen[key] });
    }
    out.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
    const list = out.slice(0, cap);
    return { cards: list, next: list.find(c => !c.seen) || null };
  }

  // A session's cloud id from what an address or a trailer may hold: the
  // bare id, `session_<id>`, `cse_<id>` or a claude.ai session URL. The
  // first eight characters are not enough here: one account's ids share a
  // long prefix (session_01Ug8CX...), so a filter takes the whole id.
  const sessionId = s => {
    const m = /(?:session_|cse_)?([A-Za-z0-9]{12,})\/?$/.exec(String(s || '').trim());
    return m ? m[1] : '';
  };

  // The search that finds a session's commits across the estate's owners:
  // the trailer's id as a phrase, one `user:` per owner.
  const sessionQuery = (session, owners = []) => {
    const id = sessionId(session);
    return id ? ['"session_' + id + '"', ...[...new Set(owners)].map(o => 'user:' + o)].join(' ') : '';
  };

  // A session URL's short id, the first eight characters after "session_",
  // which is the form pages/session.html#id= takes.
  const sessionShort = url => (/session_([A-Za-z0-9]{8})/.exec(url || '') || [])[1] || '';

  // A file's chip label: DocKinds.label (kits/doc-kinds.js), so a document
  // reads the same here as wherever else a file is named in text alone
  // ("user-calls skill", "node README").
  const label = path => window.DocKinds.label(path);

  window.RecentRenders = { VIEWABLE, GENERATED, viewable, prs, filesKey, rows, cards, sessionCards, sessionId, sessionQuery, sessionShort, label };
})();
