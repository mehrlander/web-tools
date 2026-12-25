// kits/estate-decks.js: an open branch or session (window.EstateDecks): the strip that
// shows it beside the list it came from, and the swipe deck over the whole view.
//
// A part of the estate (alpineComponents/estate.js, ESTATE_PARTS, which says when it
// opens): its members become the estate's own, so `this` is the estate.
window.EstateDecks = {
  members({ ROW_DECKS, SLIDE_META, WHERE, scrollerOf }) {
    // The strip is sized to the viewport, and the pane's filter rows above it
    // can push its foot below the fold, so it opens scrolled to its own top
    // (its All row). restoreListPlace puts the page back on close.
    // A sticky row of the pane (the Sessions rail's day mark) would then
    // cover the All row, so the scroll backs off by what covers it.
    const stripInView = (root) => {
      const box = root?.closest('[data-at]');
      if (!box || box.getBoundingClientRect().bottom <= window.innerHeight) return;
      box.scrollIntoView({ block: 'start', behavior: 'instant' });
      const r = box.getBoundingClientRect();
      let e = document.elementFromPoint(r.left + 8, r.top + 4);
      if (!e || box.contains(e)) return;
      while (e.parentElement && !/sticky|fixed/.test(getComputedStyle(e).position)) e = e.parentElement;
      const s = scrollerOf(box);
      if (s) s.scrollTop -= e.getBoundingClientRect().bottom - r.top + 8;
    };
    // The kind's icon at the head of a strip's head row, as Inquiries leads
    // its head with the record's mark.
    const stripIcon = (icon) => `<i class="ph ${icon} mr-2 flex-none text-lg text-base-content/60" aria-hidden="true"></i>`;
    const rowDeck = (h) => { if (h) ROW_DECKS.add(h); return h; };
    // A deck whose kit did not load never opened, and the tap is told so.
    const deckFailed = (e, what) => {
      window.__note?.(e, { where: WHERE, why: 'The ' + what + ' does not open' });
      Alpine.store('toast')?.('warning-circle', 'Could not open the ' + what + ': ' + (e?.message || e), 'alert-error', 5000);
    };
    return {
      // The list follows the deck: a step to a row past the list's page grows
      // the page to hold it, and the marked row scrolls into view. Only while
      // docked, so a list behind a full-pane deck is not scrolled unseen.
      followOpenRow(kind){
        if (document.documentElement.dataset.deckPane !== 'dock') return;
        if (kind === 'branch' && this.detailRow){
          const k = this.detailRow.repo + '/' + this.detailRow.name;
          const i = this.openRows.findIndex(r => r.repo + '/' + r.name === k);
          if (i >= this.branchShowN) this.branchShowN = i + 1;
        }
        if (kind === 'session' && this.sessionDeckRow){
          const id = this.sessionDeckRow.id;
          const n = this.sessionNodes.find(n => n.row?.id === id);
          if (n) this.revealSessionNode(n.key);
        }
        // The DOCUMENT, not $root: a row opened from inside a nested x-data
        // (a session's branch tile) runs this with that tile as its root, and
        // the marked row is outside it. One list is on screen at a time.
        this.$nextTick(() => {
          const el = [...document.querySelectorAll('[data-part="item"][aria-current="true"]')]
            .find(e => e.offsetParent);
          el?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
        });
      },
      // A GitHub blob URL for a path the record captured. The record stores
      // "<checkout>/<rest>" and names the checkout's branch in `repos`; the
      // estate supplies the owner. Read at the branch the session was ON, since
      // a file opened during a session is the version that session saw, not
      // whatever main holds now; the default branch is the fallback, which is
      // the merged case.
      //
      // Empty where the checkout resolves to no estate repo, and empty is the
      // right answer: the Files pane renders a row with no link rather than one
      // that 404s.
      sessionFileUrl(row, path){
        const slash = String(path || '').indexOf('/');
        if (slash < 0) return '';
        const name = path.slice(0, slash), rel = path.slice(slash + 1);
        const { repo, branch } = this.rowCheckout(row, name);
        return repo && rel ? window.RepoAddress.github.blob(repo, branch || this.defOf(repo), rel) : '';
      },
      // The same chips for a SESSION: every page its branches changed, folded
      // into one strip and deduplicated, since two branches of one session
      // working the same framed view resolve to one address.
      //
      // The list pane does not use this and should not: a session card draws
      // its branch tiles, and each tile carries its own chips where the reader
      // can see which branch they belong to. The DETAIL draws no tiles, so this
      // is what the strip there is built from.
      sessionPages(row){
        const out = [], seen = new Set();
        for (const b of this.sessionBranchesById.get(row?.id) || []){
          for (const t of this.branchPages(b)){
            if (seen.has(t.url)) continue;
            seen.add(t.url);
            out.push(t);
          }
        }
        return out;
      },
      // record id -> the branch rows placed under it, off the one join the pane
      // already makes. Rebuilt per read like sessionTree itself, so it is for
      // the deck's per-slide mount rather than for a list row's render.
      get sessionBranchesById(){
        const m = new Map();
        for (const n of this.sessionTree.nodes){
          if (n.kind === 'record') m.set(n.id, n.children);
        }
        return m;
      },
      // `door`: the takeover opened from the strip's head as a full view of
      // the same rows, over the strip, which stays open under it.
      async mountSessionDeck(replace, door = false){
        const rows = this.sessionDeck?.rows || [];
        if (!rows.length) return;
        // The slide loads the kits it draws with, and says so where one does not.
        try { await gh.load('kits/swipe-deck.js'); }
        catch (e) {
          deckFailed(e, 'session');
          if (this.sessionDeck?.rows === rows) { this.sessionDeck = null; this.stampSession(); }
          return;
        }
        if (this.sessionDeck?.rows !== rows) return; // closed or replaced while loading

        const store = this.registry();
        // Two either side, the same reading-ahead branch-brief does: the next
        // record is already in flight when the reader swipes.
        const near = (i) => [rows[i - 1], rows[i + 1]].filter(Boolean)
          .map(r => ({ id: r.id, day: r.day }));
        const keys = [];
        // Consumed HERE and cleared at once, so a `&pane=` or `&card=` is what
        // one link asked for and not a mode the deck stays in. Same seam, same
        // clearing, as the branch deck's `_openFiles`.
        let openAt = this._openCard; this._openCard = null;
        const openIndex = this.sessionDeck.i;
        // The place the address asked for, held until the slide reports its
        // own (onPlace), so the first stamp keeps &itemtab= and &at=.
        const askedRow = rows[openIndex];
        if (askedRow && (openAt?.pane || openAt?.at))
          this.sessionDeck = { ...this.sessionDeck, places: { ...this.sessionDeck.places,
            [askedRow.id]: { tab: openAt.at && !openAt.pane ? 'turns' : openAt.pane || '', at: openAt.at || '' } } };
        const render = (i, slide, ctx) => {
          const r = rows[i];
          if (!r) return;
          const initial = i === openIndex ? openAt : null;
          if (initial) openAt = null;
          const key = keys[i] = '__sessionSlide_' + (this._sSeq = (this._sSeq || 0) + 1);
          // The options travel through a keyed global rather than being written
          // into the x-data attribute, for the reason cardOpts documents: inside
          // an x-data expression Alpine puts every registered component name in
          // scope, so a bare `repo` would resolve to the repo DATA PROVIDER
          // rather than to a string.
          window[key] = {
            id: r.id, day: r.day, repo: store, framed: true,
            compact: !!this.sessionDeck?.compact,
            // The deck's header for this slide: the brief puts its facts line
            // and its search there (swipe-deck setChrome), as the branch
            // deck's slides put their state and file deck.
            chrome: ctx?.setChrome,
            // A record's file paths are checkout-prefixed and name no owner, so
            // the store cannot link them and this is the only place that can:
            // the estate knows which owner/repo each checkout is, and the row
            // knows which branch the session was on there.
            fileHref: (path) => this.sessionFileUrl(r, path),
            find: this.sessionDeck?.finds?.[r.id] || '',
            // Only the slide the address named opens on a pane it did not
            // choose, the same rule the branch deck applies to its own
            // `_openFiles` seam and for the same reason.
            ...(initial || {}),
            // The whole row, lent so the slide's title and facts strip are
            // right in its first frame rather than after the record lands.
            // Provisional by contract: the record overwrites every one of them.
            facts: { ...r, title: this.sessionLabel(r) },
            // The pages this session's branches changed, lent like the facts
            // and for the same reason: the slide cannot compute them. A record
            // names the checkouts and the branches, and the crawl names what
            // each branch changed, and only the estate holds both.
            pages: this.sessionPages(r),
            warm: near(i),
            onMeta: (m) => this.onSessionSlideMeta(i, m),
            // The tab and turn the reader has on screen, kept per session so
            // a swipe back finds its own, and stamped while the slide is the
            // active one (&itemtab=, &at=).
            onPlace: (place) => {
              if (this.sessionDeck?.rows !== rows) return;
              this.sessionDeck = { ...this.sessionDeck,
                places: { ...this.sessionDeck.places, [r.id]: { tab: place?.tab || '', at: place?.at || '' } } };
              if (this.sessionDeck.i === i) this.stampSession();
            },
            onFind: (find) => {
              // Neighbours mount eagerly. A replaced or inactive slide must
              // never rewrite the active record's address.
              if (this.sessionDeck?.rows !== rows) return;
              find = String(find || '').trim();
              const active = this.sessionDeck.i === i;
              this.sessionDeck = { ...this.sessionDeck,
                ...(active ? { find } : {}), finds: { ...this.sessionDeck.finds, [r.id]: find } };
              if (active) this.stampSession();
            },
          };
          const el = document.createElement('div');
          el.className = 'h-full overflow-y-auto';
          el.setAttribute('x-data', `sessionBrief(window.${key})`);
          slide.append(el);
          window.Alpine.initTree(el);
        };

        if (!door && this.sessionStripHere() && await this.mountSessionStrip(rows, render, keys)) return;

        // The deck pushes the one reader entry. Leave its parent at the list,
        // including on a cold link, then stamp the reading into the new entry.
        if (!replace && !door) window.__app?.setSession?.('');
        this._sDeck = rowDeck(window.swipeDeck.open({
          count: rows.length, start: this.sessionDeck.i, render, replace: !!replace,
          slideScroll: false,
          innerClass: 'h-full w-full min-w-0',
          // Emptying the slide is enough for Alpine to destroy the view, but
          // the options object would outlive it on `window` and keep the row,
          // its warm list and this component's closure reachable.
          release: (i) => { if (keys[i]) { delete window[keys[i]]; keys[i] = null; } },
          ...this.sessionChrome(this.sessionDeck.i),
          index: (i) => {
            const c = this.sessionChrome(i);
            return { title: c.title || '', subtitle: c.subtitle || '', icon: c.icon };
          },
          actions: [{ icon: 'ph-link', title: 'Copy a link that opens this session here',
                      onClick: () => this.copySessionDeckLink() }],
          onClose: () => {
            this._sDeck = null;
            // The full view leaves the strip on the session it closed on.
            if (door && this._sStrip) {
              const r = this.sessionDeckRow;
              if (r) this._sStrip?.show(r.id);
              this.stampSession();
              return;
            }
            if (this.sessionDeck) { this.sessionDeck = null; this.stampSession(); }
          },
        }));
        this._sDeck.deck.onSlide((i) => this.onSessionDeckSlide(i));
        this.stampSession();
      },
      // The strip head's door: the takeover over the strip, on its session.
      openSessionFull(){
        if (this.sessionDeck && !this._sDeck) this.mountSessionDeck(false, true);
      },
      // Resolves whether the strip took the open; without its kit the
      // takeover opens instead. mountStrip's twin.
      async mountSessionStrip(rows, render, keys){
        try {
          for (const k of ['kits/drag-splitter.js', 'kits/linked-swiper.js']) await gh.load(k);
        } catch (e) { console.warn('session strip:', e?.message || e); }
        if (!window.linkedSwiper || !await this.openPart('sessions')) return false;
        if (!this.sessionDeck || this.sessionDeck.rows !== rows) return true;   // closed or replaced while loading
        this.sessionStripAccent = Object.fromEntries(this.sessionNodes.filter(n => n.row).map(n => [n.row.id, this.sessionAccent(n)]));
        this.sessionStripRows = rows;
        this.sessionStrip = true;
        await this.$nextTick();
        const root = this.$refs.sStrip, list = this.$refs.sStripList, card = this.$refs.sStripCard;
        if (!root || !list || !card || !this.sessionDeck || this.sessionDeck.rows !== rows) return true;
        const ids = rows.map(r => r.id);
        const at = id => ids.indexOf(String(id));
        // The head row's titles, read here and not in head(): a slide's
        // setChrome repaints the head from inside the slide's own effect, and
        // a row read there makes the effect depend on it. sessionLabel reads
        // the live row, and the two would feed each other until the page hangs.
        // A label that is a branch name drops its `claude/` as the Branches
        // head does, so the slug keeps its room beside the facts.
        const titles = rows.map(r => this.branchShort(this.sessionLabel(r) || '') || r.id);
        this._sStripKeys = keys;
        this._sStrip = window.linkedSwiper.attach({
          root, list, detail: card, key: 'srow', noun: 'session',
          dragSplitter: 'web-tools:sessions-strip', listMax: 'max-h-[36dvh]',
          ids: () => ids,
          sel: () => ids[this.sessionDeck?.i ?? 0],
          head: ({ i, n, tight }) => stripIcon('ph-terminal-window')
            + window.linkedSwiper.head({ title: titles[i] || '' }, i, n, 'session', { tight, deck: true }),
          deck: () => this.openSessionFull(),
          // The takeover's render, as is: the slide is the same sessionBrief,
          // and the strip's setChrome takes its facts line and find.
          body: (id, el, sub, ctx) => { render(at(id), el, ctx); },
          release: (i) => { if (keys[i]) { delete window[keys[i]]; keys[i] = null; } },
          slideScroll: false, slidePad: 'p-0', innerClass: 'h-full w-full min-w-0',
          onPick: (id) => this.onSessionStripPick(at(id)),
        });
        stripInView(root);
        return true;
      },
      // The strip moved: the record and the address follow, as they follow
      // a swipe in the takeover (onSessionDeckSlide).
      onSessionStripPick(i){
        if (!this.sessionDeck || i < 0 || i === this.sessionDeck.i) return;
        const row = this.sessionDeck.rows[i];
        this.sessionDeck = { ...this.sessionDeck, i, find: this.sessionDeck.finds?.[row?.id] || '' };
        this.stampSession();
      },
      onSessionDeckSlide(i){
        if (!this.sessionDeck || i === this.sessionDeck.i) return;
        const row = this.sessionDeck.rows[i];
        this.sessionDeck = { ...this.sessionDeck, i, find: this.sessionDeck.finds?.[row?.id] || '' };
        this.stampSession();                             // the address follows the swipe
        this.followOpenRow('session');                   // and so does the list
        if (row) this._sStrip?.show(row.id);             // and the strip under a full view
        this.dressSessionDeck(i);
      },
      dressSessionDeck(i){
        const c = this.sessionChrome(i);
        this._sDeck?.setTitle?.(c.title);
        this._sDeck?.setSubtitle?.(c.subtitle);
        this._sDeck?.setLink?.(c.link || null);
      },
      // What a slide's record says of itself, kept by session: slides either
      // side of the one on screen load ahead, and are named when swiped to.
      onSessionSlideMeta(i, m){
        const r = this.sessionDeck?.rows[i];
        if (!r || !m) return;
        SLIDE_META.set(r.id, m);
        if (i === this.sessionDeck.i) this.dressSessionDeck(i);
      },
      sessionDeckLink(){
        const r = this.sessionDeckRow;
        if (!r) return '';
        // The tab and turn on screen, as the shell stamps them.
        const { tab = '', at = '' } = this.sessionDeck.places?.[r.id] || {};
        return this.viewLink('sessions', { item: r.id, find: this.sessionDeck.find, itemtab: tab, at: tab === 'turns' ? at : '' });
      },
      async copySessionDeckLink(){
        const url = this.sessionDeckLink();
        if (!url) return;
        return this.copyText(url, 'Link to this session copied');
      },
      // The repo's own declared mark (its estate card icon), so a row is
      // identifiable before its name is read, or a neutral glyph for a repo that
      // declares none or whose card has not loaded.
      repoIcon(repo){
        return this.repoEntry(repo)?.icon || 'ph-bookmark-simple';
      },
      // `door`: the takeover opened from the strip's head as a full view of
      // the same rows, over the strip, which stays open under it.
      async mountDeck(replace, door = false){
        const rows = this.detail?.rows || [];
        if (!rows.length) return;
        // The kits a branch view reads, on first use: the bundle registers the
        // branchBrief component and not the kits.
        // cm6-merge is fileReview's, which the Files pane mounts; the view
        // loads what else it reads itself.
        try {
          for (const k of ['kits/swipe-deck.js', 'kits/subject-channel.js', 'kits/branch-brief.js', 'kits/cm6-merge.js'])
            await gh.load(k);
        } catch (e) {
          deckFailed(e, 'branch');
          if (this.detail?.rows === rows) { this.detail = null; this.stampDetail(); }
          return;
        }
        if (this.detail?.rows !== rows) return;         // closed or replaced while loading

        // Each slide is a live branch view. Three exist at a time, since the
        // deck builds the active slide and its neighbours only, so the cost is
        // the three compares the warm already pays for.
        //
        // The options travel through a keyed global rather than being written
        // into the x-data attribute, for the reason cardOpts documents one file
        // over: inside an x-data expression Alpine puts every registered
        // component name in scope, so a bare `repo` would resolve to the repo
        // DATA PROVIDER rather than to a string.
        const near = (i) => [rows[i - 1], rows[i + 1]].filter(Boolean)
          .map(r => ({ repo: r.repo, branch: r.name, base: r.def || '' }));
        // Which global each built slide is holding, so `release` can let it go.
        // Emptying the slide is enough for Alpine to destroy the view, but the
        // options object would outlive it on `window` and keep the whole row,
        // its warm list and this component's closure reachable.
        const keys = [];
        // Consumed HERE and cleared at once, so a filter is what one tap asked
        // for and not a mode the deck stays in. The closure keeps it for the
        // slide that was tapped; every other slide is an ordinary branch view.
        const openFiles = this._openFiles; this._openFiles = null;
        const render = (i, slide, ctx) => {
          const r = rows[i];
          if (!r) return;
          const key = keys[i] = '__branchSlide_' + (this._slideSeq = (this._slideSeq || 0) + 1);
          window[key] = {
            // The base is never left empty: the slide compares against it, and
            // `compare/...branch` is not a comparison. A row from the list
            // carries its repo's default branch; a row nothing built falls back
            // to the cache's, exactly as pages/branch.html resolves it.
            repo: r.repo, branch: r.name, base: r.def || this.defOf(r.repo),
            // The crawled tip, so the slide addresses its tree by SHA rather
            // than percent-encoding a branch name with a slash in it.
            sha: r.sha || '',
            pr: r.pr ? String(r.pr.number) : '',
            framed: true, warm: near(i),
            // What this list already knows, lent to the slide so its head is
            // right before the compare is read. The slide defers that read
            // until the reader opens Files, and without these the ahead,
            // behind, lifespan and state would all sit at "?" on a branch the
            // crawl measured minutes ago. Provisional by contract: the compare
            // overwrites every one of them when it lands.
            facts: { ahead: r.ahead, behind: r.behind, firstDate: r.first || '',
                     lastDate: r.date || '', sessions: r.sessions || [],
                     // The crawl reads a row's sessions off the same compare
                     // this page would run, so the row knows whether they are
                     // exact and the slide should not assume they are not.
                     sessionsExact: !!r.sessionsExact },
            // The content verdict on the same provisional contract as `facts`:
            // the crawl already measured it, so the slide's Files strip is
            // right in its first frame and its missing filter is exact before
            // any tree is read. The slide re-measures and replaces it, which is
            // what keeps a cold pages/branch.html able to show the same thing.
            scan: this.verdictOf(r),
            // The repo's showing declaration, so the slide's own Look row picks
            // the framed address where one is declared. A cold pages/branch.html
            // is lent nothing and keeps the per-page toss it always drew.
            showing: this.showingOf(r.repo),
            pages: r.pages || [],
            stats: r.stats || null,
            autoCompare: i === this.detail?.i,
            // Only the slide the tap named opens on a pane it did not choose.
            // `detail?.i`, because a render can land after closeDetail() has
            // nulled it: close leaves through history and the deck's own
            // teardown is a tick behind. It never threw while `openFiles` was
            // set by the verdict chip alone, since the left side short-circuited
            // on every ordinary open; a deep link sets it too, which made the
            // right side reachable and turned a late render into a dead slide.
            ...(openFiles && i === this.detail?.i ? openFiles : {}),
            onMeta: (m) => this.onSlideMeta(i, m),
            onSubject: (sub) => this.onSlideSubject(i, sub),
            // The slide's facts row goes into this deck's header (swipeDeck.open's
            // setChrome), beside the copy-link action below.
            chrome: ctx?.setChrome,
            // The sessions cache rows, which name the slide's sessions in its
            // session menu (kits/session-marks.js). A getter, so the menu
            // follows the rows when they land after the slide.
            sessionRows: () => this.sessionRows_,
          };
          const el = document.createElement('div');
          el.className = 'h-full';        // the view pins a head and scrolls a pane
          el.setAttribute('x-data', `branchBrief(window.${key})`);
          slide.append(el);
          window.Alpine.initTree(el);
        };

        if (!door && this.stripHere() && await this.mountStrip(rows, render, keys)) return;

        // A takeover leaves the list's entry at the list and stamps the branch
        // into the entry it pushes, so Back leaves it in one step.
        if (!door && !replace) window.__app?.setDetail?.('');
        this._deck = rowDeck(window.swipeDeck.open({
          count: rows.length, start: this.detail.i, render, replace: !!replace,
          // The branch view pins its own head and scrolls its own pane, so the
          // slide hands it the vertical axis rather than wrapping it in a
          // second scroller.
          slideScroll: false,
          innerClass: 'h-full w-full min-w-0',
          release: (i) => {
            if (keys[i]) { delete window[keys[i]]; keys[i] = null; }
            // The report goes with the slide. A stale one would name a document
            // that is no longer built, and returning to that slide re-renders it
            // and reports again. Over the strip, the strip's slide still holds it.
            if (!door) delete this._slideSubject[i];
          },
          ...this.deckChrome(this.detail.i),
          // The contents, off the same chrome every slide already sets: the
          // branch's slug, its repo and PR number, its repo mark. The set here
          // is however many branches the filter left open, which routinely
          // outruns the pager's dots, and the rows are the list the reader
          // tapped in to get here.
          index: (i) => {
            const c = this.deckChrome(i);
            return { title: c.title || '', subtitle: c.subtitle || '', icon: c.icon };
          },
          actions: [{ icon: 'ph-link', title: 'Copy a link that opens this branch here',
                      onClick: () => this.copyDetailLink() }],
          // Fires however the reader left: ✕, Back, Escape, or a parent deck
          // cascading. Guarded so the closeDetail path below, which clears
          // first and asks the deck to close second, does not stamp twice.
          onClose: () => {
            this._deck = null;
            // Puts back whatever the drawer was pointed at before the deck
            // opened, which is this shell's own page.
            this._bChan?.release(); this._bChan = null;
            // The full view leaves the strip on the branch it closed on.
            if (door && this._strip) {
              const r = this.detailRow;
              if (r) this._strip?.show(r.repo + '@' + r.name);
              this.stampDetail();
              this.announceDeckSubject();
              return;
            }
            this._slideSubject = {};
            if (this.detail) { this.detail = null; this.stampDetail(); }
            window.__app?.setDeck?.('');
          },
        }));
        this._deck.deck.onSlide((i) => this.onDeckSlide(i));
        if (!door) this.stampDetail();
      },
      // The strip head's door: the takeover deck over the strip, on the
      // branch the strip shows.
      openBranchFull(){
        if (this.detail && !this._deck) this.mountDeck(false, true);
      },
      // Resolves whether the strip took the open; without its kit the
      // takeover opens instead.
      async mountStrip(rows, render, keys){
        try {
          for (const k of ['kits/drag-splitter.js', 'kits/linked-swiper.js']) await gh.load(k);
        } catch (e) { console.warn('branch strip:', e?.message || e); }
        // The strip's place is in the pane's markup.
        if (!window.linkedSwiper || !await this.openPart('branches')) return false;
        if (!this.detail || this.detail.rows !== rows) return true;   // closed or replaced while loading
        this.branchStripRows = rows;
        this.branchStrip = true;
        await this.$nextTick();
        const root = this.$refs.bStrip, list = this.$refs.bStripList, card = this.$refs.bStripCard;
        if (!root || !list || !card || !this.detail || this.detail.rows !== rows) return true;
        const ids = rows.map(r => r.repo + '@' + r.name);
        const at = id => ids.indexOf(String(id));
        // Read here, not in head(), for the reason mountSessionStrip gives.
        const names = rows.map(r => ({ code: this.repoShort(r.repo), title: this.branchShort(r.name) }));
        this._stripKeys = keys;
        this._strip = window.linkedSwiper.attach({
          root, list, detail: card, key: 'brow', noun: 'branch',
          dragSplitter: 'web-tools:branches-strip', listMax: 'max-h-[36dvh]',
          ids: () => ids,
          sel: () => ids[this.detail?.i ?? 0],
          // The head row Inquiries draws: the kind's icon, then the kit's
          // title, arrows and door.
          head: ({ i, n, tight }) => stripIcon('ph-git-branch')
            + window.linkedSwiper.head(names[i] || {}, i, n, 'branch', { tight, deck: true }),
          deck: () => this.openBranchFull(),
          // The deck's render, as is: the slide is the same branchBrief, and
          // the strip's setChrome takes its facts row.
          body: (id, el, sub, ctx) => { render(at(id), el, ctx); },
          release: (i) => {
            if (keys[i]) { delete window[keys[i]]; keys[i] = null; }
            delete this._slideSubject[i];
          },
          slideScroll: false, slidePad: 'p-0', innerClass: 'h-full w-full min-w-0',
          onPick: (id) => this.onStripPick(at(id)),
        });
        this.announceDeckSubject();
        stripInView(root);
        return true;
      },
      // The strip moved: the address, the subject and the compare follow, as
      // they follow a swipe in the deck (onDeckSlide).
      onStripPick(i){
        if (!this.detail || i < 0 || i === this.detail.i) return;
        this.detail = { ...this.detail, i, pane: '' };
        this.stampDetail();
        this.announceDeckSubject();
        requestAnimationFrame(() => {
          const track = this.$refs.bStripCard?.querySelector('[data-ls="body"]')?.firstElementChild;
          const slideRoot = track?.children?.[i]?.querySelector?.('[x-data*="branchBrief"]');
          const bData = slideRoot && window.Alpine?.$data?.(slideRoot);
          if (bData?.brief?.pending) bData.ensureCompare();
        });
      },
      // The reader moved. Everything the shell owns about position follows from
      // here: the record the address is stamped from, and the header, which
      // names a different branch on every slide. Split out of the deck's
      // callback so it is one named thing rather than a closure, and so a test
      // can say "the reader is on slide 2" without also having to make jsdom
      // believe in scrolling.
      onDeckSlide(i){
        if (!this.detail || i === this.detail.i) return;
        // `pane` belongs to the slide being left, so it is dropped here rather
        // than carried: the next slide reports its own on mount, and a pane
        // held across a step would stamp a link claiming a branch opened on a
        // pane it never chose.
        this.detail = { ...this.detail, i, pane: '' };
        this.stampDetail();                            // the address follows the swipe
        this.followOpenRow('branch');                  // and so does the list
        const r = this.detail.rows[i];                 // and the strip under a full view
        if (r) this._strip?.show(r.repo + '@' + r.name);
        this.dressDeck(i);
        this.announceDeckSubject();
        const slideRoot = this._deck?.deck?.track?.children?.[i]?.querySelector?.('[x-data*="branchBrief"]');
        if (slideRoot && window.Alpine?.$data) {
          const bData = window.Alpine.$data(slideRoot);
          if (bData?.brief?.pending) bData.ensureCompare();
        }
      },
      // ── Which document the reader is on ───────────────────────────────────
      //
      // A branch slide presents its readable files in a strip, and which panel
      // of that strip is showing is chosen INSIDE the slide. Nothing out here
      // can derive it, and neither can the sidebar: it builds its layer strip
      // by walking live frames, and a markdown panel is a div in this document
      // rather than a frame, so the walk names app/index.html and stops two
      // levels short of the reader. What it costs is the drawer's compare bar,
      // which is gated on a subject having announced a BASE, while the slide
      // mounts reading cards that each subscribe to the answer that bar
      // publishes on web-tools:compare-ref.
      //
      // pages/branch.html announces for itself, being the only view on its
      // page. Here the slide reports and this announces, for the reason beside
      // _bChan above.
      onSlideSubject(i, sub){
        this._slideSubject[i] = sub || null;
        if (i === this.detail?.i) this.announceDeckSubject();
      },
      // ONLY WHILE THIS DECK IS THE TOP OF THE STACK. Drilling into the file
      // deck puts a deck over this one, and that deck opens its own channel
      // over this one's: announcing underneath would overwrite the file the
      // reader drilled to. The file deck restores this announcement when it
      // closes, so there is nothing to re-say on the way back.
      //
      // ASKED, NOT COMPARED. `swipeDeck.top() === this._deck` reads right and
      // is always false: the handle is held in Alpine state, so `this._deck` is
      // a reactive PROXY of the object the kit put on its stack, and a proxy is
      // never identical to its target. The kit answers the question itself, on
      // the same predicate its own key and Back handlers use. It is a GETTER,
      // so there are no parentheses and `onTop()` throws.
      announceDeckSubject(){
        const stripOn = !!this._strip && !window.swipeDeck?.top?.();
        if (!stripOn && (!this._deck || !this._deck.onTop)) return;
        const sub = this._slideSubject[this.detail?.i];
        if (!sub) {
          // This slide presents nothing readable, so the drawer goes back to
          // the shell rather than keeping the last slide's document.
          this._bChan?.release(); this._bChan = null;
          return;
        }
        if (!this._bChan) {
          if (!window.subjectChannel) return;   // the chain above failed; nothing to do
          // Bridged for the same reason the file deck bridges: inside a toss
          // this shell runs in the FRAME and the fab hearing the announcement
          // is one window up, so the pair it publishes has to come back down to
          // the cards reading it.
          this._bChan = window.subjectChannel.open({ bridge: true });
        }
        this._bChan.announce(sub);
      },
      // What the header says about a row: the repo, the branch and its pull
      // request, open or not, off the cache, with the state the slide has read
      // where it is no longer open.
      deckChrome(i){
        const r = (this.detail?.rows || [])[i];
        if (!r) return {};
        const m = SLIDE_META.get(r.repo + '@' + r.name), n = m?.pr || this.rowPR(r)?.number || 0;
        return {
          // The last segment, the way the file deck titles a file by its
          // filename and leaves the directory to the crumb. Every branch here
          // is `claude/<slug>`, and a header at phone width has room for one
          // of the two: the slug is the half that distinguishes. The full name
          // is written once, in full, on the slide's own identity line.
          title: this.branchShort(r.name),
          subtitle: [this.repoShort(r.repo), n ? '#' + n : '', m?.prState && m.prState !== 'open' ? m.prState : ''].filter(Boolean).join(' · '),
          icon: this.repoIcon(r.repo) || 'ph-git-branch',
          link: n ? { href: this.prUrl(r.repo, n), icon: 'ph-git-pull-request',
                      title: 'Pull request #' + n } : null,
        };
      },
      dressDeck(i){
        const c = this.deckChrome(i);
        if (!this._deck || !c.title) return;
        this._deck.setTitle(c.title);
        this._deck.setSubtitle(c.subtitle);
        this._deck.setIcon(c.icon);
        this._deck.setLink(c.link);
      },
      // What a slide has read of its branch, kept by branch: slides either side
      // of the one on screen load ahead, and are named when swiped to. The pane
      // it settled on is for detailLink(), and is the open slide's alone.
      onSlideMeta(i, m){
        const r = this.detail?.rows[i];
        if (!r || r.repo !== m?.repo || r.name !== m?.branch) return;
        if (m.pr) SLIDE_META.set(r.repo + '@' + r.name, m);
        if (i !== this.detail.i || !(this._deck || this._strip)) return;
        this.detail.pane = m.pane || '';
        if (m.pr) this.dressDeck(i);
      },
      detailLink(){
        const r = this.detailRow;
        if (!r) return '';
        // The pane rides too, so a link copied on Files opens Files; the slide
        // reports it (onSlideMeta). Never the file, which is a level below the
        // address this button names.
        return this.viewLink('branches', { item: r.repo + '@' + r.name, pane: this.detail.pane === 'files' ? 'files' : '' });
      },
      copyDetailLink(){
        const url = this.detailLink();
        return url && this.copyText(url, 'Link to this branch copied');
      },
    };
  },
};
