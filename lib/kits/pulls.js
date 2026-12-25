// kits/pulls.js: what a merged pull request changed and which one brought a
// commit, asked of GitHub once and kept (window.Pulls).
//
//   const { files, unread } = await Pulls.files(prs, { token, alone });
//     prs      [{ repo, number, nodeId, head }]. `head` is an open one's tip or
//              its last update; a merged one has none.
//     files    a Map, Pulls.id(pr) to the paths it changed, removed ones left out
//     unread   those GitHub gave no answer for, as gh-api.js's leftOut takes them
//     alone    false leaves out what would cost one request each (default true)
//   await Pulls.ofCommit(repo, sha, token)    the merged ones that brought it
//   await Pulls.one(repo, number, token)      a merged one, null while it is not
//     Each is { number, title, at, base, head, sha, body }: when it merged, the
//     two branches and the merge commit.
//   await Pulls.commitFiles(repo, sha, token) the paths a commit changed
//   Pulls.id(pr)                              'owner/repo#12'
//
// WHAT WILL NOT CHANGE IS READ ONCE. A merged pull request's files, the pull
// request a landed commit came in by and a commit's own files are kept on this
// device beside its other answers (kits/kept-files.js, remember). An open pull
// request's files are kept beside its `head` and read again once that moves.
//
// THE READS. Pull requests that carry GitHub's node id are read TOGETHER to a
// request (gh-fetch.js, mergedFiles). The rest, and all of them where GraphQL is
// refused, are read AT_ONCE side by side, and none after GitHub has refused one,
// since a refused token or a used-up hour refuses the others too.
(() => {
  const TOGETHER = 25, AT_ONCE = 6, WHERE = 'kits/pulls.js', MERGED = 'merged';
  const seen = new Map();      // what this page has read: Pulls.id(pr) to { at, paths }
  const answers = new Map();   // and each answer under its own name (GH.once)
  const client = (repo, token) => new window.GH({ repo, token });
  const id = (p) => p.repo + '#' + p.number;
  const nameOf = (p) => 'files #' + p.number;
  const refused = (e) => [401, 403, 429].includes(e?.status);
  const store = async () => {
    if (!window.KeptFiles && window.gh?.load) {
      try { await window.gh.load('kits/kept-files.js', { retry: true }); }
      catch (e) { window.__note?.(e, { where: WHERE, why: 'What pull requests changed is not kept on this device' }); }
    }
    return window.KeptFiles;
  };
  const recall = async (gh, names) => (await (await store())?.recall(gh, names)) || new Map();
  const remember = async (gh, entries) => { if (entries.length) await (await store())?.remember(gh, entries); };

  async function files(prs, { token, alone = true } = {}) {
    const out = new Map(), unread = [], fresh = [];
    const at = (p) => p.head || MERGED;
    const have = (p, paths) => { out.set(id(p), paths); seen.set(id(p), { at: at(p), paths }); };
    const read = (p, paths) => { have(p, paths); fresh.push(p); };
    const left = () => prs.filter((p) => !out.has(id(p)));
    for (const p of prs) { const s = seen.get(id(p)); if (s?.at === at(p)) out.set(id(p), s.paths); }
    await Promise.all([...new Set(left().map((p) => p.repo))].map(async (repo) => {
      const own = left().filter((p) => p.repo === repo), kept = await recall(client(repo, token), own.map(nameOf));
      for (const p of own) { const k = kept.get(nameOf(p)); if (k?.at === at(p)) have(p, k.paths); }
    }));
    const batch = token ? left().filter((p) => p.nodeId) : [];
    for (let i = 0; batch.length > 1 && i < batch.length; i += TOGETHER) {
      const some = batch.slice(i, i + TOGETHER);
      try {
        const got = await client(some[0].repo, token).mergedFiles(some.map((p) => p.nodeId));
        for (const p of some) if (got.has(id(p))) read(p, got.get(id(p)));
      } catch (e) { window.__note?.(e, { where: WHERE, why: 'Pull requests are read one at a time' }); break; }
    }
    if (alone) {
      const queue = left();
      let stop = null;
      await Promise.all(Array.from({ length: AT_ONCE }, async () => {
        for (let p; !stop && (p = queue.shift());) {
          try { read(p, await client(p.repo, token).pullFiles(p.number)); }
          catch (e) {
            unread.push({ id: id(p), error: window.GH.why(e) });
            window.__note?.(e, { where: WHERE, why: 'What ' + id(p) + ' changed is left out' });
            if (refused(e)) stop = window.GH.why(e);
          }
        }
      }));
      unread.push(...queue.map((p) => ({ id: id(p), error: stop })));
    }
    for (const repo of new Set(fresh.map((p) => p.repo)))
      await remember(client(repo, token), fresh.filter((p) => p.repo === repo).map((p) => [nameOf(p), { at: at(p), paths: out.get(id(p)) }]));
    return { files: out, unread };
  }

  // One answer under a name of its own, kept once `final` says it will not change.
  const answer = (repo, name, token, read, final) => window.GH.once(answers, repo + ' ' + name, async () => {
    const gh = client(repo, token), kept = await recall(gh, [name]);
    if (kept.has(name)) return kept.get(name);
    const got = await read(gh);
    if (final(got)) await remember(gh, [[name, got]]);
    return got;
  }, { ttl: window.GH.MEMO_MS });
  const shape = (p) => p?.merged_at ? { number: p.number, title: p.title || '', at: p.merged_at, base: p.base?.ref || '', head: p.head?.ref || '',
    sha: p.merge_commit_sha || '', body: p.body || '' } : null;

  const ofCommit = (repo, sha, token) => answer(repo, 'pulls of ' + sha, token,
    async (gh) => (await gh.req('commits/' + sha + '/pulls') || []).map(shape).filter(Boolean), (got) => got.length > 0);
  const one = (repo, number, token) => answer(repo, 'pull #' + number, token, async (gh) => shape(await gh.req('pulls/' + number)), Boolean);
  const commitFiles = (repo, sha, token) => answer(repo, 'files ' + sha, token,
    async (gh) => ((await gh.req('commits/' + sha))?.files || []).filter((f) => f.status !== 'removed').map((f) => f.filename), () => true);

  window.Pulls = { id, files, ofCommit, one, commitFiles };
})();
