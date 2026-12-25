(() => {
  if (!window.GH) {
    throw new Error('gh-transfer.js requires window.GH (load gh-api.js first)');
  }

  // Cross-repo file copy on top of the GH client. Loaded on demand (the
  // navigator lazy-loads it on first send), not by the boot chain.
  //
  // The payload travels as base64 and is never read as text, so an image or a
  // zip copies whole.
  //
  // Two routes, and the difference is the destination's history. copyTo writes
  // through the Contents API, one request and one commit per file, so an
  // eight-file deposit reads as eight commits. commitFiles writes through the
  // Git Data API (blobs → tree → commit → ref) and lands the whole set as one.
  //
  // The Stage lands a deposit with commitFiles.

  const proto = window.GH.prototype, { GH } = window, encodePath = GH.path;

  // A file as base64, at this client's own ref, which is the branch a write goes to.
  proto.getRaw = async function(path, opts = {}) {
    const f = await this.bytes(path, { ...opts, ref: this.ref });
    return { content: GH.toBase64(f.bytes), sha: f.sha, size: f.size };
  };

  // Contents PUT of base64 content, with the same stale-SHA recovery as
  // gh-store's save(): 409/422 means the file already exists (or a racing
  // write beat us), so refetch the current SHA and retry once. Writes to
  // `branch` when given, else the repo's default branch.
  proto.saveRaw = async function(path, content, message, branch) {
    const put = (sha) => {
      const body = { message, content };
      if (sha) body.sha = sha;
      if (branch) body.branch = branch;
      return this.req('contents/' + encodePath(path), { method: 'PUT', body: JSON.stringify(body) });
    };
    try {
      return await put();
    } catch (e) {
      if (e.status !== 409 && e.status !== 422) throw e;
      // Borrow the branch for one read and give it back exactly, pin included:
      // assigning gh.ref pins a client (gh-api.js), and a client that followed
      // the page's selection for its reads should still follow it afterwards.
      const prevRef = this._ref, prevPinned = this._pinned, prevPaths = this._pathsOnly;
      let sha;
      try {
        if (branch) this.ref = branch;
        sha = (await this.getRaw(path, GH.FRESH)).sha;
      } finally {
        this._ref = prevRef; this._pinned = prevPinned; this._pathsOnly = prevPaths;
      }
      return put(sha);
    }
  };

  // Copy `paths` from this repo@ref into dest = { repo, dir, ref }, one commit
  // per file. For one commit over the whole set, read with getRaw and hand the
  // result to commitFiles below; that is what the stage's deposit does.
  // Sequential on purpose: ordered commits at the destination, no rate-limit
  // bursts. Each source path keeps its full path under dest.dir (provenance
  // preserved, collisions impossible). A failed file doesn't abort the batch;
  // the per-file result carries status 'ok' | 'error'.
  //   opts.message                 override the per-file commit message
  //   opts.onProgress(done, total, path, status)
  // Returns [{ path, to, status, error? }].
  proto.copyTo = async function(dest, paths, opts = {}) {
    if (!dest || !dest.repo) throw new Error('copyTo needs a destination repo');
    const destGh = new this.constructor({ token: this.token, repo: dest.repo });
    destGh.ref = dest.ref || ''; // '' = the destination's default branch
    const dir = (dest.dir || '').replace(/^\/+|\/+$/g, '');
    const results = [];
    for (let i = 0; i < paths.length; i++) {
      const path = paths[i];
      const to = (dir ? dir + '/' : '') + path;
      opts.onProgress?.(i, paths.length, path, 'copying');
      let r;
      try {
        const src = await this.getRaw(path);
        const msg = opts.message || `Copy ${path} from ${this.repo}@${this.ref}`;
        await destGh.saveRaw(to, src.content, msg, dest.ref || '');
        r = { path, to, status: 'ok' };
      } catch (e) {
        r = { path, to, status: 'error', error: e.message || String(e) };
      }
      results.push(r);
      opts.onProgress?.(i + 1, paths.length, path, r.status);
    }
    return results;
  };

  // ── One commit for a whole fileset ────────────────────────────────────────

  // The Contents API writes one path per request and makes one commit per
  // request, so a deposit of N files arrives at the destination as N commits.
  // A reader of that history sees a burst rather than a change, and there is no
  // single sha to revert or cite. This is the other route: upload each file as
  // a blob, build one tree over the branch's current one, make one commit, move
  // the ref.
  //
  // `files` is [{ path, content }] with content ALREADY base64, which is this
  // file's invariant end to end; `path` is destination-relative and whole.
  // Returns { sha, branch, tree, files }.
  //
  // Requests: one per file plus four, against one per file for the Contents
  // API. Never more, and fewer once the retry below would have fired.
  //
  // One limit this does NOT lift: a file's mode is not carried, since the
  // Contents API never returned one and never took one, so every file lands
  // 100644, exactly as copyTo already left it. The read-side cap that used to
  // sit beside it is gone; getRaw above falls back to this same Git Data API,
  // so read and write now meet at roughly 100 MB instead of 1 MB apart.
  proto.commitFiles = async function(files, opts = {}) {
    if (!files || !files.length) throw new Error('commitFiles needs at least one file');
    const branch = opts.branch || this.ref || await this.defaultBranch();

    if (opts.refuseDefaultBranch) {
      const defBranch = await this.defaultBranch();
      if (branch === defBranch) {
        throw new Error(`Refusing to commit directly to the default branch: ${branch}`);
      }
    }

    // Encode branch segments while preserving slashes in names such as
    // claude/some-branch.
    const branchPath = encodePath(branch);
    const refPath = 'git/refs/heads/' + branchPath;

    // Blobs are content-addressed, so they are uploaded once and survive a
    // rebuild: only the tree and the commit are remade if the branch moves.
    const tree = [];
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      opts.onProgress?.(i, files.length, f.path, 'writing');
      if (f.sha === null) {
        // Deletion entry in Git tree
        tree.push({ path: f.path, mode: f.mode || '100644', type: 'blob', sha: null });
      } else if (typeof f.content === 'string' || f.bytes) {
        const content = typeof f.content === 'string' ? f.content : this.constructor.toBase64(f.bytes);
        const blob = await this.req('git/blobs', {
          method: 'POST',
          body: JSON.stringify({ content, encoding: 'base64' }),
        });
        if (!blob || !blob.sha) throw new Error(`blob write returned no sha for ${f.path}`);
        tree.push({ path: f.path, mode: f.mode || '100644', type: 'blob', sha: blob.sha });
      } else if (f.sha) {
        // Blob already uploaded or provided
        tree.push({ path: f.path, mode: f.mode || '100644', type: 'blob', sha: f.sha });
      } else {
        throw new Error(`File ${f.path} must have content, bytes, or sha`);
      }
      opts.onProgress?.(i + 1, files.length, f.path, 'ok');
    }

    // The branch's tip, past the browser's cache, which would hand back the sha a
    // retry below has just been refused for.
    const readTip = () => this.req('git/ref/heads/' + branchPath, GH.FRESH);
    let tip = opts.createBranchIfAbsent ? await GH.found(readTip()) : await readTip();

    // The ref move is not forced, so a branch that took a commit while the blobs
    // were uploading rejects it rather than losing that commit. Rebuilding on
    // the new tip is the honest recovery and costs two requests, not another
    // upload. The destination here is often a repo taking a commit on every
    // session Stop, so the race is real rather than theoretical.
    const TRIES = 3;
    for (let attempt = 1; ; attempt++) {
      let parent = tip && tip.object && tip.object.sha;
      let isNewBranch = false;

      if (!parent) {
        if (opts.createBranchIfAbsent && opts.baseCommit) {
          parent = opts.baseCommit;
          isNewBranch = true;
        } else {
          throw new Error(`could not read the tip of ${branch}`);
        }
      }

      // Fast-forward / base check if requested
      if (opts.requireBaseCommit && !isNewBranch && parent !== opts.requireBaseCommit) {
        const currentHead = await this.req('git/commits/' + parent);
        if (opts.expectedTree && currentHead?.tree?.sha?.toLowerCase() === opts.expectedTree.toLowerCase()) {
          return { sha: parent, branch, tree: currentHead.tree.sha, files: files.length, alreadyApplied: true };
        }
        throw new Error(`Branch ${branch} has moved: current tip ${parent.slice(0, 7)} does not match base ${opts.requireBaseCommit.slice(0, 7)}`);
      }

      const head = await this.req('git/commits/' + parent);
      const baseTree = head?.tree?.sha;
      if (!baseTree) throw new Error(`commit ${parent} carries no tree`);

      // Idempotency: if head tree already equals expectedTree, nothing to commit
      if (opts.expectedTree && head?.tree?.sha?.toLowerCase() === opts.expectedTree.toLowerCase()) {
        return { sha: parent, branch, tree: head.tree.sha, files: files.length, alreadyApplied: true };
      }

      const built = await this.req('git/trees', {
        method: 'POST',
        body: JSON.stringify({ base_tree: baseTree, tree }),
      });

      // Verification before ref movement: resulting tree SHA must match expectedTree
      if (opts.expectedTree && built.sha.toLowerCase() !== opts.expectedTree.toLowerCase()) {
        throw new Error(`Tree verification failed: GitHub created tree ${built.sha}, expected ${opts.expectedTree}`);
      }

      const commit = await this.req('git/commits', {
        method: 'POST',
        body: JSON.stringify({
          message: opts.message || `Add ${files.length} file${files.length === 1 ? '' : 's'}`,
          tree: built.sha,
          parents: [parent],
        }),
      });

      if (isNewBranch) {
        await this.req('git/refs', {
          method: 'POST',
          body: JSON.stringify({ ref: 'refs/heads/' + branch, sha: commit.sha }),
        });
        return { sha: commit.sha, branch, tree: built.sha, files: files.length, created: true };
      }

      try {
        await this.req(refPath, { method: 'PATCH', body: JSON.stringify({ sha: commit.sha }) });
        return { sha: commit.sha, branch, tree: built.sha, files: files.length };
      } catch (e) {
        // 422 is "update is not a fast forward": the branch moved. Anything
        // else, and a fourth attempt, is real.
        if (e.status !== 422 || attempt >= TRIES || opts.requireBaseCommit) throw e;
        tip = await readTip();
      }
    }
  };

  // ── Branch and pull-request creation ──────────────────────────────────────
  // The Contents API can write to a ref that exists but cannot make one, and
  // cannot open a pull request at all. Both are one POST each, and both live
  // here rather than in the boot chain because only a write path needs them.

  // The repo's default branch name, which the API knows and this client does
  // not: an empty ref means "the default" everywhere else, so anything that has
  // to NAME the branch (a PR base, a new branch's starting point) resolves it
  // here rather than guessing at 'main'.
  proto.defaultBranch = async function() {
    if (this._defaultBranch) return this._defaultBranch;
    const meta = await this.req('');
    this._defaultBranch = meta.default_branch || 'main';
    return this._defaultBranch;
  };

  // Create `branch` at the tip of `from` (the default branch when empty).
  // Returns { branch, sha, created }: an existing branch is reported rather
  // than treated as an error, since re-applying onto a branch that is already
  // there is a resume, not a collision.
  proto.createRef = async function(branch, from) {
    const base = from || await this.defaultBranch();
    const tip = await this.req(`git/ref/heads/${encodePath(base)}`);
    const sha = tip?.object?.sha;
    if (!sha) throw new Error(`could not read the tip of ${base}`);
    try {
      await this.req('git/refs', {
        method: 'POST',
        body: JSON.stringify({ ref: 'refs/heads/' + branch, sha }),
      });
      return { branch, sha, created: true };
    } catch (e) {
      // A refused name answers 422 too.
      if (e.status !== 422 || !/already exists/i.test(e.message)) throw e;
      return { branch, sha, created: false };
    }
  };

  // Open a pull request. Draft is the default: a proposal arriving as a PR is
  // for reading, and marking it ready is the reviewer's move, the same rule the
  // session conventions apply to their own PRs.
  proto.createPull = async function({ title, head, base, body, draft = true }) {
    const target = base || await this.defaultBranch();
    try {
      return await this.req('pulls', {
        method: 'POST',
        body: JSON.stringify({ title, head, base: target, body: body || '', draft }),
      });
    } catch (e) {
      // The branch has an open one: that is the answer. Every other 422, a base
      // that is not there, say, is the failure it is.
      if (e.status === 422 && /already exists/i.test(e.message)) {
        const open = await this.req(`pulls?state=open&head=${encodeURIComponent(this.repo.split('/')[0] + ':' + head)}`, GH.FRESH)
          .catch(x => window.__note?.(x, { where: 'gh-transfer.js', why: 'The open pull request of ' + head + ' is not named' }));
        const found = open?.find(p => p.head?.ref === head);
        if (found) return { ...found, created: false, alreadyExists: true };
      }
      throw e;
    }
  };
})();
