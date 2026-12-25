// kits/shell-intake.js: what the app does with a thing handed to it (window.ShellIntake):
// a drop, a paste, a link and a copy of a repository's file.
//
// The page's listeners decide whose a drag or a paste is and hand it here, taken out of
// its event (StageIntake.capture). An address opens what it names (openLinkRoute, by the
// rules of kits/link-route.js); a copy of the open file is compared with it
// (takeCorrespondence); the rest is staged, on the floor panel's Stage page or the Stage
// view. The FAB's reception card asks what a link is before it is taken (dropLookup,
// dropReferent).
//
// A part of the shell (app/index.html, SHELL_PARTS, which says when it opens): its
// members become the shell's own, so `this` is the shell.
window.ShellIntake = {
  seats: () => ({
    whichFile: `
      <div x-show="correspondencePending" x-cloak @keydown.escape.window="correspondencePending = null"
           class="fixed inset-0 z-[80] bg-black/40 flex items-center justify-center p-4" role="dialog"
           aria-modal="true" aria-label="Choose repository file for comparison">
        <div class="bg-base-100 rounded-xl shadow-xl w-full max-w-xl p-5 flex flex-col gap-3">
          <h2 class="text-lg font-semibold">Which repository file?</h2>
          <button @click="chooseCorrespondence('selected')" class="btn btn-outline justify-start min-w-0 h-auto py-2 text-left">
            <span class="min-w-0 break-all font-mono text-xs" x-text="correspondencePending?.selected ? correspondencePending.selected.repo + '@' + (correspondencePending.selected.ref || 'default') + ':' + correspondencePending.selected.path : ''"></span>
            <span class="text-base-content/50">open file</span>
          </button>
          <button @click="chooseCorrespondence('declared')" class="btn btn-outline justify-start min-w-0 h-auto py-2 text-left">
            <span class="min-w-0 break-all font-mono text-xs" x-text="correspondencePending?.declared ? correspondencePending.declared.repo + '@' + (correspondencePending.declared.ref || 'default') + ':' + correspondencePending.declared.path : ''"></span>
            <span class="text-base-content/50"># @file</span>
          </button>
          <button @click="correspondencePending = null" class="btn btn-ghost self-end">Cancel</button>
        </div>
      </div>`,
  }),
  members({ waitFor, notify, dataOf }) {
    return {
      correspondencePending: null,
      correspondenceFileError: '',
      correspondenceText(data){
        return data.getData('text/plain') || data.getData('text') || '';
      },
      async takeCorrespondence(text, { name = '', source = 'paste', intake = this.captureCorrespondence() } = {}){
        const K = window.FileCorrespondence;
        if (!K || typeof text !== 'string' || !text.length) return false;
        let path;
        try { path = K.declaration(text); }
        catch (e) { Alpine.store('toast')('warning', e.message, 'alert-error', 5000); return true; }
        const selected = intake.selected;
        // On the Outpost tab with no file open, pasted PowerShell goes to the
        // matcher, which finds the file it most resembles, rather than to the Stage.
        if (!path && !selected && this.view === 'project' && this.projectPane === 'outpost' && window.PowerShellMatch?.looksLike?.(text)) {
          const host = document.querySelector('[x-data^="powershellOutpostView"]');
          const view = host && Alpine.$data?.(host);
          if (view?.matchCopy) { await view.matchCopy(text, { name, source }); return true; }
        }
        if (!path && !selected) return false;
        const declared = path ? { repo: intake.repo, ref: intake.ref, path } : null;
        if (declared && !K.applies(declared)) return false;
        if (declared && selected && !K.same(declared, selected)) {
          this.correspondencePending = { text, name, source, selected, declared, intake };
          return true;
        }
        await this.openCorrespondence(declared || selected, text, name, source, intake);
        return true;
      },
      async chooseCorrespondence(which){
        const pending = this.correspondencePending;
        this.correspondencePending = null;
        if (pending && ['selected', 'declared'].includes(which))
          await this.openCorrespondence(pending[which], pending.text, pending.name, pending.source, pending.intake);
      },
      async openCorrespondence(target, text, name, source, intake = null){
        try {
          // The PowerShell outpost view compares a copy in memory and shows it in
          // its own Changes view; nothing is saved to the browser and the Stage
          // does not open. Every other surface keeps the stored check below.
          if (this.view === 'project' && this.projectPane === 'outpost') {
            const host = document.querySelector('[x-data^="powershellOutpostView"]');
            const view = host && Alpine.$data?.(host);
            if (view?.takeCopy && await view.takeCopy(target, text, name, source)) return;
          }
          const result = await window.FileCorrespondence.open({ target, text, name, source });
          this.goStage();
          Alpine.store('toast')('git-diff', result.record.observation + (result.saved ? ' Check saved in this browser.' : ''),
                                result.saved ? 'alert-info' : 'alert-warning', 5000);
        } catch (e) { this.correspondenceFailure(e); }
      },
      correspondenceFailure(e){
        if (e?.retained) this.goStage();
        const detail = e?.retained
          ? e.pendingSaved
            ? 'The text is on the Stage. '
            : 'The text is on the Stage, but this browser did not store it. '
          : '';
        Alpine.store('toast')('warning', 'Compare: ' + detail + (e?.message || e), 'alert-error', 8000);
      },
      async takeCorrespondenceFile(file, source = 'drop', encoding = 'auto', intake = this.captureCorrespondence()){
        if (!file) return false;
        const codeFile = /\.(?:ps1|psm1|psd1|ps1xml|xaml|txt)$/i.test(file.name);
        // Only a code file is a work copy. A screenshot, a JSON file or any other
        // arrival is Stage intake, whether or not a file is selected.
        if (!codeFile) return false;
        this.correspondenceFileError = '';
        try {
          const bytes = new Uint8Array(await file.arrayBuffer());
          const text = window.FileCorrespondence.decodeBytes(bytes, encoding);
          return this.takeCorrespondence(text, { name: file.name, source, intake });
        } catch (e) {
          this.correspondenceFileError = 'Could not read comparison file: ' + (e?.message || e);
          Alpine.store('toast')('warning', this.correspondenceFileError, 'alert-error', 8000);
          return true;
        }
      },

      // The clipboard a tap read (pasteAnywhere), whose promise this is.
      async takeClipboard(read, intake){
        const toast = Alpine.store('toast');
        try {
          const flavors = await read;
          const plain = flavors.find(f => f.kind === 'text' && f.type === 'text/plain');
          if (!flavors.some(f => f.kind === 'blob' || f.kind === 'file') && plain) {
            if (await this.pasteRoute({ items: [], getData: type => type === 'text/plain' ? plain.text : '' })) return;
            if (await this.takeCorrespondence(plain.text, { source: 'clipboard', intake })) return;
          }
          const { added } = await window.StageIntake.takeFlavors(flavors);
          if (!added.length) {
            // Reported as information, not as an error: see the note on the bench's
            // pasteIn(), which this is the other trigger for. Tapping Paste with an
            // empty clipboard is the ordinary case, and the red alert it used to
            // raise read as a broken button.
            toast('clipboard-text', 'Nothing came off the clipboard', 'alert-info', 2500);
          } else if (this.view !== 'stage') {
            this.stageFloor(added);
          } else {
            toast('success', added.length > 1 ? 'Staged ' + added.length + ' refs'
                                              : 'Staged ' + (added[0]?.name || 'the paste'), '', 3000);
          }
        } catch (e) {
          toast('warning', 'Paste: ' + (e?.message || e), 'alert-error', 5000);
        }
      },

      // What a drop does. `how` is what the FAB said of a link (fabDropChoice): 'go', the
      // default, opens a Web Tools address here and stages the rest; 'stage' stages it
      // whatever it is; 'open' leaves the app for the link; 'info' opens the FAB's
      // reception card, with what the address says (LinkRoute.describe) and what the estate
      // holds (dropLookup), whose buttons come back through takeDropped; 'page:<id>' hands
      // it to the page that declared that button (kits/fab-drop.js, deliverDrop).
      // `dt` is the drop as its event carried it, or taken out of it.
      // `floor` lands what stages on the floor panel's Stage page and leaves the view.
      async takeAppDrop(dt, how = 'go', { floor = false } = {}){
        if (how === 'open') { this.navigateAway(this.dropRead(dt).uri); return; }
        if (how === 'info' || how.startsWith('page:')) {
          const drop = this.dropRead(dt), fab = this._fabData();
          // A page's button whose page no longer listens: the page's default.
          if (how.startsWith('page:')) { if (!fab?.deliverDrop?.(how.slice(5), drop)) await this.pageLinkDrop(dt); return; }
          if (fab?.receiveDrop) {
            const route = this.linkRoute(drop.uri, 'drop');
            const reading = window.LinkRoute?.describe(drop.uri, route, this.linkContext('drop')) || null;
            fab.receiveDrop({ ...drop, reading, lookup: this.dropLookup(route, reading), referent: this.dropReferent(drop.uri, reading) });
            return;
          }
          how = 'go';
        }
        const drop = window.StageIntake.capture(dt);   // the browser empties it at the first wait
        const route = how === 'stage' ? null : this.droppedRoute(dt);
        if (route) { await this.openLinkRoute(route); return; }
        if (how !== 'stage') {
          const intake = this.captureCorrespondence();
          const files = Array.from(dt.files || []);
          const hasFileItems = Array.from(dt.items || []).some(item => item.kind === 'file');
          if (files.length === 1 && await this.takeCorrespondenceFile(files[0], 'drop', 'auto', intake)) return;
          if (!files.length && !hasFileItems && await this.takeCorrespondence(this.correspondenceText(dt, intake), { source: 'drop', intake })) return;
        }
        const added = await window.StageIntake.takeDrop(drop);
        if (!added.length) return;
        // On the Stage view the bench takes it; anywhere else, on the launcher
        // or not, the floor panel's Stage page opens on it (stageFloor). One
        // file opens on itself, since seeing it is the reason to drop it. A
        // batch lands and stays listed.
        if (this.view === 'stage') { if (added.length === 1) window.StageIntake.focus(added[0]); return; }
        this.stageFloor(added);
      },
      // By the frame's document and not its window: a page that loads over about:blank may
      // keep the Window object, and whether its listeners survive is for each engine. The
      // listeners an earlier wiring left are removed first, so that no drop is handled
      // twice.
      wireFrame(f){
        if (!f.__appDropTake) {
          f.__appDropTake = () => {
            try {
              const w = f.contentWindow, d = w?.document;
              if (w && this.frameReachedApp(f, w)) return;
              if (!w || !d || w.__appDropDoc === d) return;
              w.__appDropOff?.();
              w.__appDropDoc = d;
              w.__appDropOff = this.wireFrameDrop(w);
              this.wireFrames(d);
            } catch (e) {}
          };
          f.addEventListener('load', f.__appDropTake);
        }
        f.__appDropTake();
      },
      // A framed page may forward to an address of this app (pages/session.html does),
      // which would load the app inside itself. The app opens that address instead, one
      // entry on, and drops the app view. A frame the app pointed at itself, such as the
      // dock's, is left alone. kits/link-route.js reads the same forwards for a dropped
      // link (PAGE_FORWARDS).
      appPathIs(p){
        const dir = location.pathname.replace(/index\.html$/, '');
        return p === dir || p === dir + 'index.html';
      },
      frameReachedApp(f, w){
        let at;
        try { at = new URL(w.location.href); } catch (e) { return false; }
        if (at.origin !== location.origin || !this.appPathIs(at.pathname)) return false;
        if (f.hasAttribute?.('data-dock-frame')) return false;
        try {
          const src = f.getAttribute?.('src');
          const s = src && new URL(src, f.ownerDocument?.baseURI || location.href);
          if (s && s.origin === location.origin && this.appPathIs(s.pathname)) return false;
        } catch (e) {}
        try { w.stop?.(); } catch (e) {}
        const href = at.pathname + at.search + at.hash;
        console.info('[web-tools] a framed page navigated to the app; routing there:', href);
        this.appView = null;
        history.pushState(null, '', href);
        this.restoreFromUrl();
        return true;
      },
      // Returns a function that removes the listeners it added.
      wireFrameDrop(w){
        const Ctl = w.AbortController || AbortController, ctl = new Ctl(), on = { signal: ctl.signal };
        const kept = (e) => e.defaultPrevented || this.dropClaimed(e);
        const link = (e) => this.dragIsLink(e.dataTransfer);
        const clear = () => { this._frameDrag = false; this._dragLink = false; };
        w.addEventListener('dragover', (e) => {
          // A header tab over a frame: taken without acting (viewDragStart).
          if (this._ownViewDrag) { e.preventDefault(); return; }
          // The FAB lights over a page that keeps its drops too: it is the drop
          // target that stays the app's wherever the page underneath stands. Its
          // hint stands down while the page's own zone is the one lit.
          if (link(e)) this.noteLinkDrag(kept(e));
          // Recomputed on every dragover, so the cue gives way as the pointer
          // enters a zone that takes the drag and returns as it leaves.
          if (!link(e) || kept(e)) { this._frameDrag = false; return; }
          e.preventDefault();
          this._frameDrag = true;
          this._dragLink = true;
        }, on);
        // A null relatedTarget is the pointer leaving this frame's window.
        w.addEventListener('dragleave', (e) => { if (!e.relatedTarget) clear(); }, on);
        w.addEventListener('drop', (e) => {
          clear();
          this.endLinkDrag();
          if (this._ownViewDrag) { e.preventDefault(); return; }
          if (!link(e)) return;
          // Where a page keeps a link drop, the console says which page, so the
          // pages with their own handling can be found and coordinated.
          if (kept(e)) { console.info('[web-tools] a framed page kept a link drop:', w.location?.href); return; }
          // Anywhere else on the page takes the page's default (pageLinkDrop),
          // as a drop on the app's own page does.
          e.preventDefault();
          this.pageLinkDrop(e.dataTransfer);
        }, on);
        return () => ctl.abort();
      },

      // A link drag in flight, announced for the FAB, which lights as a target and sits
      // above any framed page. A drag that leaves without a drop fires nothing reliable, so
      // the announcement lapses once dragover, repeated about every 350 ms, stops.
      // `quiet` says that a zone or a field takes the drag where the pointer is, so the
      // FAB's hint stands down.
      noteLinkDrag(quiet = false){
        clearTimeout(this._linkDragT);
        this._linkDragT = setTimeout(() => this.endLinkDrag(), 700);
        if (this._linkDragOn && this._linkDragQuiet === !!quiet) return;
        this._linkDragOn = true;
        this._linkDragQuiet = !!quiet;
        window.dispatchEvent(new CustomEvent('web-tools:link-drag', { detail: { active: true, quiet: !!quiet } }));
        // After the announcement, so the launcher has decided whether it glides
        // to the centre (measureDropRoom reads its dropShift).
        this.measureDropRoom();
      },
      endLinkDrag(){
        clearTimeout(this._linkDragT);
        if (!this._linkDragOn) return;
        this._linkDragOn = false;
        this._linkDragQuiet = false;
        window.dispatchEvent(new CustomEvent('web-tools:link-drag', { detail: { active: false } }));
      },
      // A link dropped on no target is staged, as a drop in the floor panel is. The one
      // place for a page or a view to declare another default (the owner, 2026-12-17: "at
      // some point or on specific pages the behavior might diverge").
      pageDropHow(){ return 'stage'; },
      pageLinkDrop(dt){ return this.takeAppDrop(dt, this.pageDropHow(), { floor: true }); },
      // A link drop as plain data, { uri, text }, read while its event runs.
      dropRead(dt){
        let uri = '', text = '';
        try { uri = window.LinkRoute?.firstUri(dt?.getData('text/uri-list')) || ''; } catch (e) {}
        try { text = dt?.getData('text/plain') || ''; } catch (e) {}
        return { uri, text: text || uri };
      },
      // The card needs the launcher, which may still be mounting at boot; for
      // up to five seconds the link waits for it, and then goes as #go= would.
      async takeHanded({ link, how }){
        if (how === 'info') {
          if (await waitFor(() => this._fabData()?.receiveDrop, 5000, 100)) return this.takeAppDrop(this.handedDrop(link), 'info');
        }
        return this.takeDropped({ uri: link }, 'go');
      },
      handedDrop(uri, text = ''){
        return { types: ['text/uri-list', 'text/plain'], files: [], items: [],
          getData: (t) => t === 'text/uri-list' ? uri : (t === 'text/plain' || t === 'text') ? (text || uri) : '' };
      },
      // The reception card's actions (kits/fab-drop.js, dropCardDo): the drop
      // it holds, read at release, taken as a drop on that ear would have been,
      // so what stages lands on the floor panel's Stage page.
      async takeDropped({ uri = '', text = '' } = {}, how = 'go'){
        await this.takeAppDrop(this.handedDrop(uri, text), ['stage', 'open'].includes(how) ? how : 'go', { floor: true });
      },
      // OPEN: the browser goes to the dropped link itself, in this tab, so Back
      // returns to the app. Only a web address goes; a drop is not a user
      // activation, so a new tab would meet the popup blocker.
      navigateAway(uri){
        if (/^https?:\/\//i.test(uri || '')) { location.assign(uri); return true; }
        notify('Only a web address can be opened', 'alert-warning', 'warning');
        return false;
      },
      // What the estate holds for a dropped link, for the reception card (kits/fab-drop.js,
      // receiveDrop, says the answer's shape): a session in the sessions cache, a branch
      // among the names the activity cache lists. Any other kind answers 'none'.
      async dropLookup(route, reading){
        const agent = route?.kind === 'session' ? route.agent : '';
        let short = route?.kind === 'session-short' ? route.id : '';
        if (!agent && !short && reading?.kind === 'session' && route?.kind === 'app') {
          try { short = new URL(route.href, location.href).searchParams.get('item') || ''; } catch (e) {}
        }
        if (agent || short) {
          const { row, why } = await this.findSession(agent ? (r => r.agent && r.agent.includes(agent)) : (r => r.id === short));
          if (row) return { state: 'found', source: 'the sessions cache', rows: this.sessionFacts(row) };
          return this.sessionUnpublished(agent || short, why);
        }
        if (route?.kind === 'branch') {
          const b = this.placeBranch(route), names = b && (this.branchNames || {})[b.repo];
          if (!b || !Array.isArray(names)) return { state: 'none' };
          return names.includes(b.name)
            ? { state: 'found', source: 'the activity cache, ' + b.repo, rows: [['Branch', b.name]] }
            : { state: 'missing', note: 'Not among the branches the activity cache lists for ' + b.repo };
        }
        return { state: 'none' };
      },
      // What a dropped link refers to, for the reception card's subject
      // (kits/link-referent.js says the shape). The app supplies the reads. null where the
      // kit cannot load.
      async dropReferent(uri, reading){
        try { if (!window.LinkReferent) await window.gh.load('kits/link-referent.js'); } catch (e) { return null; }
        const LR = window.LinkReferent;
        if (!LR) return null;
        // A walkthrough's record is read through lib/kits/look.js, which boots
        // only on an address that runs one.
        if (LR.lookIdOf(new URL(uri, location.href)) && !window.Look?.record) { try { await window.gh.load('kits/look.js'); } catch (e) {} }
        return LR.resolve(uri, reading, {
          hub: this.ROUTES_REPO, registry: this.REGISTRY_REPO,
          gh: (repo, ref) => window.GH ? new window.GH({ token: window.TOKEN || '', repo, ...(ref ? { ref } : {}) }) : null,
          look: window.Look?.record ? (id) => window.Look.record(id) : null,
          routes: () => this.dropRoutes(),
          viewIcon: (key) => this.viewIconOf(key),
        });
      },
      // docs/app-routes.csv's rows, read once a page: the Map's manifest when it
      // is loaded, else the file itself from the hub's main.
      async dropRoutes(){
        if (this.routeManifest?.routes) return this.routeManifest.routes;
        if (!this._dropRoutes) this._dropRoutes = window.GH.job('Names of the views', 'tap', async () => {
          const gh = new window.GH({ token: window.TOKEN || '', repo: this.ROUTES_REPO, ref: 'main' });
          return window.Csv.rows((await gh.get('docs/app-routes.csv')).text);
        }).catch(e => {
          window.__note?.(e, { where: 'kits/shell-intake.js', why: 'A dropped link is not described by its view' });
          this._dropRoutes = null;
          return [];
        });
        return this._dropRoutes;
      },
      // A session's claude.ai address, when the id is the full one.
      sessionElsewhere(id){
        return /^session_/i.test(id || '') ? { link: window.RepoAddress.session(id), linkLabel: 'Open on claude.ai' } : {};
      },
      sessionUnpublished(id, why){
        return { ...(why ? { state: 'unchecked', note: why } : { state: 'missing', note: 'No published record yet; records appear when a session stops.' }), ...this.sessionElsewhere(id) };
      },
      // A sessions-cache row as the card's rows (kits/repo-sessions-cache.js
      // writes the row): title, record id, dates, length, state and repos.
      sessionFacts(row){
        const when = (t) => String(t || '').replace('T', ' ').replace(/:\d\d(\.\d+)?Z$/, 'Z');
        const m = Number(row.mins) || 0;
        const span = m >= 1440 ? Math.floor(m / 1440) + ' d ' + Math.floor(m % 1440 / 60) + ' h'
          : m >= 60 ? Math.floor(m / 60) + ' h ' + (m % 60) + ' min' : m ? m + ' min' : '';
        // A record carries a title once the dated export names it; until then
        // the opening ask's first line says what the session was for.
        return [
          row.title ? ['Title', row.title] : ['Ask', String(row.ask || '').split('\n')[0].slice(0, 120)],
          ['Record', row.id], ['Started', when(row.started)], ['Ended', when(row.ended)], ['Length', span],
          ['State', row.state || ''], ['Repos', (row.attached || []).join(', ')],
        ].filter(([, v]) => v);
      },
      // Open a route the way look:route opens a walkthrough's next stop: push the
      // entry, so Back returns to where the link was handed over, then route
      // through the one dispatch boot and popstate share. Returns whether the
      // link was taken.
      async openLinkRoute(r){
        if (!r) return false;
        if (r.kind === 'app') {
          if (!r.here) { location.assign(r.href); return true; }
          history.pushState(null, '', r.href);
          await this.restoreFromUrl();
          // A walkthrough the link carries starts, even when its keys are the
          // ones a finished run left in the address, which the kit's own watch on
          // the address takes as no change (lib/kits/look.js, follow). Before the
          // kit has loaded there is no Look; gh-boot loads it for the push above.
          window.Look?.arrive?.();
          return true;
        }
        if (r.kind === 'address') return this.openAddress(r.addr);
        if (r.kind === 'session') return await this.openSessionByAgent(r.agent);
        if (r.kind === 'session-short') {
          if (await this.openSessionByShort(r.id, { report: r.report && !r.fallback })) return true;
          return this.openLinkRoute(r.fallback);
        }
        if (r.kind === 'branch') {
          const b = this.placeBranch(r);
          return b ? this.openBranchSpec(b.repo, b.name) : false;
        }
        return false;
      },
      // The route a drop carries, read synchronously: a DataTransfer's data is
      // readable only while its event is dispatching, so nothing may await before
      // this, and a drop that resolves to null goes on to the Stage untouched.
      droppedRoute(dt){
        if (!this.dragIsLink(dt)) return null;
        return this.linkRoute(window.LinkRoute?.firstUri(dt.getData('text/uri-list')), 'drop');
      },
      // A paste anywhere stages, over the drop's intake. `field` says that it went into a
      // field, which keeps what it can: the rest is offered on the Stage.
      async takePaste(paste, field, intake){
        if (field) return window.StageIntake.takePaste(paste, { editable: true });
        const onStage = this.view === 'stage';
        // AN ADDRESS IS A DESTINATION, NOT CONTENT. Tried before the intake, and
        // only ever declined into it: pasteRoute answers false for everything it
        // does not recognise, so the staging path below is unchanged for every
        // paste that is not one of the four shapes it names.
        if (await this.pasteRoute(paste)) return;
        const { files } = paste, hasFileItems = paste.items.some(item => item.kind === 'file');
        if (files.length === 1 && await this.takeCorrespondenceFile(files[0], 'paste', 'auto', intake)) return;
        if (!files.length && !hasFileItems && await this.takeCorrespondence(this.correspondenceText(paste, intake), { intake })) return;
        const { added } = await window.StageIntake.takePaste(paste);
        if (!added.length || onStage) return;
        this.stageFloor(added);
      },

      // A pasted address opens what it names, by the rules a dropped link has. Text of more
      // than one line, or with a file beside it, is content.
      async pasteRoute(cd){
        if ([...(cd.items || [])].some(i => i.kind === 'file')) return false;
        const text = (cd.getData('text/plain') || '').trim();
        if (!text || /[\r\n]/.test(text)) return false;
        return await this.openLinkRoute(this.linkRoute(text, 'paste'));
      },

      // Open a session by the id claude.ai gives it, or by its record's short id.
      // `report` says whose a miss is: a full id, a bracketed one or a session page link
      // is this estate's own shape, so the miss is explained; a bare short id may be a
      // commit's, so the miss declines to the Stage.
      openSessionByAgent(id){ return this.openSession(id, r => r.agent && r.agent.includes(id), true); },
      openSessionByShort(id, { report = false } = {}){ return this.openSession(id, r => r.id === id, report); },
      async openSession(id, match, report){
        const { row, why } = await this.findSession(match);
        if (row) return this.openSessionRow(row);
        if (!report) return false;
        if (this.receiveUnpublished(id, why)) return true;
        Alpine.store('toast')?.('warning', 'Session ' + id + (why ? ' was not found: ' + why
          : ' has no record in the sessions cache. A session publishes one when it stops, and only with the sessions store checked out.'), 'alert-warning', 6000);
        return true;
      },
      // A SESSION WITH NO RECORD, reached by Go, a paste or a link: the floor
      // panel's reception card says it is not published yet and offers it on
      // claude.ai, in place of an error banner (the owner, 2026-12-11). The toast
      // stays for a page with no launcher.
      receiveUnpublished(id, why){
        const fab = this._fabData();
        if (!fab?.receiveDrop) return false;
        const full = /^session_/i.test(id), uri = full ? window.RepoAddress.session(id) : id;
        fab.receiveDrop({ uri, text: uri,
          reading: { kind: 'session', opens: 'its deck in Sessions (' + id + ')' },
          lookup: this.sessionUnpublished(id, why) });
        return true;
      },

      // One session among the estate's rows, else in the sessions cache. `why` says what
      // kept it from being read.
      async findSession(match){
        const row = dataOf('estate')?.allSessionRows?.find(match);
        if (row) return { row };
        if (!this.hasToken()) return { why: 'The sessions cache needs a GitHub token to read' };
        try {
          const { doc } = await window.GH.job('Look up a session', 'tap', () => window.StateFiles.read(this.registry(), this.cachePath('sessions')));
          return { row: (doc?.rows || []).find(match) };
        } catch (e) {
          window.__note?.(e, { where: 'kits/shell-intake.js', why: 'A session was not looked up' });
          return { why: 'The sessions cache could not be read: ' + window.GH.why(e) };
        }
      },

      // Through sessionSpec, which the address is stamped from and an estate that is
      // not mounted yet opens; the event is for one that is.
      openSessionRow(row){
        this.sessionSpec = row.id;
        this.goSessions();
        document.dispatchEvent(new CustomEvent('web-tools:open-session', { detail: { id: row.id, day: row.day } }));
        return true;
      },

      // A branch address with its repo placed, { repo, name } or null. A short repo name
      // resolves when exactly one estate repo carries it; a bare assistant branch takes
      // the repo of the estate row that holds it, else the browser's repo.
      placeBranch({ repo, name }){
        if (!name) return null;
        if (!repo) {
          const hit = dataOf('estate')?.allBranchRows?.find(r => r.name === name);
          return { repo: hit ? hit.repo : (Alpine.store('browser')?.repo || this.DEFAULT_REPO), name };
        }
        if (!repo.includes('/')) {
          const m = this.estateRepos.filter(r => (r.repo.split('/')[1] || '').toLowerCase() === repo.toLowerCase());
          if (m.length === 1) repo = m[0].repo;
        }
        return repo.includes('/') ? { repo, name } : null;
      },

      // Open a branch in the deck. Through detailSpec, which the address is stamped from
      // and an estate not mounted yet opens; the event is for one that is.
      openBranchSpec(repo, name){
        this.detailSpec = repo + '@' + name;
        this.goBranches();
        document.dispatchEvent(new CustomEvent('web-tools:open-branch-detail', {
          detail: { repo, name }
        }));
        return true;
      },

      // Open what an address names: the app view the estate promotes at that path, with the
      // address's `?query`; a document of a format in docs/formats.csv in that format's
      // page (kits/format-id.js); the file otherwise.
      async openFormat(addr){
        try {
          if (!window.FormatId) await window.gh.load('kits/format-id.js');
          const use = new URLSearchParams(location.search).get('use') || 'main';
          const read = (repo, ref, path) => new window.GH({ token: window.TOKEN, repo, ref }).get(path).then(f => f.text);
          const [text, registry] = await window.GH.job('The page for a document', 'tap', () => Promise.all([
            read(addr.repo, addr.ref || 'main', addr.path),
            read(this.DEFAULT_REPO, use, 'docs/formats.csv'),
          ]));
          const hit = window.FormatId.pick(JSON.parse(text), window.Csv.rows(registry));
          const t = hit && window.FormatId.target(hit.row, window.RepoAddress.fmt(addr));
          if (!t) return false;
          const url = new URL('../' + t, location.href);
          if (use !== 'main') url.searchParams.set('use', use);
          return await this.openLinkRoute(this.linkRoute(url.href, 'paste'));
        } catch (e) {
          window.__note?.(e, { where: 'kits/shell-intake.js', why: addr.path + ' opens as a file' });
          return false;
        }
      },
      async openAddress(addr){
        await this.appViewsReady;
        const key = addr.repo + (addr.ref ? '@' + addr.ref : '') + ':' + addr.path;
        const v = this.appViews.find(x => x.key === key);
        if (v) { this.goAppView(addr.query ? { ...v, query: addr.query } : v); return true; }
        if (/\.(json|surface)$/.test(addr.path) && await this.openFormat(addr)) return true;
        await this.ensureBrowser(addr.repo, addr.ref || undefined);
        if (Alpine.store('browser').repo !== addr.repo) return false;
        this.openFile(addr.path);
        return true;
      },
    };
  },
};
