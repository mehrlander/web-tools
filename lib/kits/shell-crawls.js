// kits/shell-crawls.js: the crawls behind the registry's stored copies
// (window.ShellCrawls): every repository's manifest (state/configs.json), and, on a
// Refresh, the estate's commits and branches (state/activity.json), its file names
// (state/files.json) and its session records (state/sessions.json).
//
// An arrival's check calls one unforced and gets { skipped } where Actions or the daemon
// keeps the file; a Refresh forces it, with a progress bar and a toast. What each crawl
// reads, and how its file is built, is a kit's of its own (repo-config-cache.js,
// activity-crawl.js, file-index.js, sessions-crawl.js): here are the reads' order, the
// one save and what is said of it.
//
// A part of the shell (app/index.html, SHELL_PARTS, which says when it opens): its
// members become the shell's own, so `this` is the shell.
window.ShellCrawls = {
  members() {
    return {
      // Read every manifest now, which draws what it saves, then tell the views.
      async refreshConfigs(){
        if (this.configRefreshing || !this.hasToken()) return;
        this.configRefreshing = true;
        this.openCrawl('configs', 'Reading configs', 'repos');
        try {
          this.noteCheck('configs', await window.GH.job('Refresh repo configs', 'tap', () => this.refreshConfigCache(true)));
          document.dispatchEvent(new CustomEvent('web-tools:configs-refreshed'));
        } finally { this.configRefreshing = false; this.closeCrawl('configs'); }
      },

      // ── Repo configs: state/configs.json ──────────────────────────────────────
      // Each account repository's .web-tools.json with its alignment grade and a short
      // history (kits/repo-config-cache.js). Only a browser runs this crawl, so an
      // arrival runs it too: one listing of the account says which repositories were
      // pushed since this browser last read them, and the others are left alone. It
      // commits only what changed. The floor keeps two views opened in one breath from
      // running it twice.
      //
      // It reads main, whatever ref the reader is browsing. Gives { committed,
      // changed, checked, failed } when it ran, { skipped, reason } when it did not
      // and { error } when it stopped.
      CRAWL_FLOOR_MS: 60 * 1000,
      _configMarkKey: 'wt:configWatermarks',   // each repository's pushed_at when this browser last read it
      _marks(key){
        try { const m = JSON.parse(localStorage.getItem(key) || '{}'); return m && typeof m === 'object' ? m : {}; }
        catch { return {}; }
      },
      stampCheck(key){ try { localStorage.setItem(this.CHECKED_AT[key], String(Date.now())); } catch {} },
      async refreshConfigCache(force){
        if (!this.hasToken() || !window.RepoConfigCache) return { skipped: true };
        // One at a time: a second call joins the crawl under way. A forced one waits
        // out an unforced one and then goes, since that one may have read a manifest
        // before it was saved.
        const running = this._configCrawl;
        if (running && (!force || running.forced)) return running;
        if (running) { await running; return this.refreshConfigCache(true); }
        const crawl = this._crawlConfigs(force).catch((e) => this.crawlFailed('config cache refresh', e))
          .finally(() => { this._configCrawl = null; });
        crawl.forced = !!force;
        return this._configCrawl = crawl;
      },
      async _crawlConfigs(force){
        const R = window.RepoConfigCache, reg = this.registry(), t0 = Date.now();
        if (!force && t0 - this.checkStamp('configs') < this.CRAWL_FLOOR_MS) return { skipped: true };
        let repos, pushedAt = new Map();
        try {
          const all = await new window.GH({ token: window.TOKEN }).repos();
          repos = all.map(r => r.full_name);
          pushedAt = new Map(all.map(r => [r.full_name, r.pushed_at || '']));
        } catch (e) {
          window.__note?.(e, { where: 'kits/shell-crawls.js', why: 'The config crawl reads the repositories it knows and finds no new one' });
          repos = this.estateRepos.map(r => r.repo);
        }
        if (!repos.length) return { skipped: true, reason: 'no repos to read' };

        // Left alone: not pushed since the mark, with a stored entry to keep. A push
        // time the listing did not give is not one.
        const { doc: stored } = await window.GH.found(window.StateFiles.read(reg, R.CACHE_PATH, { fresh: force }), {});
        const kept = stored?.repos || {}, marks = this._marks(this._configMarkKey);
        const due = repos.filter(r => force || !kept[r] || !pushedAt.get(r) || marks[r] !== pushedAt.get(r));
        let done = repos.length - due.length;
        const tick = () => this.tickCrawl('configs', { total: repos.length, done, active: [] });
        tick();
        const { got, unread } = await window.GH.readEach(due, async (repo) => {
          try { return [repo, await this._readManifest(repo)]; } finally { done++; tick(); }
        }, { where: 'kits/shell-crawls.js', what: 'manifest of' });
        // Marked only when read, so a repository that failed is read again next time.
        for (const [repo] of got) marks[repo] = pushedAt.get(repo);
        try { localStorage.setItem(this._configMarkKey, JSON.stringify(Object.fromEntries(repos.filter(r => marks[r]).map(r => [r, marks[r]])))); } catch {}

        // Folded onto the file as it is now, not as it was before the reads. Every
        // repository it already holds is carried, seen by this token or not. A pass
        // that finds nothing new to the copy above has nothing to save.
        let changed;
        const fold = (prev) => {
          const next = R.buildCache(prev, Object.fromEntries(got), new Date().toISOString(), R.HISTORY_CAP, Object.keys(prev?.repos || {}));
          changed = R.changedRepos(prev, next).length;
          if (!changed) return null;
          next.runs = this.runRecord(prev, t0, { checked: repos.length, changed, skipped: repos.length - due.length, failed: unread.length });
          return next;
        };
        const saved = !!fold(stored || null) && (await this.saveFold(reg, R.CACHE_PATH, fold, 'Update config cache (state/configs.json)')).saved;
        this.stampCheck('configs');
        if (saved) await this.drawSaved('configs');
        return { committed: saved, changed, checked: repos.length, failed: unread.length };
      },
      // One repository's manifest and its alignment grade. A file that is not there is
      // none; a read that failed, or a manifest that is not JSON, throws, and the
      // stored entry stands.
      async _readManifest(repo){
        const gh = new window.GH({ token: window.TOKEN, repo, ref: 'main' }), P = window.PortableAlign;
        const [manifest, settingsText, claudeMd] = await Promise.all(['.web-tools.json', ...(P ? ['.claude/settings.json', 'CLAUDE.md'] : [])]
          .map(async (path) => (await window.GH.found(gh.get(path)))?.text ?? null));
        const parsed = manifest ? JSON.parse(manifest) : null;
        const config = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
        const entry = { config, configName: config && '.web-tools.json' };
        if (!P) return entry;
        let settings = null;
        try { settings = JSON.parse(settingsText); } catch { /* not JSON, so Claude Code reads none of it either */ }
        const role = repo === (P.HUB || 'mehrlander/web-tools') ? 'hub' : repo === this.REGISTRY_REPO ? 'registry' : null;
        entry.align = P.assess({ repo, role, settings, claudeMd, config });
        entry.align.scope = typeof config?.scope === 'string' ? config.scope : '';
        // The skills the repository keeps itself: the plugin's are never committed.
        entry.align.skills = Array.isArray(config?.skills) ? config.skills : [];
        return entry;
      },

      // ── Activity: state/activity.json ─────────────────────────────────────────
      // Each estate repository's commits, pull requests and branches with their
      // verdicts (kits/repo-activity-cache.js). Actions keeps the file, on every push
      // and hourly (activity-cache.yml, node/activity-crawl.mjs), so an arrival reads
      // what it committed and only Refresh crawls here. One repository's pass, and what
      // it may spend, is kits/activity-crawl.js, which both run.
      ACTIVITY_REPO_POOL: 2,   // repositories crawled at once; each has its own scan pool
      async refreshActivityCache(force){
        if (!this.hasToken() || !window.RepoActivityCache || !window.BranchStatus) return { skipped: true };
        if (this._activityCrawl) return this._activityCrawl;
        // Stamped, since the caller confirms the committed copy (confirmCache).
        if (!force) { this.stampCheck('activity'); return { skipped: true, reason: 'Actions keeps this cache; an arrival reads it' }; }
        this._activityCrawl = this._crawlActivity().catch((e) => this.crawlFailed('activity cache refresh', e));
        try { return await this._activityCrawl; } finally { this._activityCrawl = null; }
      },
      async _crawlActivity(){
        const A = window.RepoActivityCache, reg = this.registry(), t0 = Date.now(), now = Date.now();
        // The estate, from the config cache, each with the manifest that declares its
        // checks. A repository hidden from the dashboard is not crawled.
        const configs = (await window.GH.found(window.StateFiles.read(reg, this.cachePath('configs')), {})).doc?.repos || {};
        const hidden = this.resolveHidden(configs[this.REGISTRY_REPO]?.config);
        const members = Object.keys(configs).filter(r => configs[r]?.config?.estate === true && !hidden.has(r));
        if (!members.length) return { skipped: true, reason: 'no estate members in the config cache yet' };
        // Push time and default branch, from one listing. Without it every branch is
        // scanned and main is taken for the default.
        const metaOf = new Map((await new window.GH({ token: window.TOKEN }).repos()
          .catch(e => { window.__note?.(e, { where: 'kits/shell-crawls.js', why: 'The activity crawl takes main for every default branch' }); return []; })).map(r => [r.full_name, r]));
        let prev = (await this.readForFold(reg, A.CACHE_PATH))?.doc || null;

        const fetched = {}, failed = [], active = [], queue = [...members];
        let done = 0;
        const tick = () => this.tickCrawl('activity', { total: members.length, done, active });
        tick();
        const worker = async () => {
          for (let repo; (repo = queue.shift());) {
            active.push(repo); tick();
            try {
              const meta = metaOf.get(repo), deep = window.ActivityCrawl.needsScan(prev?.repos?.[repo], meta?.pushed_at || '');
              fetched[repo] = await window.ActivityCrawl.crawlRepo(repo, meta, now, {
                makeGH: (r, ref) => new window.GH({ token: window.TOKEN, repo: r, ref }),
                B: window.BranchStatus, checks: window.RepoChecks, cfg: configs[repo].config, deep, prev });
              // Its branches did not read, so it keeps the stored ones, or lists them with no dates.
              if ((deep && fetched[repo]?.partial) || fetched[repo]?.undated) failed.push(repo);
            } catch (e) { this.crawlMissed(failed, repo, e); }
            active.splice(active.indexOf(repo), 1); done++; tick();
          }
        };
        await Promise.all(Array.from({ length: this.ACTIVITY_REPO_POOL }, worker));

        // Folded onto the file as it is now, not as it was before the reads. One that
        // failed keeps its entry, since `members` says who is carried.
        let next, changed;
        const { saved } = await this.saveFold(reg, A.CACHE_PATH, (held) => {
          prev = held;
          next = A.buildCache(prev, fetched, new Date(now).toISOString(), A.COMMIT_CAP, members);
          changed = A.changedRepos(prev, next);
          if (!changed.length) return null;
          next.runs = this.runRecord(prev, t0, { checked: members.length, changed: changed.length, failed: failed.length, pass: 'scan' });
          return next;
        }, 'Update activity cache (state/activity.json)');
        this.stampCheck('activity');
        if (saved) await this.drawSaved('activity');
        // The file a repository, for a reader of one (RepoActivityCache.saveShards).
        try {
          if (!reg.commitFiles) await window.gh?.load?.('gh-transfer.js');
          if (A.saveShards && reg.commitFiles) await A.saveShards(reg, prev, next);
        } catch (e) { this.crawlMissed([], 'activity by repository', e); }
        // Changed or not: this index has a mark of its own, each repository's tip.
        await this._crawlFiles(members, next).catch(e => this.crawlMissed([], 'the file index', e));
        return { total: members.length, changed, failed, committed: saved };
      },

      // ── File names: state/files.json (kits/file-index.js) ─────────────────────
      // One tree read for each repository whose newest commit moved, by the activity
      // just read; every other entry carries.
      async _crawlFiles(members, act){
        const F = window.FileIndex;
        if (!F || !members?.length) return null;
        const t0 = Date.now(), reg = this.registry();
        const before = (await this.readForFold(reg, F.CACHE_PATH))?.doc || null, fetched = {}, failed = [], queue = [...members];
        let calls = 0;
        const worker = async () => {
          for (let repo; (repo = queue.shift());) {
            // State writes are left out, or the file index's own commit would read
            // as a change to the registry on the next pass (repo-activity-cache.js).
            const commits = act?.repos?.[repo]?.recentCommits;
            const head = window.RepoActivityCache?.contentHead?.(commits) || commits?.[0]?.sha || '';
            try {
              const e = await F.crawlRepo(repo, head, { makeGH: (r) => new window.GH({ token: window.TOKEN, repo: r }), prev: before?.repos?.[repo] || null });
              if (e) { fetched[repo] = e; calls += e.carried ? 0 : (e.calls || 0); }
            } catch (e) { this.crawlMissed(failed, repo, e); }
          }
        };
        await Promise.all(Array.from({ length: this.ACTIVITY_REPO_POOL }, worker));
        let changed;
        const { doc, saved } = await this.saveFold(reg, F.CACHE_PATH, (prev) => {
          const next = F.buildIndex(prev, fetched, members, new Date().toISOString());
          changed = F.changedRepos(prev, next);
          if (!changed.length) return null;
          next.runs = this.runRecord(prev, t0, { checked: members.length, changed: changed.length, failed: failed.length, calls });
          return next;
        }, 'Update file index (state/files.json)', F.serialize);
        if (saved) window.EstateSearch?.setFileIndex?.(doc);
        return { changed, failed, doc };
      },
      // ── Sessions: state/sessions.json ─────────────────────────────────────────
      // The registry's session records, a row each. The Gemini daemon and Actions keep
      // the file from a local clone (node/sessions-crawl.mjs), so an arrival reads what
      // they committed and only Refresh crawls here: standing sessions rewrite their
      // records all day, and reading each again is hundreds of megabytes, enough to
      // crash Safari on a phone. The crawl and its budget are kits/sessions-crawl.js.
      async refreshSessionsCache(force){
        if (!this.hasToken() || !window.RepoSessionsCache) return { skipped: true };
        if (this._sessionsCrawl) return this._sessionsCrawl;
        if (!force) { this.stampCheck('sessions'); return { skipped: true, reason: 'the daemon keeps this cache; an arrival reads it' }; }
        this._sessionsCrawl = this._crawlSessions().catch((e) => this.crawlFailed('sessions cache refresh', e));
        try { return await this._sessionsCrawl; } finally { this._sessionsCrawl = null; }
      },
      async _crawlSessions(){
        const S = window.RepoSessionsCache, C = window.SessionsCrawl, reg = this.registry();
        const listing = await C.listRecords(reg, S);
        if (!listing.length) return { skipped: true, reason: 'no session records in the registry' };
        this.stampCheck('sessions');
        const r = await C.fold({
          reg, S, listing, runs: window.CrawlRuns,
          readFold: (path) => this.readForFold(reg, path),
          saveFold: (path, make, message) => this.saveFold(reg, path, make, message),
          // The export store at the page's selection, where the link names one.
          readTitles: () => window.SessionsCrawl.readTitles(new window.GH({ token: window.TOKEN, repo: S.TITLES_REPO }), S),
          loadIndex: async () => {
            if (!window.SessionIndex) await window.gh.load('kits/session-index.js');
            return window.SessionIndex;
          },
          tick: (patch) => this.tickCrawl('sessions', patch),
          onFailure: ({ phase, error, path }) => window.__note?.(error, { where: 'the sessions crawl', why: (path || 'Its ' + phase) + ' waits for the next pass' }),
        });
        if (r.committed) await this.drawSaved('sessions');
        return r;
      },

      // ── Refresh: branches, sessions, or both ──────────────────────────────────
      // A crawl a tap asked for: its busy flag and progress bar while it runs, then the
      // pill's record, the word that it has run, and one toast.
      // Together, sessions go first: both commit to the registry's main, and two saves
      // at once refuse each other.
      CRAWLS: {
        activity: { run: 'refreshActivityCache', busy: 'activityRefreshing', job: 'Refresh branches', verb: 'Refreshing activity', unit: 'repos' },
        sessions: { run: 'refreshSessionsCache', busy: 'sessionsRefreshing', job: 'Refresh sessions', verb: 'Listing records', unit: 'records' },
      },
      async refreshActivity(){ await this.refreshCrawls(['activity']); },
      async refreshSessions(){ await this.refreshCrawls(['sessions']); },
      async refreshActivityGroup(){
        if (this.activityGroupRefreshing) return;
        this.activityGroupRefreshing = true;
        try { await this.refreshCrawls(['sessions', 'activity']); } finally { this.activityGroupRefreshing = false; }
      },
      async refreshCrawls(keys){
        if (!this.hasToken()) return;
        const got = {};
        for (const key of keys) {
          const c = this.CRAWLS[key];
          if (this[c.busy]) continue;
          this[c.busy] = true;
          this.openCrawl(key, c.verb, c.unit);
          try { got[key] = await window.GH.job(c.job, 'tap', () => this[c.run](true)); }
          finally { this[c.busy] = false; this.closeCrawl(key); }
          this.noteCheck(key, got[key]);
          document.dispatchEvent(new CustomEvent('web-tools:' + key + '-refreshed'));
        }
        this.reportRefresh(got);
      },
      // What a Refresh did, in one line. Both units are named where both ran: a failure
      // of one never hides behind the other, and a crawl that did not run is not one
      // that found nothing.
      reportRefresh({ activity: a, sessions: s }){
        const toast = Alpine.store('toast');
        if (!toast || (!a && !s)) return;
        const name = a ? 'Activity' : 'Sessions', both = !!(a && s);
        const sep = both ? ' · ' : ': ', of = (field) => [['branches', a], ['sessions', s]].filter(([, r]) => r?.[field])
          .map(([half, r]) => [both && half, field === 'error' ? r.error : r.reason].filter(Boolean).join(': ')).join(' · ');
        const tail = (a?.failed?.length ? ' · ' + window.plural(a.failed.length, 'repo') + ' failed, see console' : '')
          + (s?.deferred ? ' · ' + window.plural(s.deferred, 'record') + ' deferred to the next pass' : '');
        const warn = a?.failed?.length ? 'alert-warning' : '';
        if (a?.error || s?.error) return toast('warning', name + ' refresh failed' + sep + of('error'), 'alert-error', 6000);
        const did = [a?.changed?.length && window.plural(a.changed.length, 'repo') + ' changed', s?.committed && window.plural(s.read || 0, 'record') + ' read'].filter(Boolean);
        if (did.length) return toast('arrows-clockwise', name + ' refreshed · ' + did.join(' · ') + tail, warn || 'alert-success', 4000);
        if (a?.skipped || s?.skipped) { if (of('skipped')) toast('warning', name + ' refresh skipped' + sep + of('skipped'), 'alert-warning', 4000); return; }
        const looked = [a && window.plural(a.total || 0, 'repo') + ' checked', s && window.plural(s.total || 0, 'record') + (both ? ' checked' : ' on file')].filter(Boolean);
        toast('check', 'No ' + (a ? 'activity changes' : 'new sessions') + ' · ' + looked.join(', ') + tail, warn || 'alert-info', 3000);
      },

      // ── What the crawls share ─────────────────────────────────────────────────
      // A progress slot opens at the tap and closes with the run; a tick into a closed
      // one does nothing, so an arrival's check draws no bar. Each reassigns the whole
      // object, which every reader sees in one step. `calls0` is the page's call count
      // as the run began, for the call log.
      openCrawl(key, verb, unit){
        this.crawlProgress = { ...this.crawlProgress, [key]: { verb, unit, done: 0, total: 0, active: [], calls0: window.__trafficTotals?.calls || 0, t0: Date.now() } };
      },
      tickCrawl(key, patch){
        const p = this.crawlProgress[key];
        if (!p) return;
        this.crawlProgress = { ...this.crawlProgress, [key]: { ...p, ...patch, active: [...(patch.active ?? p.active)] } };
      },
      // Not awaited: the call log is about a run that is over.
      closeCrawl(key){
        const slot = this.crawlProgress[key];
        this.crawlProgress = { ...this.crawlProgress, [key]: null };
        if (slot) this.saveCrawlCalls(key, slot).catch(e => this.crawlMissed([], 'the call log', e));
      },
      // The file a crawl folds into. An answer that lags behind this page's own last
      // write gives way to it (kits/last-write.js). A 404 is a first run; any other
      // failure throws, since folding onto nothing would save a file holding only what
      // this pass read.
      async readForFold(reg, path){
        const r = await window.GH.found(reg.get(path, window.GH.FRESH)), read = r && { doc: JSON.parse(r.text), sha: r.sha };
        return window.LastWrite?.reconcile(this.REGISTRY_REPO, path, read) || read;
      },
      // Saves what `make` folds onto that file, null for nothing to save, and folds
      // again onto a fresh read where another write got in first (gh-store.js, fold).
      // A copy of this page's that GitHub refused is no longer read for the file.
      // Gives { doc, sha, saved }, `doc` the file as it then stands.
      async saveFold(reg, path, make, message, text = (d) => JSON.stringify(d, null, 2)){
        let doc = null, tried = false;
        const read = () => { if (tried) window.LastWrite?.forget(this.REGISTRY_REPO, path); tried = true; return this.readForFold(reg, path); };
        const { held, text: saved, sha } = await reg.fold(path, read, (base) => {
          doc = make(base?.doc ?? null);
          return doc == null || typeof doc === 'string' ? doc : text(doc);
        }, message);
        if (saved != null) window.LastWrite?.note(this.REGISTRY_REPO, path, doc, sha);
        return { doc: saved == null ? held?.doc ?? null : doc, sha, saved: saved != null };
      },
      // What a crawl has just saved, drawn by every view that shows it. Where that read
      // fails they say so, and the next check draws it.
      drawSaved(key){ return this.confirmCache(key, { fresh: true }).catch(() => {}); },
      // A run's record rides the commit it was making anyway (kits/crawl-runs.js).
      runRecord(prev, t0, figures){
        return window.CrawlRuns?.push(prev?.runs, { at: new Date().toISOString(), ms: Date.now() - t0, ...figures }) ?? prev?.runs;
      },
      // A crawl that stopped, as the answer its caller reports.
      crawlFailed(what, e){
        console.warn(what + ':', e);
        window.__note?.(e, { where: 'kits/shell-crawls.js', why: 'The ' + what + ' stopped before it saved anything' });
        return { changed: [], failed: [], error: e?.message || String(e) };
      },
      // One part a crawl went on without; what is stored for it stays.
      crawlMissed(failed, what, e){
        failed.push(what);
        console.warn('crawl: ' + what, e);
        window.__note?.(e, { where: 'kits/shell-crawls.js', why: 'A Refresh left ' + what + ' as it was' });
      },

      // The last run of each crawl as the calls it made, in the registry, for the State
      // view. A commit a run, which is why it is a file of its own and holds only the
      // last. The page's ledger keeps its newest 400 calls, so a longer run has lost
      // its first ones, and says so.
      CALLS_PATH: 'state/calls.json',
      CALLS_CAP: 400,
      async saveCrawlCalls(key, slot){
        if (!this.hasToken() || !slot?.t0) return;
        const ledger = (window.__traffic || []).filter(e => e.n > slot.calls0), all = ledger.filter(e => String(e.url || '').includes('api.github.com'));
        if (!all.length) return;
        const lost = ledger[0].n - slot.calls0 - 1 + Math.max(0, all.length - this.CALLS_CAP);
        const rows = all.slice(-this.CALLS_CAP).map(e => ({
          m: e.method, u: String(e.url).replace(/^https?:\/\/api\.github\.com\//, ''),
          s: e.status || 0, ms: e.ms || 0, b: e.wire ?? null,
          // The calls left, and GitHub's words, for a failure: "gone" and "not allowed
          // now" are both a 404 without them.
          ...(e.status >= 400 && e.rate != null ? { rate: e.rate } : {}),
          ...(e.status >= 400 && e.msg ? { msg: e.msg } : {}),
        }));
        const rates = rows.filter(r => r.rate != null).map(r => r.rate);
        const run = { at: new Date(slot.t0).toISOString(), ms: Date.now() - slot.t0, verb: slot.verb, unit: slot.unit,
          calls: rows.length + lost, rows, truncated: lost > 0,
          failed: rows.filter(r => r.s >= 400).length, rateLow: rates.length ? Math.min(...rates) : null };
        await this.saveFold(this.registry(), this.CALLS_PATH, (held) => ({ generatedAt: new Date().toISOString(), runs: { ...held?.runs, [key]: run } }),
          'Log ' + key + ' crawl calls (state/calls.json)');
      },
    };
  },
};
