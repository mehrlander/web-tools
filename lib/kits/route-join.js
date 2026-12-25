// kits/route-join.js: the app-route join: the hub's own route manifest, and
// for each open pull request against the hub, the files it touches.
//
// TWO PANES READ THIS AND THEY ARE IN TWO COMPONENTS. Map's Views tab ranks
// every destination the app can be sent to by when its code last moved; the
// estate's Branches rows carry the reciprocal, a chip saying which destination
// a branch is working on. Both need the same manifest, the same pull list and
// the same file list per pull, so a copy in each would fetch all of it twice to
// answer one question two ways.
//
// FETCHES, unlike its sibling. lib/kits/route-activity.js is the pure fold over
// what this returns and takes no client at all; the split is the same one
// repo-activity-cache.js draws, and it is why the ranking is testable without a
// network and the reading is testable without a browser. A kit that takes a
// `gh` and calls it is ordinary here (branch-status, chat-archive, errands
// all do); what a kit must not do is hold the state, which stays with whoever
// asked.
//
//   RouteJoin.manifest(gh)             -> the folded manifest (needs window.Csv)
//   RouteJoin.branchFiles(gh, repo)    -> [{ repo, name, pr, title, ..., files }]
//   RouteJoin.dates(gh, paths, ref)    -> { touches: { path: touch }, unread }
//
// Attaches to window.RouteJoin, loaded via gh.load('kits/route-join.js').
(() => {
  const MANIFEST = 'docs/app-routes.csv';
  const VOCAB = 'docs/vocabularies.csv';

  // Two CSVs: the routes, the shell a row keyed `shell`, and the shared
  // value-gloss table with the group glosses. Parsed here, folded in
  // route-activity. The failure names the address it could not read.
  async function manifest(gh) {
    try {
      const [routesText, vocabText] = await Promise.all([
        gh.get(MANIFEST).then(r => r.text),
        gh.get(VOCAB).then(r => r.text).catch(e => { window.__note?.(e, { where: 'kits/route-join.js', why: 'App views show no group' }); return ''; }),
      ]);
      return window.routeActivity.manifest(
        window.Csv.rows(routesText).map(r => ({
          ...r, files: window.Csv.list(r.files), tabs: window.Csv.list(r.tabs),
        })),
        window.Csv.rows(vocabText));
    } catch (e) {
      e.at = (gh.repo || '') + '@' + (gh.ref || '') + ':' + MANIFEST;
      e.message = e.at + ': ' + (e.message || e);
      throw e;
    }
  }

  // Every open pull request against the hub, with the files it touches
  // (kits/pulls.js). A failed read is noted and leaves its rows out: the
  // manifest is the half that must be there.
  async function branchFiles(gh, repo) {
    try {
      if (!window.Pulls) await window.gh.load('kits/pulls.js');
      const prs = await gh.pulls('open', 30), idOf = (p) => ({ repo, number: p.number, nodeId: p.nodeId, head: p.headSha || p.updatedAt });
      const { files } = await window.Pulls.files(prs.map(idOf), { token: gh.token });
      return prs.map((p) => ({ repo, name: p.head, pr: p.number, title: p.title, draft: p.draft, session: p.session || '',
        url: window.RepoAddress.github.pull(repo, p.number), files: files.get(window.Pulls.id(idOf(p))) })).filter((p) => p.files);
    } catch (e) {
      window.__note?.(e, { where: 'kits/route-join.js', why: 'No app view names the branches that change it' });
      return [];
    }
  }

  // When each file last moved, and in what commit, TOGETHER to a request. A
  // path with no commits is absent, which leaves its route undated rather than
  // dated wrong. `unread` is those GitHub gave no answer for (GH.leftOut).
  const TOGETHER = 20;
  async function dates(gh, paths, ref) {
    const lots = Array.from({ length: Math.ceil(paths.length / TOGETHER) }, (_, i) => paths.slice(i * TOGETHER, (i + 1) * TOGETHER));
    const touches = {}, unread = [];
    await Promise.all(lots.map(async (lot) => {
      try {
        for (const [path, c] of await gh.lastCommits(lot, ref)) touches[path] = {
          date: c.committedDate, sha: c.oid, shortSha: c.oid.slice(0, 7), subject: c.messageHeadline,
          author: c.author?.user?.login || c.author?.name || '', url: c.url,
        };
      } catch (e) {
        unread.push(...lot.map((id) => ({ id, error: window.GH.why(e) })));
        window.__note?.(e, { where: 'kits/route-join.js', why: 'App files show no date' });
      }
    }));
    return { touches, unread };
  }

  window.RouteJoin = { MANIFEST, VOCAB, manifest, branchFiles, dates };
})();
