(() => {
  if (!window.GH) {
    throw new Error('gh-store.js requires window.GH (load gh-fetch.js first)');
  }

  // The encoder is gh-api.js's GH.toBase64 (text as UTF-8, or bytes). It lived
  // here until 2026-10-20, and a copy of five lines is how the tree came to
  // hold about fifteen of them; it moved down to the file every page loads.
  const utf8ToBase64 = (str) => window.GH.toBase64(str);
  const bytesToBase64 = (bytes) => window.GH.toBase64(bytes);

  // Commit already-base64 content to a path, riding out write conflicts.
  // The text and byte savers below differ only in how they reach this base64.
  //
  // The instance's ref names the branch the write lands on: reads always
  // honored it (gh.get sends ?ref=) while the PUT silently omitted `branch`
  // and landed on the default, so a GH pointed at a branch read one thing and
  // wrote another. Fixed 2026-08-08 for the stage's deposit-to-branch send;
  // an empty ref keeps the old default-branch behavior.
  //
  // The first conflict is the common case (no SHA in hand, or a stale one) and
  // recovers immediately; conflicts past that mean the branch is taking other
  // commits right now, and one immediate retry loses that race often enough to
  // surface (the registry repo takes a commit on every session Stop, and its
  // cache saves were failing against exactly that traffic). So later attempts
  // back off briefly before refetching, and the whole thing gives up after
  // PUT_TRIES rather than looping against a hot branch.
  //
  // The refetch MUST bypass the HTTP cache, and for a year it did not. GitHub
  // caches an API read for 60 seconds in the browser, so the recovery re-read
  // the very sha that had just been rejected, PUT_TRIES times, and threw. The
  // retry loop looked sound and was inert. Measured 2026-08-13; the full
  // account is on GH.FRESH in gh-api.js, which is what this passes.
  // Six rather than four, with the backoff reaching seconds rather than one, and
  // the reason is a layer below the HTTP cache: GitHub's contents API is
  // read-after-write EVENTUAL, so the recovery read can be answered by a replica
  // that has not seen the commit yet and hands back the sha that was just
  // rejected. No cache header reaches that. Patience is the only lever this file
  // has, and it is the weaker of the two: a caller that knows the sha it wrote
  // should pass it (see `opts.sha` below and lib/kits/last-write.js), which
  // needs no read at all.
  // The recovery needs ONE FACT, the blob sha, and used to buy it with the whole
  // file. Measured 2026-08-17 off the crawl's own call log: a single activity
  // refresh read `state/activity.json` eleven times for 7.2 MB, and five of
  // those reads were this recovery fetching 370 KB to look at 40 characters. The
  // parent directory's listing carries every entry's sha and none of their
  // bytes, so the same recovery costs about a kilobyte. Falls back to the file
  // read when there is no directory to list or the listing does not name it.
  // Both reads name gh.ref, the branch the PUT targets. A client whose caller
  // named no ref reads where the page's selection points (gh-api.js,
  // readRef), and a sha from a preview branch is the wrong answer for a write
  // that lands on this one.
  async function currentSha(gh, path) {
    const cut = path.lastIndexOf('/');
    if (cut > 0) {
      try {
        const rows = await gh.ls(path.slice(0, cut), { ...window.GH.FRESH, ref: gh.ref });
        const hit = (rows || []).find(r => r.name === path.slice(cut + 1));
        if (hit && hit.sha) return hit.sha;
      } catch (e) { if (e?.status === 404) return null; }
    }
    const cur = await gh.get(path, { ...window.GH.FRESH, ref: gh.ref }).catch(ge => { if (ge?.status === 404) return null; throw ge; });
    return cur ? cur.sha : null;
  }

  // The blob sha of a file that holds this content, '' where it holds another or
  // cannot be read, and then the save's own failure is what the caller hears.
  async function holds(gh, path, content) {
    try { const f = await gh.bytes(path, { ...window.GH.FRESH, ref: gh.ref }); return bytesToBase64(f.bytes) === content ? f.sha : ''; }
    catch (e) { window.__note?.(e, { where: 'gh-store.js', why: 'Whether ' + path + ' was saved could not be checked' }); return ''; }
  }

  const PUT_TRIES = 6;
  // The text kits/last-write.js is given to hold, null for one longer than any
  // file a page draws (state/activity.json, 2.9 million characters).
  const told = (text) => text.length < 4e6 ? text : null;
  async function putContent(gh, path, content, message, opts = {}) {
    const msg = message || `update ${path}`;
    // The text a view drew may be the device's kept copy, so an edit of a file
    // this page draws from one is saved only under the sha a fresh read gave
    // (kits/kept-files.js gives none), and never over a newer version.
    if (!opts.strict && window.KeptFiles?.shows(gh.repo, path)) throw new Error('Not saved: ' + path + ' is drawn here from a kept copy. Read it with GH.FRESH and save with { sha, strict: true }.');
    // Kept by path for one repository and ref: a client pointed elsewhere starts again.
    const at = gh.repo + '@' + (gh.ref || '');
    if (gh._shasAt && gh._shasAt !== at) gh._shas = {};
    gh._shasAt = at; gh._shas ||= {};
    // An explicit sha wins over anything cached: the caller passing one is
    // telling this function the answer a read would only guess at.
    // A strict caller passing none read that there is no such file.
    if (opts.sha) gh._shas[path] = opts.sha; else if (opts.strict) delete gh._shas[path];
    let was = null;
    const put = () => {
      const body = { message: msg, content };
      if (was = gh._shas[path] || null) body.sha = was;
      if (gh.ref) body.branch = gh.ref;
      return gh.req('contents/' + window.GH.path(path), { method: 'PUT', body: JSON.stringify(body) });
    };
    const saved = (res) => {
      gh._shas[path] = res.content.sha;
      window.LastWrite?.wrote(gh.repo, path, { was, sha: res.content.sha, text: opts.text }, gh.ref);
      return res;
    };
    for (let attempt = 1; ; attempt++) {
      try { return saved(await put()); }
      catch (e) {
        // No status: GitHub's answer never came, and the save may have landed.
        // It did if the file now holds what was sent.
        if (!e?.status) {
          const sha = await holds(gh, path, content);
          if (sha) return saved({ content: { sha, path } });
        }
        // 409 = write race (stale SHA, or the branch advanced mid-commit).
        // 422 = file exists but no SHA in body. Both recover the same way:
        // refetch the current SHA and put again.
        //
        // EXCEPT FOR A STRICT CALLER, whose content is an edit of the version it
        // read. For that caller a newer sha may be someone else's work, and
        // putting again under it would replace that work with no sign anything
        // happened. So the conflict goes back to the caller, which can merge or
        // show both (kits/md-edit.js does). A cache that merely tracks a file,
        // the case this retry was built for, leaves `strict` off.
        if (opts.strict && (e.status === 409 || e.status === 422)) throw e;
        if ((e.status !== 409 && e.status !== 422) || attempt >= PUT_TRIES) throw e;
        if (attempt > 1) await new Promise(r => setTimeout(r, 400 * attempt * attempt + Math.random() * 250));
        // A 404 here means the file vanished under us (deleted concurrently);
        // clearing the cached SHA lets the next put recreate it.
        const cur = await currentSha(gh, path);
        if (cur) gh._shas[path] = cur; else delete gh._shas[path];
      }
    }
  }

  // Text (or JSON.stringify'd) content. Unchanged interface.
  // `opts.sha` is for a caller that already knows the file's current blob sha,
  // typically because it wrote it (lib/kits/last-write.js). It skips the guess a
  // read would make and is the only thing that helps when the API's own read is
  // lagging behind its own write. `opts.strict` turns a conflict into a throw
  // rather than a retry over the newer version (see putContent).
  window.GH.prototype.save = function(path, value, message, opts = {}) {
    const text = typeof value === 'string' ? value : JSON.stringify(value, null, 2);
    return putContent(this, path, utf8ToBase64(text), message, { ...opts, text: told(text) });
  };

  // SAVE A WHOLE FILE THAT OTHERS ALSO WRITE. `read()` gives the file as it is
  // now, null for none, and `make(held)` the new text from what it gave, or null
  // for nothing to save. Another write in between refuses the save, and then both
  // run again, so no save goes over a version it was not made from, and a read
  // that fails ends it with nothing saved. `message` may be a function, read once
  // `make` has run. Resolves to { held, text, sha }, `text` null where nothing
  // was saved.
  const FOLD_TRIES = 6;
  window.GH.prototype.fold = async function(path, read, make, message) {
    for (let attempt = 1; ; attempt++) {
      const held = await read(), text = make(held);
      if (text == null) return { held, text: null, sha: held?.sha || '' };
      try {
        const res = await putContent(this, path, utf8ToBase64(text), typeof message === 'function' ? message() : message, { sha: held?.sha, strict: true, text: told(text) });
        return { held, text, sha: res.content.sha };
      } catch (e) {
        if ((e?.status !== 409 && e?.status !== 422) || attempt >= FOLD_TRIES) throw e;
        await new Promise(r => setTimeout(r, 300 * attempt * attempt + Math.random() * 250));
      }
    }
  };

  // ADD TO A FILE THAT OTHERS ALSO ADD TO, a log of JSON lines above all.
  // `make(text)` gives the whole new text from the file's own ('' for none).
  // Resolves to the new text.
  window.GH.prototype.append = async function(path, make, message) {
    if (!window.LastWrite && window.gh?.load) await window.gh.load('kits/last-write.js').catch(() => {});
    // An answer that lags behind this page's last write gives way to it.
    const read = async () => {
      const f = await window.GH.found(this.get(path, { ...window.GH.FRESH, ref: this.ref }));
      const mine = window.LastWrite?.ours(this.repo, path, f?.sha, this.ref);
      return mine?.text != null ? mine : f;
    };
    return (await window.GH.prototype.fold.call(this, path, read, (f) => make(f?.text || ''), message)).text;
  };

  // Raw bytes (Uint8Array/ArrayBuffer): the binary-safe sibling of save(), for
  // committing a dropped file whose bytes must survive untouched (an image, a
  // zip). Text through here would work too, but save() is the clearer path.
  window.GH.prototype.saveBytes = function(path, bytes, message) {
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    return putContent(this, path, bytesToBase64(u8), message);
  };

  // Remove a file. The contents API requires the blob's current sha on a
  // delete, and unlike a put there is no create-if-absent to fall back on, so
  // this reads the sha first rather than trusting the cache the savers keep:
  // a stale one fails the whole call, where a put recovers by retrying. That
  // makes the HTTP cache costlier here than anywhere else (no retry stands
  // behind it), so the read is FRESH: deleting a file that was written in the
  // last minute would otherwise fail on a sha the browser never re-requested.
  // Deleting what is not there is not an error, since the caller's intent (the
  // path should not exist) is already satisfied. `opts.sha` is for a caller that
  // decided on the version it read: a newer one is then a conflict (409).
  window.GH.prototype.del = async function(path, message, opts = {}) {
    let sha = opts.sha || null;
    if (!sha) try {
      const meta = await this.req('contents/' + window.GH.path(path) + (this.ref ? '?ref=' + encodeURIComponent(this.ref) : ''), window.GH.FRESH);
      sha = Array.isArray(meta) ? null : meta.sha;
    } catch (e) {
      if (e?.status === 404) return { deleted: false, reason: 'absent' };
      throw e;
    }
    if (!sha) throw new Error('not a file: ' + path);
    // The branch the sha was read at, which is the branch the delete must
    // name: without it the API deletes on the default branch, with a sha from
    // another (a mismatch nothing called into until 2026-09-29).
    const body = { message: message || 'delete ' + path, sha };
    if (this.ref) body.branch = this.ref;
    await this.req('contents/' + window.GH.path(path), { method: 'DELETE', body: JSON.stringify(body) });
    if (this._shas) delete this._shas[path];
    window.LastWrite?.wrote(this.repo, path, { was: sha }, this.ref);
    return { deleted: true };
  };
})();
