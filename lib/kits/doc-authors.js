// kits/doc-authors.js: direct, declared contributors to each Markdown path
// (window.DocAuthors). The existing document index owns the derived cache.
// Commit account names, holders, filers and reviewers supply no attribution.
// A complete snapshot covers the path's recorded non-merge edits, including
// explicit Git rename edges. It does not claim surviving-word ownership.
(() => {
  if (window.DocAuthors) return;
  const VERSION = 1;
  const COMMIT_FILE_CAP = 3000; // GitHub's commit endpoint stops listing files here.
  const KEYS = ['claude', 'codex', 'gemini', 'grok', 'copilot', 'human', 'unknown'];
  const isDoc = p => /\.(md|markdown)$/i.test(p || '');
  const keys = values => [...new Set((Array.isArray(values) ? values : []).filter(k => KEYS.includes(k)))].sort((a, b) => KEYS.indexOf(a) - KEYS.indexOf(b));
  const atPath = (snapshot, path) => Array.isArray(snapshot?.files?.[path]) ? snapshot.files[path] : [];
  const declared = message => window.AssistantMark?.contributors?.(message) || [];

  // Commits arrive oldest first. Path history is monotonic across parallel
  // additions and deletions; a merge integration cannot erase a direct edit.
  // A rename also carries its explicitly named predecessor's history.
  function apply(files, commit, inherited = {}) {
    if ((commit.parents || []).length > 1) return files;
    const authors = declared(commit.message || commit.commit?.message || '');
    for (const f of commit.files || []) {
      const path = f.filename || f.path, status = f.status || '';
      if (!isDoc(path)) continue;
      const old = f.previous_filename || f.previous || '';
      const renamed = status === 'renamed' || /^R\d*$/.test(status);
      const prior = [...atPath({ files }, path), ...(renamed ? [...atPath({ files }, old), ...atPath({ files: inherited }, old)] : [])];
      files[path] = keys([...prior, ...(authors.length ? authors : ['unknown'])]);
      if (renamed && old && old !== path) files[old] = keys([...atPath({ files }, old), ...(authors.length ? authors : ['unknown'])]);
    }
    return files;
  }

  function snapshot(commits, { sha, base, complete = true, inherited = {} } = {}) {
    const files = {};
    for (const commit of commits || []) apply(files, commit, inherited);
    return { sha: sha || '', ...(base ? { base } : {}), complete, files };
  }

  function resolve(index, repo, path, ref = 'main', expected = {}) {
    const entry = index?.repos?.[repo], a = entry?.authorship, main = a?.main;
    const pending = ref && ref !== 'main' && ref !== entry?.defaultBranch;
    const overlay = pending ? a?.refs?.[ref] : null;
    const authors = keys([...atPath(main, path), ...atPath(overlay, path)]);
    let complete = a?.version === VERSION && !!main?.complete && !!entry?.sha && main.sha === entry.sha;
    if (pending) complete = complete && !!overlay?.complete && !!expected.sha
      && overlay.sha === expected.sha && overlay.base === main.sha;
    if (!complete || !authors.length) authors.push('unknown');
    const out = keys(authors);
    const names = out.map(k => window.AssistantMark?.label?.(k) || k).join(', ');
    const tip = 'The path\'s recorded non-merge edits: ' + names + '. '
      + (complete ? 'History covered at ' + main.sha.slice(0, 12) + (pending ? ' and ' + overlay.sha.slice(0, 12) : '') + '.'
        : 'History is missing, partial, stale, or the held head has not been verified.');
    return { authors: out, complete: !!complete, tip };
  }

  // At most `walkBudget` HTTP reads for a repo's main and `budget` for its held
  // branches, independent of document count.
  // Local Git seeds complete main history. The hourly crawl advances that
  // baseline and rotates through held/PR refs, keeping partial work durable.
  const SPENT = 'authorship budget';
  async function refresh(gh, head, previous, { refs = {}, budget = 20, walkBudget = budget } = {}) {
    let calls = 0, most = walkBudget;
    const request = async p => { if (calls >= most) throw new Error(SPENT); calls++; return gh.req(p, { quiet: true }); };
    const detail = async (c, pending) => {
      if ((c.parents || []).length > 1) return { done: { ...c, files: [] } };
      const scan = pending || { sha: c.sha, next: 1, files: [], message: '', parents: c.parents || [] };
      while (calls < most) {
        const d = await request('commits/' + encodeURIComponent(scan.sha) + '?per_page=100&page=' + scan.next);
        if (!Array.isArray(d.files)) throw new Error('authorship commit file page is unavailable');
        scan.message = d.commit?.message || scan.message;
        scan.parents = d.parents || scan.parents;
        scan.files.push(...d.files.filter(f => isDoc(f.filename || f.path)));
        scan.seen = (scan.seen || 0) + d.files.length;
        scan.next++;
        if (scan.seen >= COMMIT_FILE_CAP) return { done: { sha: scan.sha, message: scan.message, parents: scan.parents,
          files: scan.files, partial: true } };
        if (d.files.length < 100) return { done: { sha: scan.sha, message: scan.message, parents: scan.parents, files: scan.files } };
      }
      return { pending: scan };
    };
    const a = previous?.version === VERSION ? JSON.parse(JSON.stringify(previous))
      : { version: VERSION, main: { sha: head, complete: false, files: {} }, refs: {} };
    a.main ||= { sha: head, complete: false, files: {} };
    a.refs ||= {};
    // A shallow or API-capped baseline keeps accumulating observed edits,
    // but only another complete Git seed can restore its coverage claim.
    if (a.main.sha && a.main.sha !== head) {
      try {
        const walk = a.main.walk || { base: a.main.sha, sha: head, next: 1, processed: 0, files: {} };
        while (calls < most) {
          if (!walk.commits?.length) {
            const c = await request('compare/' + encodeURIComponent(walk.base) + '...' + encodeURIComponent(walk.sha)
              + '?per_page=6&page=' + walk.next);
            if (!['ahead', 'identical'].includes(c.status)) throw new Error('authorship baseline is not an ancestor');
            if (!Array.isArray(c.commits) || !Number.isInteger(c.total_commits)) throw new Error('authorship comparison is incomplete');
            walk.commits = c.commits;
            walk.total = c.total_commits;
            // GitHub lists the newest 10,000 commits of a longer range.
            if (c.ahead_by > c.total_commits) walk.partial = true;
            walk.next++;
            if (!walk.commits.length && walk.processed < walk.total) throw new Error('authorship comparison page is incomplete');
            a.main.walk = walk;
          }
          if (walk.commits.length) {
            const read = await detail(walk.commits[0], a.main.scan);
            if (read.pending) { a.main.scan = read.pending; break; }
            apply(walk.files, read.done, a.main.files);
            if (read.done.partial) walk.partial = true;
            delete a.main.scan;
            walk.commits.shift();
            walk.processed++;
          }
          if (walk.processed >= walk.total) {
            const files = { ...a.main.files };
            for (const [path, authors] of Object.entries(walk.files)) files[path] = keys([...atPath({ files }, path), ...authors]);
            a.main = { sha: walk.sha, complete: !!a.main.complete && !walk.partial, files };
            break;
          }
        }
        delete a.main.stopped;
      } catch (e) {
        // What was observed stays; a mismatched sha resolves partial. Why the
        // walk stopped, and since when, is kept with it.
        const why = e?.message || String(e);
        if (why !== a.main.stopped?.why && why !== SPENT) a.main.stopped = { why, since: new Date().toISOString() };
      }
    }
    // A held rename inherits the verified main path history. Finish a moving
    // main baseline before deriving that overlay against the new main head.
    if (a.main.sha !== head) return { authorship: a, calls };
    most = calls + budget;   // the held branches' own
    const names = [...new Set([...Object.keys(a.refs), ...Object.keys(refs)])].sort();
    const start = names.length ? (a.nextRef || 0) % names.length : 0;
    for (let i = 0; i < names.length && calls < most; i++) {
      const at = (start + i) % names.length, ref = names[at];
      a.nextRef = (at + 1) % names.length;
      let old = a.refs[ref];
      try {
        const target = refs[ref] || (await request('git/ref/heads/' + ref.split('/').map(encodeURIComponent).join('/')))?.object?.sha;
        if (!target) continue;
        if (old?.sha === target && old.base === head && (old.complete || old.limited)) continue;
        const scan = old?.scan || { sha: target, base: head, next: 1, files: {} };
        const c = scan.pending ? { commits: [{ sha: scan.pending.sha, parents: scan.pending.parents }], total_commits: scan.total }
          : await request('compare/' + encodeURIComponent(scan.base) + '...' + encodeURIComponent(scan.sha)
            + '?per_page=1&page=' + scan.next);
        if (!scan.pending && !['ahead', 'identical', 'behind', 'diverged'].includes(c.status)) throw new Error('authorship held comparison is unavailable');
        if (!Array.isArray(c.commits) || !Number.isInteger(c.total_commits)) throw new Error('authorship held comparison is incomplete');
        scan.total = c.total_commits;
        let pending = false;
        for (const commit of c.commits) {
          const read = await detail(commit, scan.pending);
          if (read.pending) { scan.pending = read.pending; pending = true; break; }
          apply(scan.files, read.done, a.main.files);
          if (read.done.partial) scan.partial = true;
          delete scan.pending;
        }
        if (!pending) scan.next++;
        const done = !pending && (!c.commits.length || scan.next - 1 >= c.total_commits);
        a.refs[ref] = done ? { sha: scan.sha, base: scan.base, complete: !scan.partial, files: scan.files,
          ...(scan.partial ? { limited: true } : {}) }
          : { ...(old || { sha: '', base: head, complete: false, files: {} }), scan };
      } catch (e) {
        if (e?.status === 404) delete a.refs[ref];
        // The old snapshot remains visible, with an unknown coverage mark.
      }
    }
    return { authorship: a, calls };
  }

  window.DocAuthors = { VERSION, KEYS, isDoc, keys, declared, apply, snapshot, resolve,
    of: (...args) => resolve(...args).authors, refresh };
})();
