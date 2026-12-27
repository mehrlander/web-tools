// ── last-write: the copy this page just committed, kept for the next read of that file.
//
// GitHub's contents API is read-after-write EVENTUAL: a read seconds after a
// commit can still be served the version that commit replaced, blob sha and
// all, and no cache header reaches it. A crawl that folds new facts onto such a
// read and saves would put the older version back, since GH.save answers a
// conflict by fetching the new sha and putting again (gh-store.js, `strict`).
//
// This page already holds the better answer to "what is the current document":
// the bytes it just wrote and the sha the write returned. So note what you
// write, and check what you read against it.
//
// The test is the blob sha a read gave: one this page replaced is a replica
// that has not caught up, and any other is a write from elsewhere, which
// stands. A lag lasts seconds, so past LAG the read is believed, whatever it
// says: someone may have put the old text back. `reconcile`, for a crawl's
// cache, also takes a `generatedAt` older than ours for a lagging answer, which
// covers a replica more than one write behind.
//
// WHAT THIS IS NOT. It is not a cache: nothing here is read to save a request,
// and a reader that never writes never sees it. It is not a merge either. It
// answers one question, for one file, from one page's own history: is the copy
// I was just handed older than the one I put there?
(function () {
  const LAG = 10 * 60000;
  const KEY = (repo, path, ref) => repo + '@' + (ref || 'main') + ':' + path;
  // file -> what this page last wrote to it: { sha, text, was, at }, `was` the
  // blob shas its writes replaced (null for no file), and a crawl's `doc`.
  const by = new Map();
  let writes = 0;
  // The shas are also held for this tab, so a page loaded again inside the lag
  // is not shown the older copy. They go with the token.
  const STORE = 'wt:lastWrite';
  try { for (const [k, { was, ...own }] of JSON.parse(sessionStorage.getItem(STORE)) || []) { by.set(k, { ...own, was: new Set(was) }); writes = Math.max(writes, own.n); } } catch { /* no store: the page's own memory serves */ }
  const hold = () => {
    const rows = [...by].filter(([, own]) => own.was && Date.now() - own.at < LAG).map(([k, { was, sha, at, n }]) => [k, { was: [...was], sha, at, n }]);
    try { if (rows.length) sessionStorage.setItem(STORE, JSON.stringify(rows)); else sessionStorage.removeItem(STORE); } catch { /* as above */ }
  };
  window.addEventListener?.('web-tools:token-changed', () => { by.clear(); hold(); });
  const lags = (own, sha) => !!own?.was?.has(sha || null) && Date.now() - own.at < LAG;

  window.LastWrite = {
    // After a save: the blob sha it replaced, null for a new file, and what it
    // left, a null `sha` for a delete. gh-store.js says this of every save and
    // delete made through it; a writer with a PUT of its own says it itself.
    // `text` may be left out, and is then read by its sha.
    wrote(repo, path, { was = null, sha = null, text = null }, ref) {
      const k = KEY(repo, path, ref), own = by.get(k), replaced = own?.was && own.sha === was ? own.was : new Set();
      replaced.add(was); replaced.delete(sha);
      by.set(k, { was: replaced, sha, text, at: Date.now(), n: ++writes });
      hold();
      return this;
    },
    // A number that rises with each write this page makes under a folder.
    count(repo, dir, ref) {
      const pre = KEY(repo, dir + '/', ref);
      return Math.max(0, ...[...by].map(([k, own]) => (k.startsWith(pre) && own.n) || 0));
    },
    // What this page wrote, { sha, text }, where `sha`, a read's (null for no
    // such file), is one it replaced. Null where the read stands.
    ours(repo, path, sha, ref) {
      const own = by.get(KEY(repo, path, ref));
      return lags(own, sha) ? { sha: own.sha, text: own.text } : null;
    },
    // A folder's tree entries, with what this page wrote in place of each file
    // the tree names as it was before.
    tree(repo, dir, entries, ref) {
      const at = new Map((entries || []).map((e) => [e.path, e])), pre = KEY(repo, dir + '/', ref);
      for (const [k, own] of by) {
        const name = k.startsWith(pre) ? k.slice(pre.length) : '';
        if (!name || name.includes('/') || !lags(own, at.get(name)?.sha)) continue;
        if (own.sha) at.set(name, { path: name, type: 'blob', sha: own.sha }); else at.delete(name);
      }
      return [...at.values()];
    },
    // The text of a blob this page wrote, null for any other.
    text(sha) { for (const own of by.values()) if (own.sha === sha && own.text != null) return own.text; return null; },

    // After a successful save of a crawl's cache: the document itself, whose
    // text may be too long to hold, under the blob sha the PUT returned.
    note(repo, path, doc, sha) {
      const k = KEY(repo, path);
      by.set(k, { ...by.get(k), doc, sha });
      return this;
    },

    // What the caller should fold onto, given what the read returned.
    // `read` is `{ doc, sha }` or null for a 404. Returns the same shape plus
    // `ours: true` when this page's copy is the newer one, so a caller can say
    // so rather than silently substituting. An equal stamp means the read
    // caught up.
    reconcile(repo, path, read) {
      const own = by.get(KEY(repo, path));
      const behind = own?.doc && (!read || lags(own, read.sha) || read.doc?.generatedAt < own.doc.generatedAt);
      return behind ? { doc: own.doc, sha: own.sha, ours: true } : read;
    },

    // Drop what is known about a path, for a caller that has learned its copy
    // is not what GitHub holds: a save under it was refused (kits/lists.js).
    forget(repo, path, ref) { by.delete(KEY(repo, path, ref)); hold(); return this; },
  };
})();
