// kits/fab-newer.js: where a view off the default branch stands (window.FabNewer).
// The commits its branch has made since the one on screen, which the launcher's
// badge counts, and how far that branch is from the default one, which the
// sidebar's ref bar draws.
//
// A part of the launcher (alpineComponents/fab.js, FAB_KITS, which says when it
// loads): these members become the launcher's own, so `this` is the launcher.
// Its markup runs on a page that booted the hub (lib/entry.js), whose theme
// registration makes daisyUI's colours resolve in any utility family.

window.FabNewer = {
  // Read as the kit joins, when the view moves to another ref, and as the tab comes
  // back into view, which is when a reader expects a reload to show new work.
  joined() {
    this.checkNewer(); this.checkLine();
    this._newerSeen = () => { if (document.visibilityState === 'visible') this.checkNewer(true); };
    document.addEventListener('visibilitychange', this._newerSeen);
  },
  left() { document.removeEventListener('visibilitychange', this._newerSeen); },
  subjectChanged({ repo, ref }) { if (repo || ref) { this.checkNewer(); this.checkLine(); } },
  seats: () => ({ newer: `
          <!-- NEWER ON THE BRANCH: the commit on screen is behind the branch
               it came from (checkNewer). Its own corner and its own colour,
               for the token badge's reason: warning is the view's channel
               and the top-right corner is the credential's. The two never
               show together, since the check needs a token.

               A TAP TARGET: the badge is what says new work exists, so it
               is also the way to it. Its hit area runs past its
               drawn edge (the ::before inset), since a 24px dot on a
               draggable button is a hard thing to hit with a thumb, and its
               pointer events are stopped so a tap neither drags the
               launcher nor toggles the drawer. A sibling of the disc rather
               than inside it, since a button inside role="button" is a
               control inside a control; the drag wrapper is fixed, so it
               places this at the disc's corner and carries it on a drag. -->
          <template x-if="newerCheckedAt &amp;&amp; refPinned">
            <span class="sr-only" aria-hidden="true" data-fab-newer-tick
                  x-init="everyTick($el, 5000, () => _newerTickRun())"></span>
          </template>
          <button type="button" x-show="newer &amp;&amp; !docked" x-cloak
                  @pointerdown.stop @pointerup.stop @click.stop="goNewer()"
                  class="absolute -bottom-1.5 -right-1.5 h-6 min-w-6 px-1 rounded-full bg-info text-info-content flex items-center justify-center gap-0.5 shadow ring-2 ring-[var(--color-base-100)] text-[11px] font-semibold leading-none before:absolute before:-inset-2 before:content-['']"
                  data-fab-newer
                  :aria-label="newer ? ('Show the latest version: ' + newerCount) : ''"
                  :data-title-tip="newer ? newerCount : null">
            <i class="ph ph-arrow-clockwise text-[11px]"></i><span x-text="newer ? newer.ahead : ''"></span>
          </button>` }),
  members() {
    return {
      // THE BRANCH HAS MOVED PAST THIS COMMIT: { branch, ahead, sha, target } while
      // the commit on screen is behind the branch it came from, else null. A
      // render link pins one commit, so a reload keeps showing it after the
      // session behind it pushes again; the launcher's badge says so, and a
      // tap on it (or the ref bar's row) redraws at the branch's latest commit.
      newer: null,
      // Where the ref on screen stands (see refPinned and its neighbours):
      // `pin` for a commit, against the branch its link named; `line` for a
      // branch, against the default branch.
      pin: null,
      line: null,
      _newerKey: '',
      _newerBusy: '',
      _newerAt: 0,
      // THE PIN'S FRESHNESS: when checkNewer last read the branch, shown on the
      // ref bar's pin row as "checked N ago", and a recheck every NEWER_EVERY
      // while the tab is visible and the view is pinned, so the line counts from
      // a check that is never more than that old. The tick (data-fab-newer-tick)
      // is every five seconds, as the floor panel's clock ticks (everyTick), and
      // is drawn only once a check has read the branch.
      newerCheckedAt: 0,
      newerNow: 0,
      NEWER_EVERY: 120000,
      // How far the branch has moved past the commit on screen.
      //
      // Only for a commit on screen: an address naming a branch already
      // follows its tip. The branch is the one a pinned link named, else the
      // head of an OPEN pull request holding the commit (GitHub's
      // commits/<sha>/pulls), which covers commit-only links handed over
      // before links named one; a merged or closed PR offers nothing, since
      // its branch is not where new work goes. The count is
      // compare/<sha>...<branch>, ahead_by.
      //
      // NOT WITHOUT A TOKEN: the anonymous limit is 60 calls an hour across
      // the whole browser, and this is a hint rather than a read the page
      // needs. `fresh` (a return to the tab) skips the one-minute read cache,
      // and a second return inside 30 seconds is not asked again.
      async checkNewer(fresh) {
        const repo = this.repo || this._pageRepo(), sha = this.previewRef || '';
        const key = repo + '@' + this.subjectBranch + '@' + sha;
        if (key !== this._newerKey) { this.newer = null; this.pin = null; this._newerKey = key; this._newerAt = 0; this.newerCheckedAt = 0; }
        if (!repo || this.subjectLocal || !/^[0-9a-f]{7,40}$/.test(sha) || !this.hasToken || !window.GH) return;
        if (this._newerBusy === key || (fresh && Date.now() - this._newerAt < 30000)) return;
        this._newerBusy = key;
        try {
          await window.GH.job('Launcher: newer versions', fresh ? 'timer' : 'arrival', async () => {
            const gh = new window.GH({ repo, token: this._savedToken() });
            const opts = Object.assign({ quiet: true }, fresh ? window.GH.FRESH : {});
            let branch = this.subjectBranch || this._pageBranch();
            if (!branch) {
              const prs = await gh.req('commits/' + sha + '/pulls', opts);
              const open = (Array.isArray(prs) ? prs : []).find(p =>
                p && p.state === 'open' && p.head && p.head.repo && p.head.repo.full_name === repo);
              branch = open ? open.head.ref : '';
            }
            if (!branch || this._newerKey !== key) return;
            const c = await gh.req('compare/' + sha + '...' + window.RepoAddress.github.enc(branch), opts);
            if (this._newerKey !== key) return;
            const ahead = (c && c.ahead_by) || 0, commits = (c && c.commits) || [];
            this.pin = { branch, newer: ahead, gone: ((c && c.behind_by) || 0) > 0 };
            this.newerCheckedAt = this.newerNow = Date.now();
            this.checkLine();
            // Pinned the way links are, from the compare when it listed every
            // commit (it lists up to 250); past that, the branch name, which
            // reads the tip too.
            const tip = ahead && commits.length === ahead ? commits[ahead - 1].sha.slice(0, 12) : '';
            this.newer = ahead ? { branch, ahead, sha: tip, target: tip ? branch + '@' + tip : branch } : null;
          });
        } catch (e) {
          // The count last read stays: a failed recheck says nothing of the branch.
          window.__note?.(e, { where: 'kits/fab-newer.js', why: 'Newer versions of ' + repo + ' are not counted' });
        } finally {
          if (this._newerBusy === key) this._newerBusy = '';
          this._newerAt = Date.now();
        }
      },
      _newerTickRun() {
        if (!this.newerCheckedAt) return;
        this.newerNow = Date.now();
        if (document.visibilityState === 'visible' && this.refPinned
            && this.newerNow - this.newerCheckedAt >= this.NEWER_EVERY) this.checkNewer(true);
      },
      get newerChecked() {
        if (!this.newerCheckedAt) return '';
        const s = Math.max(0, Math.floor((this.newerNow - this.newerCheckedAt) / 1000));
        return 'checked ' + (s < 10 ? 'just now' : s < 60 ? Math.floor(s / 5) * 5 + 's ago' : Math.floor(s / 60) + 'm ago');
      },
      // The badge's tip: the count and nothing else.
      get newerCount() {
        const n = (this.newer && this.newer.ahead) || 0;
        return window.plural(n, 'newer version');
      },
      // ── Where the ref on screen stands ─────────────────────────────────
      //
      // TWO THINGS ABOUT A REF. Its LINE, the branch it belongs to: main, a session branch, or, for a commit, the branch its
      // link named. And whether it is LIVE, a branch name that follows new
      // commits, or PINNED, a commit that never changes. The bar draws the line
      // as a row with ↑ and ↓ against the default branch, as the branch list
      // draws them, and a pin as a row under it with ↓ against the line's latest.
      get refPinned() { return /^[0-9a-f]{7,40}$/i.test(this.viewingRef || ''); },
      get refLine() {
        return this.refPinned ? (this.subjectBranch || (this.pin && this.pin.branch) || this._pageBranch() || '') : this.viewingRef;
      },
      // A top-level toss stamps the page's pinned branch as __refBranch (the
      // frame's subject carries it as `branch`); only for this page's own ref.
      _pageBranch() {
        try { return (!this.viaToss && (window.__refBranch || (this._topAddress() || {}).branch)) || ''; } catch { return ''; }
      },
      // Its repo too, which a top-level page's drawer otherwise lacks, so the
      // standing checks have somewhere to ask.
      _pageRepo() {
        try { return (!this.viaToss && (window.__refRepo || (this._topAddress() || {}).repo)) || ''; } catch { return ''; }
      },
      // The line against the default branch, once per line, with a token, the
      // way checkNewer is gated. A pin's line can arrive late, from the PR
      // checkNewer finds, so checkNewer asks again once it knows.
      async checkLine() {
        const repo = this.repo || this._pageRepo(), ref = this.refLine || '', base = this.defaultBranch || 'main';
        const key = repo + '@' + ref;
        if (key !== this._lineKey) { this.line = null; this._lineKey = key; }
        if (!repo || !ref || this.subjectLocal || ref === base || !this.hasToken || !window.GH) return;
        if (this._lineBusy === key || this.line) return;
        this._lineBusy = key;
        try {
          const gh = new window.GH({ repo, token: this._savedToken() }), { enc } = window.RepoAddress.github;
          const c = await window.GH.job('Launcher: where the branch stands', 'arrival', () => gh.req('compare/' + enc(base) + '...' + enc(ref), { quiet: true }));
          if (this._lineKey === key) this.line = { ahead: (c && c.ahead_by) || 0, behind: (c && c.behind_by) || 0 };
        } catch (e) { window.__note?.(e, { where: 'kits/fab-newer.js', why: 'How far ' + ref + ' has moved from ' + base + ' is not shown' }); }
        finally { if (this._lineBusy === key) this._lineBusy = ''; }
      },
    };
  },
};
