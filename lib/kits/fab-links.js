// kits/fab-links.js: where a row of the floor panel leads (window.FabLinks).
// A link, a file, a page or a walkthrough opened in the app when the app draws it,
// and elsewhere in the page or a new tab; and what a row says about where it
// goes. The floor panel's tabs share it.
//
// A part of the launcher (alpineComponents/fab.js, FAB_KITS, which says when it
// loads): these members become the launcher's own, so `this` is the launcher.

window.FabLinks = {
  members() {
    const floorHomeOf = window.FabParts.homeOf;
    return {
      // The estate's copy when the app has one loaded (the Activity view's own
      // read), else one read of the registry's file.
      _estate() {
        try {
          const el = document.querySelector('[x-data^="estate("]');
          return (el && window.Alpine?.$data?.(el)) || null;
        } catch (e) { return null; }
      },
      // A row's pull request, `#n` in this repo and `<repo>#n` elsewhere; a
      // commit no pull request brought in is `@` and its short sha.
      pagePr(r) {
        const name = String(r.repo || '').split('/').pop();
        return (r.repo === this.HUB ? '' : name.replace(/^web-tools-/, '')) + (r.number ? '#' + r.number : '@' + String(r.sha || '').slice(0, 7));
      },
      // WHAT A ROW'S WALKTHROUGH SHOWS (RecentRenders.walkShape): how many
      // steps, and how many land on each kind of place. A link that carries
      // its steps is counted where it stands; a stored one (#look=<id>) is
      // read from the registry with the reader's token once its row is on screen
      // (kits/fab-new.js, _walkShapesFill). walkShapes maps the walkthrough's
      // address to its shape, or to { error } where there is none.
      walkShapes: {},
      walkShapeOf(r) {
        const url = r && r.walk;
        const w = url && this.walkShapes[url];
        return w && !w.error ? w : null;
      },
      // A title-tip's account of a row's walkthrough, with the pull request
      // that carries it: "the walkthrough of #1957: 5 steps: 3 pages, 2 documents".
      walkWords(r) { return window.RecentRenders?.walkWords?.(this.walkShapeOf(r)) || ''; },
      walkWhat(r) {
        const words = this.walkWords(r);
        return 'the walkthrough of ' + this.pagePr(r) + (words ? ', ' + words : '');
      },
      // A walkthrough link handed over whole (the dock's changes list): in the
      // app, through the link resolver, so it opens in place; a link the app
      // must load at another build (?use=) carries the floor panel's place.
      _walkGo(url, r) {
        const app = this._appRouter();
        let route = null;
        try { route = app ? app.linkRoute(url, 'drop') : null; } catch (e) {}
        if (app && this._routeStays(route)) { app.openLinkRoute(route); return; }
        if (app && route && route.kind === 'app') { this._go(this._floorCarry(route.href, r)); return; }
        this._go(url);
      },
      // A ROW'S WALKTHROUGH, AT ITS START OR AT ONE STOP (RecentRenders.walkHref):
      // the address re-written so an open pull request's page opens framed at
      // its branch in the page area, and an app address reloads at the
      // branch's build (?use=) only where the pull request changes the app's
      // own code. walkOpen holds which rows show their stops as buttons.
      walkOpen: {},
      walkToggle(r) { if (r) this.walkOpen = { ...this.walkOpen, [r.key]: !this.walkOpen[r.key] }; },
      walkKindOf(id) { return (window.RecentRenders?.WALK_KINDS || []).find(k => k.id === id) || null; },
      walkKindWords(k) { return window.RecentRenders?.walkKindWords?.(k) || ''; },
      // The root of the site this page is served from, its own path cut off its
      // address, however deep it is; a page of another repository is given this
      // library's site. '' off http(s).
      _siteRoot() {
        if (!/^https?:$/.test(location.protocol)) return '';
        if (this.shellRepo && this.shellRepo !== this.HUB) return this.SITE;
        const cut = (p) => p.replace(/index\.html$/, ''), at = cut(location.origin + location.pathname), own = cut(this.shellPath || '');
        return own && at.endsWith('/' + own) ? at.slice(0, -own.length) : new URL('../', location.href).href;
      },
      // Where a change row's tap goes: its Walkthrough, else its PR's diff on
      // the branch page, written against this page's own site.
      _changeHref(r) {
        if (!r) return '';
        if (r.walk) return this._walkHrefOf(r);
        if (r.sha) return window.RepoAddress?.github.commit(r.repo, r.sha) || '';
        const R = window.RecentRenders, site = this._siteRoot();
        return R && R.diffHref ? R.diffHref(r.repo, r.number, ...(site ? [site] : [])) : (r.diff || '');
      },
      _changeRoute(r) {
        const app = this._appRouter();
        if (!app) return null;
        try { return app.linkRoute(this._changeHref(r), 'drop'); } catch (e) { return null; }
      },
      _walkHrefOf(r, i = null) {
        const R = window.RecentRenders, url = r && r.walk;
        if (!url || !R || !R.walkHref) return url || '';
        const site = this._siteRoot();
        return R.walkHref(url, i, { stops: this.walkShapeOf(r)?.stops || [], state: r.state, repo: r.repo, branch: r.branch,
          appCode: r.appCode == null ? null : r.appCode, use: new URLSearchParams(location.search).get('use') || '',
          ...(site ? { site } : {}) });
      },
      _walkRouteOf(r, i = null) {
        const app = this._appRouter();
        if (!app) return null;
        try { return app.linkRoute(this._walkHrefOf(r, i), 'drop'); } catch (e) { return null; }
      },
      walkStopGo(r, i) {
        if (!r) return;
        this.recentOpened = r.key;
        this._walkGo(this._walkHrefOf(r, i), r);
      },
      walkStopStays(r, i) { return this._appRouter() ? this._routeStays(this._walkRouteOf(r, i)) : false; },
      walkStopWhere(r, i, st) {
        const d = this._destOfRoute(this._appRouter() ? this._walkRouteOf(r, i) : null);
        return d.lead + 'stop ' + st.n + ' of ' + this.walkWhat(r) + (st.say ? ': ' + st.say : '');
      },
      // THE FLOOR PANEL'S PLACE, CARRIED ACROSS A RELOAD: the address the tab
      // loads gets ?floor= (the panel's tab, so it comes back open on it),
      // &floor.session= (its filter) and &floor.at= (the row tapped, which
      // the panel rings and scrolls to on arrival: floorAddress). The app
      // reads them as readFloorParams does any address's.
      _floorCarry(href, r) {
        try {
          const u = new URL(href, location.href);
          const tab = (this.FLOOR_SUBJECTS || []).includes(this.bottom) ? this.bottom : 'new';
          u.searchParams.set('floor', tab);
          if (this.pagesSession) u.searchParams.set('floor.session', this.pagesSession); else u.searchParams.delete('floor.session');
          if (r && r.key) u.searchParams.set('floor.at', r.key); else u.searchParams.delete('floor.at');
          return u.href;
        } catch (e) { return href; }
      },
      // WHERE A ROW OPENS, SAID ON ITS SURFACE: { mark, name, icon, stays,
      // lead } for the destination chip and the title-tip. `mark` is 'app'
      // (in the Web Tools app's page area), 'repo' (in the page area, a full
      // app of another repository, named by it), 'reload' (the Web Tools app
      // at another build, which reloads the tab, the panel kept open), 'here'
      // (this page re-addresses itself, off the app), 'leave' or 'none'.
      _destOfRoute(route) {
        if (!route) return { mark: 'leave', name: 'Leaves', icon: 'ph-arrow-square-out', stays: false, lead: 'Leaves for ' };
        if (route.kind === 'app' && !route.here) {
          return { mark: 'reload', name: 'Reloads', icon: 'ph-arrows-clockwise', stays: false,
                   lead: 'Reloads the app at another build, the panel kept open: ' };
        }
        const name = route.kind === 'app' ? this._destName(route.href) : 'Web Tools';
        const mark = name === 'Web Tools' ? 'app' : 'repo';
        return { mark, name, icon: mark === 'app' ? 'ph-toolbox' : 'ph-app-window', stays: true,
                 lead: 'Opens in the page area above' + (mark === 'repo' ? ', in ' + name : '') + ': ' };
      },
      // The app a framed address shows: ?app=<repo>[@ref]:<path> names its
      // repository; the hub and anything else is the Web Tools app.
      _destName(href) {
        try {
          const a = new URL(href, location.href).searchParams.get('app') || '';
          const repo = (/^([^/@:]+\/[^/@:]+)(?=[@:])/.exec(a) || [])[1] || '';
          return repo && repo !== this.HUB ? repo.split('/').pop() : 'Web Tools';
        } catch (e) { return 'Web Tools'; }
      },
      pageDest(r) {
        const off = { mark: 'leave', name: 'Leaves', icon: 'ph-arrow-square-out', stays: false };
        if (!r) return { mark: 'app', name: '', icon: '', stays: true };
        const app = this._appRouter();
        if (r.kind === 'change') return app ? this._destOfRoute(this._changeRoute(r)) : off;
        if (r.kind === 'view') return app ? this._destOfRoute({ kind: 'app', here: true, href: '' }) : off;
        const p = this.recentPlans[r.key];
        if (!p) return app ? { mark: 'app', name: 'Web Tools', icon: 'ph-toolbox', stays: true } : { mark: 'here', name: 'Here', icon: 'ph-browser', stays: true };
        if (p.open === 'route') return this._destOfRoute(p.route);
        if (p.open === 'file' || p.open === 'docs') return { mark: 'app', name: 'Web Tools', icon: 'ph-toolbox', stays: true };
        if (p.open === 'leave') return this._destOfRoute({ kind: 'app', here: false, href: p.href });
        if (p.open === 'none') return { mark: 'none', name: 'Nowhere', icon: 'ph-prohibit', stays: false };
        return p.stays ? { mark: 'here', name: 'Here', icon: 'ph-browser', stays: true } : off;
      },
      // The chip's colour: the app's primary, another repository's tone, a
      // reload's warning, the leave's muted text. `to` is where the row opens,
      // from a list that resolved it once for all its marks.
      pageDestClass(r, to) {
        const d = to || this.pageDest(r);
        if (d.mark === 'app') return 'text-primary';
        if (d.mark === 'repo') return r.tone ? 'text-' + r.tone + '-700' : 'text-secondary';
        if (d.mark === 'reload') return 'text-amber-700';
        return 'text-base-content/60';
      },
      // Read by the rows: a page whose plan is not in yet draws as staying,
      // which is where every page in the app lands. A view stays in the app.
      pageStays(r) { return !r || this.pageDest(r).stays; },
      pageWhere(r, to) {
        if (!r) return '';
        if (r.kind === 'view' || r.kind === 'change') {
          const what = r.kind === 'view' ? r.title : r.walk ? this.walkWhat(r) : 'the diff of ' + this.pagePr(r);
          if (!this._appRouter()) return 'Leaves for the app: ' + what;
          return (r.kind === 'view' ? 'Opens in the page area above: ' : (to || this.pageDest(r)).lead) + what;
        }
        const p = this.recentPlans[r.key];
        return (p && !p.stays ? 'Leaves for ' : 'Opens in ') + (p ? p.where : 'the page area above') + ': ' + r.path;
      },
      async newsGo(t) {
        const app = this._appRouter();
        if (t.kind === 'view') {
          // In the app, the view's address is pushed onto this page's own,
          // its build (?use=) kept, and the app routes to it, as a file row
          // does in openRecentRow.
          if (app && typeof app.restoreFromUrl === 'function') {
            const q = new URLSearchParams({ view: t.id.slice(5) });
            const use = new URLSearchParams(location.search).get('use');
            if (use) q.set('use', use);
            app.floorParams?.(q);
            history.pushState(null, '', location.pathname + '?' + q.toString());
            app.restoreFromUrl();
            return;
          }
          this._go(t.url);
          return;
        }
        await this.openRecentRow({ key: t.key || 'news:' + t.id, repo: t.repo, branch: 'main', path: t.path });
      },
      // ── A link on a floor page ──────────────────────────────────────────
      // The owner's rule (2026-12-08): a link in the floor panel keeps the
      // reader in the app. In the app, a link the app's link resolver places
      // (a Web Tools page, an app address, a pull request's branch page, an
      // estate file, a session) opens there through the app's router, so the
      // panel stays put and Back returns; an app address of another build
      // loads in this tab. Off the app, a Web Tools page opens in this window.
      // Anything else (a GitHub issue, another site) opens in a new tab. A
      // modified click (a new tab or window asked for) keeps the browser's
      // own handling.
      _floorRoute(url) {
        const app = this._appRouter();
        if (!app || !url) return null;
        try { return app.linkRoute(url, 'drop'); } catch (e) { return null; }
      },
      floorStays(url) {
        if (!url) return true;
        if (this._appRouter()) return this._routeStays(this._floorRoute(url));
        return url.startsWith(this.SITE);
      },
      floorOpen(url) {
        if (!url) return;
        const app = this._appRouter(), route = this._floorRoute(url);
        if (app && this._routeStays(route)) { app.openLinkRoute(route); return; }
        if (route && route.kind === 'app') { location.assign(route.href); return; }
        if (!app && this.floorStays(url)) { this._go(url); return; }
        window.open(url, '_blank', 'noopener');
      },
      floorLink(ev, url) {
        if (!url || (ev && (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey || ev.button))) return;
        if (ev) ev.preventDefault();
        this.findTipShut();
        this.floorOpen(url);
      },
      recentBranchPage(c) { return 'pages/branch.html#gh=' + c.repo + '&pr=' + c.number; },
      recentPageHref(rel) { return rel ? this.SITE + rel : ''; },
      // A web-tools page (the branch page, a session record): inside the app it
      // opens in the app's page area, as a dropped link to it would; elsewhere
      // this window goes there.
      recentGoPage(rel) {
        if (!rel) return;
        const app = this._appRouter(), route = this._pageRoute(rel);
        if (app && route && this._routeStays(route)) { app.openLinkRoute(route); return; }
        if (route && route.kind === 'app') { location.assign(route.href); return; }
        this._go(this.recentPageHref(rel));
      },
      // A Threads row's state as an icon and its hue: moving, waiting on
      // someone, landed, or idle past the list's window.
      threadStateMark(state) {
        return { active: 'ph-fill ph-circle text-primary', waiting: 'ph-hourglass-medium text-warning',
                 landed: 'ph-fill ph-check-circle text-success', stale: 'ph-circle-dashed text-base-content/40' }[state] || 'ph-circle text-base-content/40';
      },
      // Where a Threads row's title goes: a page of this app in the page
      // area, a pull request in a new tab.
      threadHref(t) { return !t.href ? '#' : t.href.startsWith('pages/') ? this.recentPageHref(t.href) : t.href; },
      threadGo(t) {
        if (!t.href) return;
        if (t.href.startsWith('pages/')) this.recentGoPage(t.href);
        else window.open(t.href, '_blank', 'noopener');
      },
      // ── Staying in the app ──────────────────────────────────────────────
      // The owner's rule (2026-12-05): a tap in Recent or Front opens its
      // target in the app's page area while the panel stays put, and a tap
      // that would leave or reload the app says so before it is made. The app
      // answers where a link goes with the resolver a dropped or pasted link
      // takes (app/index.html linkRoute, kits/link-route.js), and opens it
      // with openLinkRoute. A route stays unless it is an app address the tab
      // must load (`here` false: another build, ?use=). Off the app, a tap
      // stays only where the page re-addresses itself (goTarget's handles).
      _appRouter() {
        const a = window.__app;
        return a && typeof a.linkRoute === 'function' && typeof a.openLinkRoute === 'function' ? a : null;
      },
      _routeStays(route) { return !!route && (route.kind !== 'app' || !!route.here); },
      // The app's own build rides along, so a page names the build the app
      // already runs and opens here rather than reloading the tab at main.
      _hubLink(rel) {
        const use = new URLSearchParams(location.search).get('use');
        const [path, hash] = String(rel).split('#');
        try { return new URL('../' + path + (use ? '?use=' + encodeURIComponent(use) : '') + (hash != null ? '#' + hash : ''), location.href).href; } catch (e) { return ''; }
      },
      _pageRoute(rel) {
        const app = this._appRouter();
        if (!app || !rel) return null;
        try { return app.linkRoute(this._hubLink(rel), 'drop'); } catch (e) { return null; }
      },
      // ── A Markdown row's place: the Docs view ──────────────────────────
      //
      // The Docs view (lib/alpineComponents/docs-held.js) lists every document: web-tools's by docs/docs.csv, every
      // other repo's by the registry's state/docs.json, and each document an
      // open doc release holds (kits/doc-releases.js), by that release. Its
      // `item` is the release's id for a held document, else
      // doc:owner/repo:path. This is the same list, read at most every five
      // minutes, so a row can name the item the Docs view will find.
      _docsIdx: null,
      _docsIdxAt: 0,
      isMarkdown(path) { return /\.(md|markdown)$/i.test(path || ''); },
      async _docsRouteLoad(token, force) {
        if (!force && this._docsIdx && Date.now() - this._docsIdxAt < 300000) return this._docsIdx;
        const HUB = this.HUB, held = new Map(), listed = new Set();
        let hubRead = false;
        try {
          if (!window.DocReleases) await this._selfLoad('kits/doc-releases.js', () => !!window.DocReleases);
          for (const c of await window.DocReleases.list({ token })) {
            if (!c || !c.open || c.kind !== 'documentation') continue;
            const a = window.RepoAddress?.parse(c.file);
            const k = a && a.repo + ':' + a.path.split('#')[0];
            if (k && !held.has(k)) held.set(k, c.id);
          }
        } catch (e) { /* no held reader: documents open read only */ }
        try {
          if (!window.Csv) await this._selfLoad('kits/csv.js', () => !!window.Csv);
          const text = (await new window.GH({ repo: HUB, token, ref: 'main' }).get('docs/docs.csv')).text;
          for (const r of window.Csv.rows(text)) if (r.path) listed.add(HUB + ':' + r.path);
          hubRead = true;
        } catch (e) { window.__note?.(e, { where: 'kits/fab-links.js', why: 'The document index stands in for docs/docs.csv' }); }
        try {
          const reg = new window.GH({ token, repo: this.noteRegistry(), ref: 'main' });
          const S = await this._need('kits/state-files.js', 'StateFiles'), { doc: j } = await S.read(reg, 'state/docs.json');
          for (const [repo, e] of Object.entries(j.repos || {})) {
            if (repo === HUB && hubRead) continue;
            for (const [dir, files] of Object.entries((e && e.dirs) || {})) {
              if (!files || typeof files !== 'object' || Array.isArray(files)) continue;
              for (const name of Object.keys(files)) listed.add(repo + ':' + (dir ? dir + '/' + name : name));
            }
          }
        } catch (e) { window.__note?.(e, { where: 'kits/fab-links.js', why: "Another repository's document opens in the file view, not in Docs" }); }
        this._docsIdx = { held, listed };
        this._docsIdxAt = Date.now();
        return this._docsIdx;
      },
      // The Docs view's item for a document, { item, held }, or null for the
      // file view. A document is a Markdown file or any file the Docs view
      // lists. One an open doc release holds opens at that release, on
      // any branch; any other listed one opens read only, but only for a row
      // on main (`onMain`), since the Docs view shows main's text.
      _docsItemOf(repo, path, onMain = true) {
        const x = this._docsIdx;
        if (!x || !repo || !path) return null;
        const k = repo + ':' + path;
        if (!this.isMarkdown(path) && !x.listed.has(k)) return null;
        if (x.held.has(k)) return { item: x.held.get(k), held: true };
        if (onMain && x.listed.has(k)) return { item: 'doc:' + k, held: false };
        return null;
      },
      // Where one file of a card opens, worked out once when the cards are
      // built (_recentPlan) rather than on the tap, so its button can show it:
      //   { stays, t, open: 'file' | 'route' | 'target', route, where }
      async _planOf(r) {
        const t = await this.recentTarget(r);
        const app = this._appRouter();
        // A document opens in the Docs view where its list holds it
        // (_docsItemOf): the held reader, on any branch, for one a
        // documentation call holds; read only, for any other on main. An
        // unheld document on an open branch goes to the file view at that
        // branch, since the row is there to show the branch's change and the
        // Docs view shows main's text; so does one the list lacks.
        const doc = app && this._docsItemOf(r.repo, r.path, r.branch === 'main');
        if (doc) return { stays: true, t, open: 'docs', item: doc.item, held: doc.held,
                          where: doc.held ? "Activity's Props, main's text with the held edits" : 'the Docs view, read only' };
        if (!t) return { stays: false, t: null, open: 'none', where: 'nowhere: no renderer takes this file' };
        // The file view shows the kind in its resting view (FLOOR_HOMES).
        const home = floorHomeOf(r.path);
        if (app && t.kind === 'read') return { stays: true, t, open: 'file', home: home.home, kind: home.kind,
          where: "the app's file view at " + (r.branch || 'its default branch') + (home.view ? ', as ' + home.view : '') };
        if (app) {
          const route = this._pageRoute('pages/toss-render.html#' + (t.route || 'gh') + '=' + t.addr);
          if (this._routeStays(route)) return { stays: true, t, open: 'route', route, where: 'the page area above' };
          if (route) return { stays: false, t, open: 'leave', href: route.href, where: 'the app at another build, which reloads it' };
          return { stays: false, t, open: 'target', where: 'a page outside the app' };
        }
        const inPlace = (this.subjectRoute && typeof window.__deckNavigate === 'function')
          || (this.viaToss && typeof (t.route ? window.__tossRoute : window.__tossNavigate) === 'function');
        return { stays: !!inPlace, t, open: 'target', where: inPlace ? 'this page, in place' : 'another page, leaving this one' };
      },
      recentPlans: {},
      // A repo's `showing` block, which decides whether a changed page opens on
      // its own or inside the app that frames it (guide-render.js pageTargets).
      // The estate's config cache when the app has it, else the repo's
      // .web-tools.json (kits/repo-mark.js, manifest).
      async _showingOf(repo) {
        const est = this._estate();
        if (est && typeof est.showingOf === 'function' && est.confMap_ && est.confMap_[repo]) return est.showingOf(repo);
        return (await (await this._need('kits/repo-mark.js', 'RepoMark')).manifest(repo))?.showing || null;
      },
      async recentTarget(r) {
        const G = window.GuideRender;
        if (!G) return null;
        if (/\.html?$/i.test(r.path)) {
          return G.pageTargets(r.repo, r.branch, [r.path], await this._showingOf(r.repo))[0] || null;
        }
        return G.renderTarget(r.repo, r.branch, r.path, true);
      },
      // In the app, the render opens in the app's own page area, by the
      // plan _planOf made for it: the file view, or the route the app's link
      // resolver gives, opened by the app so the panel stays. Off the app,
      // the tap is the guide's: goTarget re-addresses a renderer in place or
      // navigates this window.
      async openRecentRow(r, plan) {
        plan = plan || await this._planOf(r);
        const t = plan.t;
        if (!t) return;
        this.recentOpened = r.key;
        const app = this._appRouter();
        // A document or data file opens in the app's own file viewer,
        // ?repo=&ref=&file= (routeFromUrl hands `file` to openFile), which
        // reads Markdown and tables in place. The build selection (?use=)
        // rides along.
        if (app && plan.open === 'file') {
          const q = new URLSearchParams();
          if (r.repo !== (app.DEFAULT_REPO || this.HUB)) q.set('repo', r.repo);
          q.set('ref', r.branch); q.set('file', r.path);
          const use = new URLSearchParams(location.search).get('use');
          if (use) q.set('use', use);
          // The panel stays up across the move, so its keys ride along.
          app.floorParams?.(q);
          history.pushState(null, '', location.pathname + '?' + q.toString().replace(/%2F/gi, '/'));
          app.restoreFromUrl();
          return;
        }
        if (app && plan.open === 'route') { await app.openLinkRoute(plan.route); return; }
        // A Markdown document in the Docs view (?view=docs&item=), through the
        // app's router, so Back returns. The build selection (?use=) rides
        // along.
        if (app && plan.open === 'docs') {
          const q = new URLSearchParams({ view: plan.held ? 'props' : 'docs', item: plan.item });
          const use = new URLSearchParams(location.search).get('use');
          if (use) q.set('use', use);
          app.floorParams?.(q);
          history.pushState(null, '', location.pathname + '?' + q.toString().replace(/%2F/gi, '/').replace(/%3A/gi, ':'));
          app.restoreFromUrl();
          return;
        }
        if (plan.open === 'leave') { location.assign(app ? this._floorCarry(plan.href, r) : plan.href); return; }
        this.goTarget(t);
      },
    };
  },
};
