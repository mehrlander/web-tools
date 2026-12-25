// ── last-write: the copy this page just committed, kept for the next read of that file.
//
// A crawl reads a committed JSON file, folds new facts into it, and writes it
// back. That is safe exactly as long as the read answers with the current file.
// It does not always: **GitHub's contents API is read-after-write eventual**, so
// a read seconds after a commit can still be served the version that commit
// replaced, blob sha and all. Measured 2026-08-16 in the estate's split activity
// refresh, which commits twice in a row: the scan pass read the copy the quick
// pass had just written over, and its PUT failed `409 does not match <sha>` four
// times against a sha the API kept handing back. The browser's own 60-second
// cache was ruled out first (`GH.FRESH` on every read that feeds a write); this
// is the layer under that one, and no cache header reaches it.
//
// The 409 is the guardrail, not the bug, and that is the whole reason this kit
// is small: had the stale read carried a matching sha, the second pass would
// have folded onto the first pass's base and silently reverted it. What is
// needed is not a longer retry but a better answer to "what is the current
// document", and this page already holds it: the bytes it just wrote, and the
// sha the write returned.
//
// So: note what you write, and reconcile what you read against it. Newest
// stamp wins, and the stamp is the document's own (`generatedAt` by default),
// never the clock, so two writers cannot disagree about whose copy is later
// for any reason but the documents themselves.
//
// TWO ANSWERS, by what the caller knows. A fold over a stamped document asks
// `reconcile`, which compares the two stamps. A reader of files (a list, an
// answer log, a folder's tree) asks `ours`, with the blob sha the read gave: a
// sha this page replaced is a replica that has not caught up, and any other is
// a write from elsewhere, which stands. A lag lasts seconds, so past LAG the
// read is believed, whatever it says: someone may have put the old text back.
//
// WHAT THIS IS NOT. It is not a cache: nothing here is read to save a request,
// and a reader that never writes never sees it. It is not a merge either. It
// answers one question, for one file, from one page's own history: is the copy
// I was just handed older than the one I put there?
(function () {
  const LAG = 10 * 60000;
  const KEY = (repo, path, ref) => repo + '@' + (ref || 'main') + ':' + path;
  // file -> what this page last wrote to it: { sha, text, was, at }, `was` the
  // blob shas its writes replaced (null for no file), and { doc, stamp }.
  const by = new Map();
  let writes = 0;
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

    // After a successful save of a stamped document. `sha` is the blob sha the
    // PUT returned, which is the one fact a lagging read cannot supply and the
    // next write needs.
    note(repo, path, doc, sha, stampField = 'generatedAt') {
      const k = KEY(repo, path);
      by.set(k, { ...by.get(k), doc, sha, stamp: doc?.[stampField] || '' });
      return this;
    },

    // What the caller should fold onto, given what the read returned.
    // `read` is `{ doc, sha }` or null for a 404. Returns the same shape plus
    // `ours: true` when this page's copy is the newer one, so a caller can say
    // so rather than silently substituting.
    //
    // Strictly newer, not newer-or-equal: an equal stamp means the read caught
    // up, and preferring ours there would keep a superseded copy alive after
    // another writer legitimately replaced it with one stamped the same second.
    reconcile(repo, path, read, opts = {}) {
      const mine = by.get(KEY(repo, path));
      if (!mine?.doc) return read;
      const stamp = opts.stampField || 'generatedAt';
      const theirs = read?.doc?.[stamp] || '';
      if (read && theirs && mine.stamp && theirs >= mine.stamp) return read;
      // A 404 after a write is the same lag wearing a different hat: the file
      // exists, the replica has not seen it. Ours is the honest answer there too.
      if (read && !mine.stamp) return read;
      return { doc: mine.doc, sha: mine.sha, ours: true };
    },

    // Drop what is known about a path. For a caller that has learned its copy
    // is no longer relevant (a different branch, a signed-out client), since a
    // stale note would otherwise outlive its usefulness for the page's life.
    forget(repo, path, ref) { by.delete(KEY(repo, path, ref)); return this; },
  };
})();
