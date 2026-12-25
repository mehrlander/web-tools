// kits/estate-decks.js: an open row of a list (window.EstateDecks), a branch or a session:
// the strip that shows it beside the list it came from, and the swipe deck over the whole
// view. One way for every list. A list that opens its rows this way has an entry in ITEMS
// (alpineComponents/estate.js: its rows, their names and its address), one in SLIDES below
// (what a slide of it is), its row in `seats`, and `strips.<pane>` seated in its pane.
//
// A part of the estate (alpineComponents/estate.js, ESTATE_PARTS, which says when it
// opens): its members become the estate's own, so `this` is the estate.
window.EstateDecks = {
  members({ ITEMS, ROW_DECKS, SLIDE_META, WHERE, onceShown, scrollerOf }) {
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
    const rowDeck = (h) => { if (h) ROW_DECKS.add(h); return h; };
    // What a slide of each list is. `v` is the estate, `r` a row.
    //   box       its markup, over the global that holds its options. The component is
    //             named there in full: build-app.mjs reads an x-data to know what to ship
    //   key       the attribute that names its row in the strip's list: data-<key>
    //   kits      what that needs that it does not load itself
    //   options   given an open's rows, what the slide of one is handed. It takes what the
    //             open was asked for (_openFiles, _openCard) and clears it, so that is
    //             what one tap or link asked and not a mode the deck stays in
    //   warm      what the slides either side are told of it, to read ahead
    //   head      its name in the strip's head row: { code, title }
    //   chrome    what the deck's header says of it, with what its slide has read, `m`
    //   says      whether a slide's report is of this row (onSlideMeta)
    //   link      what its address holds beside its name
    //   step      what a move to it changes in the open's record
    //   reveal    grows the list to hold its row
    //   accent    each row's rail in the strip's list, where it is read once
    //   arrived   what else follows the reader to one, and `left` what goes with one
    //   shown     what its own component does once it is the one on screen
    const SLIDES = {
      branches: {
        noun: 'branch', icon: 'ph-git-branch', key: 'brow',
        box: (opts) => `<div class="h-full" x-data="branchBrief(${opts})"></div>`,   // it pins a head and scrolls a pane
        // cm6-merge is fileReview's, which the Files pane mounts.
        kits: ['kits/subject-channel.js', 'kits/branch-brief.js', 'kits/cm6-merge.js'],
        warm: (r) => ({ repo: r.repo, branch: r.name, base: r.def || '' }),
        head: (v, r) => ({ code: v.repoShort(r.repo), title: v.branchShort(r.name) }),
        options(v) {
          const files = v._openFiles; v._openFiles = null;
          return (r, i) => ({
            // The base is never left empty: the slide compares against it, and
            // `compare/...branch` is not a comparison. A row from the list
            // carries its repo's default branch; a row nothing built falls back
            // to the cache's, exactly as pages/branch.html resolves it.
            repo: r.repo, branch: r.name, base: r.def || v.defOf(r.repo),
            // The crawled tip, so the slide addresses its tree by SHA rather
            // than percent-encoding a branch name with a slash in it.
            sha: r.sha || '',
            pr: r.pr ? String(r.pr.number) : '',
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
            scan: v.verdictOf(r),
            // The repo's showing declaration, so the slide's own Look row picks
            // the framed address where one is declared. A cold pages/branch.html
            // is lent nothing and keeps the per-page toss it always drew.
            showing: v.showingOf(r.repo),
            pages: r.pages || [],
            stats: r.stats || null,
            autoCompare: i === v.items.branches?.i,
            // Only the slide the tap or link named opens on a pane it did not choose.
            // A render can land after the close has emptied `items`.
            ...(files && i === v.items.branches?.i ? files : {}),
            onSubject: (sub) => v.onSlideSubject(i, sub),
            // The sessions cache rows, which name the slide's sessions in its
            // session menu (kits/session-marks.js). A getter, so the menu
            // follows the rows when they land after the slide.
            sessionRows: () => v.sessionRows_,
          });
        },
        chrome: (v, r, m) => {
          const n = m?.pr || v.rowPR(r)?.number || 0;
          return {
            // The last segment, the way the file deck titles a file by its
            // filename and leaves the directory to the crumb. Every branch here
            // is `claude/<slug>`, and a header at phone width has room for one
            // of the two: the slug is the half that distinguishes. The full name
            // is written once, in full, on the slide's own identity line.
            title: v.branchShort(r.name),
            subtitle: [v.repoShort(r.repo), n ? '#' + n : '', m?.prState && m.prState !== 'open' ? m.prState : ''].filter(Boolean).join(' · '),
            icon: v.repoIcon(r.repo) || 'ph-git-branch',
            link: n ? { href: v.prUrl(r.repo, n), icon: 'ph-git-pull-request', title: 'Pull request #' + n } : null,
          };
        },
        says: (r, m) => r.repo === m.repo && r.name === m.branch,
        // The pane rides too, so a link copied on Files opens Files; the slide reports it.
        // Never the file, which is a level below the address this names.
        link: (r, open) => ({ pane: open.pane === 'files' ? 'files' : '' }),
        // `pane` belongs to the slide being left: the next reports its own on mount.
        step: () => ({ pane: '' }),
        reveal: (v, id) => { const i = v.openRows.findIndex(r => ITEMS.branches.id(r) === id); if (i >= v.branchShowN) v.branchShowN = i + 1; },
        arrived: (v) => v.announceDeckSubject(),
        left: (v, i) => { delete v._slideSubject[i]; },
        shown: (view) => { if (view?.brief?.pending) view.ensureCompare(); },
      },
      sessions: {
        noun: 'session', icon: 'ph-terminal-window', key: 'srow',
        box: (opts) => `<div class="h-full overflow-y-auto" x-data="sessionBrief(${opts})"></div>`,
        kits: [],
        warm: (r) => ({ id: r.id, day: r.day }),
        // A label that is a branch name drops its `claude/` as a branch's does.
        head: (v, r) => ({ title: v.branchShort(v.sessionLabel(r) || '') || r.id }),
        options(v, rows) {
          let ask = v._openCard; v._openCard = null;
          const store = v.registry(), first = v.items.sessions.i;
          const place = (id, p) => { v.items.sessions = { ...v.items.sessions, places: { ...v.items.sessions.places, [id]: { tab: p?.tab || '', at: p?.at || '' } } }; };
          // The place the address asked for, held until the slide reports its own
          // (onPlace), so the first stamp keeps &itemtab= and &at=.
          if (ask?.pane || ask?.at) place(rows[first].id, { tab: ask.at && !ask.pane ? 'turns' : ask.pane, at: ask.at });
          return (r, i) => {
            const named = i === first ? ask : null;
            if (named) ask = null;
            const live = () => v.items.sessions?.rows === rows, active = () => v.items.sessions.i === i;
            return {
              id: r.id, day: r.day, repo: store,
              compact: !!v.items.sessions?.compact,
              // A record's file paths are checkout-prefixed and name no owner, so
              // the store cannot link them and this is the only place that can:
              // the estate knows which owner/repo each checkout is, and the row
              // knows which branch the session was on there.
              fileHref: (path) => v.sessionFileUrl(r, path),
              find: v.items.sessions?.finds?.[r.id] || '',
              // Only the slide the address named opens on a pane it did not choose.
              ...(named || {}),
              // The whole row, lent so the slide's title and facts strip are
              // right in its first frame rather than after the record lands.
              // Provisional by contract: the record overwrites every one of them.
              facts: { ...r, title: v.sessionLabel(r) },
              // The pages this session's branches changed, lent like the facts
              // and for the same reason: the slide cannot compute them. A record
              // names the checkouts and the branches, and the crawl names what
              // each branch changed, and only the estate holds both. Read as they
              // are drawn, since the rows can land after the slide.
              get pages(){ return v.sessionPages(r); },
              // The tab and turn the reader has on screen, kept per session so
              // a swipe back finds its own, and stamped while the slide is the
              // active one (&itemtab=, &at=).
              onPlace: (p) => { if (live()) { place(r.id, p); if (active()) v.stampItem('sessions'); } },
              // Neighbours mount eagerly. A replaced or inactive slide must
              // never rewrite the active record's address.
              onFind: (find) => {
                if (!live()) return;
                find = String(find || '').trim();
                const open = v.items.sessions;
                v.items.sessions = { ...open, ...(active() ? { find } : {}), finds: { ...open.finds, [r.id]: find } };
                if (active()) v.stampItem('sessions');
              },
            };
          };
        },
        chrome: (v, r, m) => {
          const agent = r.agent || m?.agent;
          return {
            // A record has no title of its own, so its report names it by the
            // opening ask, a sentence; the row's own label holds unless there is
            // none.
            title: v.sessionLabel(r) || m?.title || r.id,
            subtitle: [r.day, r.id].filter(Boolean).join(' · '),
            icon: 'ph-terminal-window',
            // w-3.5, not the kit's default w-6: the mark stands among the
            // header's text-base glyphs, which draw 11 to 12px.
            link: agent ? { href: agent, title: 'Open this session in Claude Code', icon: 'ph-terminal-window',
                            svg: window.claudeMark?.svg?.({ cls: 'w-3.5 h-3.5 shrink-0' }) } : null,
          };
        },
        says: () => true,
        // The tab and turn on screen, as the shell stamps them.
        link: (r, open) => {
          const { tab = '', at = '' } = open.places?.[r.id] || {};
          return { find: open.find, itemtab: tab, at: tab === 'turns' ? at : '' };
        },
        step: (r, open) => ({ find: open.finds?.[r?.id] || '' }),
        reveal: (v, id) => { const n = v.sessionNodes.find(n => n.row?.id === id); if (n) v.revealSessionNode(n.key); },
        accent: (v) => Object.fromEntries(v.sessionNodes.filter(n => n.row).map(n => [n.row.id, v.sessionAccent(n)])),
      },
    };
    // Slide `i` of a track is the one on screen.
    const showSlide = (kind, track, i) => {
      const { shown } = SLIDES[kind], el = shown && track?.children?.[i]?.querySelector?.('[x-data]');
      if (el) shown(window.Alpine.$data(el));
    };
    return {
      // Opens the row `items[kind]` holds: in the strip where its pane shows one, else in
      // a deck. `door`: the deck opened from the strip's head as a full view of the same
      // rows, over the strip, which stays open under it.
      async mountDeck(kind, replace, door = false){
        const S = SLIDES[kind], { id, stamp } = ITEMS[kind], rows = this.items[kind]?.rows || [];
        const live = () => this.items[kind]?.rows === rows;
        if (!rows.length) return;
        try { for (const k of ['kits/swipe-deck.js', ...S.kits]) await gh.load(k); }
        catch (e) {
          // A deck whose kit did not load never opened, and the tap is told so.
          window.__note?.(e, { where: WHERE, why: 'The ' + S.noun + ' does not open' });
          Alpine.store('toast')?.('warning-circle', 'Could not open the ' + S.noun + ': ' + (e?.message || e), 'alert-error', 5000);
          if (live()) { this.items[kind] = null; this.stampItem(kind); }
          return;
        }
        if (!live()) return;                             // closed or replaced while loading

        // Each slide is a live view. Three exist at a time, since the deck builds the
        // active slide and its neighbours only, and each reads one ahead either side.
        const options = S.options(this, rows), near = (i) => [rows[i - 1], rows[i + 1]].filter(Boolean).map(S.warm);
        // Which global each built slide is holding, so `release` can let it go.
        // Emptying the slide is enough for Alpine to destroy the view, but the
        // options object would outlive it on `window` and keep the whole row,
        // its warm list and this component's closure reachable.
        const keys = [];
        const release = (i) => { if (keys[i]) { delete window[keys[i]]; keys[i] = null; } };
        const render = (i, slide, ctx) => {
          const r = rows[i];
          if (!r) return;
          // The options travel through a keyed global rather than being written into the
          // x-data attribute, for the reason cardOpts documents: inside an x-data
          // expression Alpine puts every registered component name in scope, so a bare
          // `repo` would resolve to the repo DATA PROVIDER rather than to a string.
          const key = keys[i] = '__' + S.noun + 'Slide_' + (this._slideSeq = (this._slideSeq || 0) + 1);
          // `chrome`: the slide puts its facts row and its controls in the deck's header,
          // or the strip's head row (swipeDeck.open's setChrome).
          window[key] = Object.assign(options(r, i), { framed: true, warm: near(i), chrome: ctx?.setChrome, onMeta: (m) => this.onSlideMeta(kind, i, m) });
          slide.insertAdjacentHTML('beforeend', S.box('window.' + key));
          window.Alpine.initTree(slide.lastElementChild);
        };
        if (!door && this.stripHere(kind) && await this.mountStrip(kind, rows, { render, release, keys })) return;

        // The deck leaves the list's entry at the list and stamps the row into the entry
        // it pushes, so Back leaves it in one step.
        if (!door && !replace) stamp(null);
        const chrome = (i) => { const r = rows[i]; return r ? S.chrome(this, r, SLIDE_META.get(id(r))) : {}; };
        this.decks[kind] = rowDeck(window.swipeDeck.open({
          count: rows.length, start: this.items[kind].i, render, replace: !!replace,
          // The slide scrolls itself, so it is handed the vertical axis rather than
          // wrapped in a second scroller.
          slideScroll: false,
          innerClass: 'h-full w-full min-w-0',
          // A slide's report goes with it: a stale one would name a document that is no
          // longer built. Over the strip, the strip's slide still holds it.
          release: (i) => { release(i); if (!door) S.left?.(this, i); },
          ...chrome(this.items[kind].i),
          // The contents, off the same chrome every slide already sets. The set here is
          // however many rows the filter left open, which routinely outruns the pager's
          // dots, and the rows are the list the reader tapped in to get here.
          index: (i) => { const c = chrome(i); return { title: c.title || '', subtitle: c.subtitle || '', icon: c.icon }; },
          actions: [{ icon: 'ph-link', title: `Copy a link that opens this ${S.noun} here`, onClick: () => this.copyItemLink(kind) }],
          // Fires however the reader left: ✕, Back, Escape, or a parent deck
          // cascading. Guarded so closeItem, which clears first and asks the deck to
          // close second, does not stamp twice.
          onClose: () => {
            this.decks[kind] = null;
            const under = door && this.strips[kind], row = this.itemRow(kind);
            // Puts back whatever the drawer was pointed at before the deck opened,
            // which is this shell's own page.
            if (kind === 'branches') { this._bChan?.release(); this._bChan = null; if (!under) this._slideSubject = {}; }
            // The full view leaves the strip on the row it closed on.
            if (under) {
              if (row) under.swiper?.show(id(row));
              this.stampItem(kind);
              S.arrived?.(this);
              return;
            }
            if (row) { this.items[kind] = null; this.stampItem(kind); }
            if (kind === 'branches') window.__app?.setDeck?.('');
          },
        }));
        this.decks[kind].deck.onSlide((i) => this.onDeckSlide(kind, i));
        if (!door) this.stampItem(kind);
      },
      // The strip head's door: the deck over the strip, on the row the strip shows.
      openFull(kind){
        if (this.items[kind] && !this.decks[kind]) this.mountDeck(kind, false, true);
      },
      // Resolves whether the strip took the open; without its kit the deck opens instead.
      async mountStrip(kind, rows, { render, release, keys }){
        const S = SLIDES[kind], { id } = ITEMS[kind], live = () => this.items[kind]?.rows === rows;
        try { for (const k of ['kits/drag-splitter.js', 'kits/linked-swiper.js']) await gh.load(k); }
        catch (e) { console.warn(S.noun + ' strip:', e?.message || e); }
        // The strip's place is in the pane's markup.
        if (!window.linkedSwiper || !await this.openPart(kind)) return false;
        if (!live()) return true;                        // closed or replaced while loading
        // `rows` is set once: the slides rewrite `items` as they settle, and a list bound
        // to it would redraw each time.
        this.strips[kind] = { rows, keys, swiper: null, accent: S.accent?.(this) || {} };
        await this.$nextTick();
        const [root, list, detail] = ['', 'List', 'Card'].map(x => this.$refs[kind + 'Strip' + x]);
        if (!root || !list || !detail || !live()) return true;
        const ids = rows.map(id), at = (x) => ids.indexOf(String(x));
        // The head row's names, read here and not in head(): a slide's setChrome repaints
        // the head from inside the slide's own effect, and a row read there makes the
        // effect depend on it. A session's name reads the live row, and the two would feed
        // each other until the page hangs.
        const names = () => rows.map(r => S.head(this, r));
        let heads = names();
        const swiper = window.linkedSwiper.attach({
          root, list, detail, key: S.key, noun: S.noun,
          dragSplitter: 'web-tools:' + kind + '-strip', listMax: 'max-h-[36dvh]',
          ids: () => ids,
          sel: () => ids[this.items[kind]?.i ?? 0],
          // The head row Inquiries draws: the kind's icon, then the kit's title, arrows
          // and door.
          head: ({ i, n, tight }) => `<i class="ph ${S.icon} mr-2 flex-none text-lg text-base-content/60" aria-hidden="true"></i>`
            + window.linkedSwiper.head(heads[i] || {}, i, n, S.noun, { tight, deck: true }),
          deck: () => this.openFull(kind),
          // The deck's render, as is, so the slide is the same one.
          body: (x, el, sub, ctx) => { render(at(x), el, ctx); },
          release: (i) => { release(i); S.left?.(this, i); },
          slideScroll: false, slidePad: 'p-0', innerClass: 'h-full w-full min-w-0',
          onPick: (x) => this.onStripPick(kind, at(x)),
        });
        Object.assign(this.strips[kind], { swiper, rename: () => {
          heads = names(); swiper.paint();
          this.strips[kind].accent = S.accent?.(this) || {};
        } });
        S.arrived?.(this);
        onceShown(() => stripInView(root));
        return true;
      },
      // The reader is on another row: the place, the address stamped from it, and what
      // else follows. False where they were on it already, or the row is gone.
      stepTo(kind, i){
        const open = this.items[kind];
        if (!open || i < 0 || i === open.i) return false;
        this.items[kind] = { ...open, i, ...SLIDES[kind].step(open.rows[i], open) };
        this.stampItem(kind);
        SLIDES[kind].arrived?.(this);
        return true;
      },
      onStripPick(kind, i){
        if (!this.stepTo(kind, i)) return;
        requestAnimationFrame(() => showSlide(kind, this.$refs[kind + 'StripCard']?.querySelector('[data-ls="body"]')?.firstElementChild, i));
      },
      // Split out of the deck's callback so it is one named thing rather than a closure,
      // and so a test can say "the reader is on slide 2" without also having to make jsdom
      // believe in scrolling.
      onDeckSlide(kind, i){
        if (!this.stepTo(kind, i)) return;               // the address follows the swipe
        this.followOpenRow(kind);                        // and so does the list
        const row = this.itemRow(kind);                  // and the strip under a full view
        if (row) this.strips[kind]?.swiper?.show(ITEMS[kind].id(row));
        this.dressDeck(kind);
        showSlide(kind, this.decks[kind]?.deck?.track, i);
      },
      dressDeck(kind){
        const row = this.itemRow(kind), deck = this.decks[kind];
        if (!row || !deck) return;
        const c = SLIDES[kind].chrome(this, row, SLIDE_META.get(ITEMS[kind].id(row)));
        deck.setTitle?.(c.title);
        deck.setSubtitle?.(c.subtitle);
        deck.setIcon?.(c.icon);
        deck.setLink?.(c.link);
      },
      // What a slide has read of its row, kept by row: slides either side of the one on
      // screen load ahead, and are named when swiped to. A branch's names the pane it
      // settled on too, for its link, which is the open slide's alone.
      onSlideMeta(kind, i, m){
        const open = this.items[kind], r = open?.rows[i];
        if (!r || !m || !SLIDES[kind].says(r, m)) return;
        if (kind === 'sessions' || m.pr) SLIDE_META.set(ITEMS[kind].id(r), m);
        if (i !== open.i || !(this.decks[kind] || this.strips[kind]?.swiper)) return;
        if (kind === 'branches') open.pane = m.pane || '';
        this.dressDeck(kind);
      },
      itemLink(kind){
        const row = this.itemRow(kind);
        return row ? this.viewLink(kind, { item: ITEMS[kind].id(row), ...SLIDES[kind].link(row, this.items[kind]) }) : '';
      },
      copyItemLink(kind){
        const url = this.itemLink(kind);
        return url && this.copyText(url, `Link to this ${SLIDES[kind].noun} copied`);
      },
      // The list follows the deck: a step to a row past the list's page grows
      // the page to hold it, and the marked row scrolls into view. Only while
      // docked, so a list behind a full-pane deck is not scrolled unseen.
      followOpenRow(kind){
        if (document.documentElement.dataset.deckPane !== 'dock') return;
        const row = this.itemRow(kind);
        if (row) SLIDES[kind].reveal(this, ITEMS[kind].id(row));
        // The DOCUMENT, not $root: a row opened from inside a nested x-data
        // (a session's branch tile) runs this with that tile as its root, and
        // the marked row is outside it. One list is on screen at a time.
        this.$nextTick(() => {
          const el = [...document.querySelectorAll('[data-part="item"][aria-current="true"]')]
            .find(e => e.offsetParent);
          el?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
        });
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
        if (i === this.items.branches?.i) this.announceDeckSubject();
      },
      // ONLY WHILE THIS DECK IS THE TOP OF THE STACK. Drilling into the file
      // deck puts a deck over this one, and that deck opens its own channel
      // over this one's: announcing underneath would overwrite the file the
      // reader drilled to. The file deck restores this announcement when it
      // closes, so there is nothing to re-say on the way back.
      //
      // ASKED, NOT COMPARED. `swipeDeck.top() === deck` reads right and
      // is always false: the handle is held in Alpine state, so `deck` here is
      // a reactive PROXY of the object the kit put on its stack, and a proxy is
      // never identical to its target. The kit answers the question itself, on
      // the same predicate its own key and Back handlers use. It is a GETTER,
      // so there are no parentheses and `onTop()` throws.
      announceDeckSubject(){
        const deck = this.decks.branches, stripOn = !!this.strips.branches?.swiper && !window.swipeDeck?.top?.();
        if (!stripOn && !deck?.onTop) return;
        const sub = this._slideSubject[this.items.branches?.i];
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
      dropSubjects(){
        this._bChan?.release(); this._bChan = null;
        this._slideSubject = {};
      },
      // The repo's own declared mark (its estate card icon), so a row is
      // identifiable before its name is read, or a neutral glyph for a repo that
      // declares none or whose card has not loaded.
      repoIcon(repo){
        return this.repoEntry(repo)?.icon || 'ph-bookmark-simple';
      },
      // The row's repo, for its mark: the checkout with a working branch, else
      // the first, as owner/repo where the estate knows it.
      sessionStripRepo(r){
        const xs = r?.repos || [];
        const x = xs.find(x => x.branch && x.branch !== 'main') || xs[0];
        if (!x) return '';
        const name = this.sessionRepoName(x);
        return this.estateRepoFor(name) || name;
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
    };
  },
  // The strip of each list: a compact list of the rows it was opened from, beside the
  // slide at 980px of pane and over it narrower (kits/linked-swiper.js, html-style rule
  // 11). The slide is the deck's own, and its facts row goes into the strip's head row;
  // the head's door opens the deck as a full view. The All button, Escape and Back return
  // to the list where it was left.
  seats() {
    // `line` and `under` are a row's two lines; `id` its name, as ITEMS gives it.
    const strip = (kind, { at, key, nouns, id, rail, tip, line, under }) => `
            <div x-show="authed && strips.${kind} && stripHere('${kind}')" x-cloak class="flex flex-col gap-2 min-w-0"
                 data-at="${at}" @keydown.escape.window.capture="escapeStrip('${kind}')">
              <div class="flex items-center gap-2">
                <button type="button" @click="closeStrip('${kind}')" class="btn btn-ghost btn-sm gap-1.5 text-base"
                        data-at="${at}-close" data-title-tip="Back to all ${kind} (Esc)">
                  <i class="ph ph-caret-left"></i><span>All ${kind}</span></button>
                <span class="font-mono text-sm text-base-content/50 tabular-nums"
                      x-text="window.plural(strips.${kind}?.rows.length || 0, ${nouns})"></span>
              </div>
              <div x-ref="${kind}Strip" class="h-[calc(100dvh-13rem)] min-h-[28rem] max-sm:-mx-4" data-pattern="linked-swiper">
                <div x-ref="${kind}StripList" role="listbox" aria-label="${kind[0].toUpperCase() + kind.slice(1)}" class="max-sm:px-4">
                  <template x-for="r in strips.${kind}?.rows || []" :key="${id}">
                    <div :data-${key}="${id}" role="option" tabindex="-1" aria-selected="false"
                         class="cursor-pointer border-l-4 px-2.5 py-1.5 aria-selected:ring-2 aria-selected:ring-inset aria-selected:ring-primary"
                         :class="${rail}" :data-title-tip="${tip}">
                      <div class="flex items-center gap-1.5 min-w-0">${line}
                      </div>
                      <div class="flex items-center gap-1 min-w-0 font-mono text-xs text-base-content/50">${under}
                      </div>
                    </div>
                  </template>
                </div>
                <div x-ref="${kind}StripCard"></div>
              </div>
            </div>`;
    return {
      branchesStrip: strip('branches', { at: 'branch-strip', key: 'brow', nouns: "'branch', 'branches'",
        id: "r.repo + '@' + r.name", rail: 'branchAccent(r)', tip: "r.repo + ' / ' + r.name",
        line: `
                        <span class="font-mono text-sm font-semibold truncate" x-text="branchShort(r.name)"></span>
                        <span x-show="rowPR(r)" class="ml-auto flex-none flex items-center gap-1 font-mono text-xs text-base-content/60">
                          <i x-show="branchLineMark(r)" class="ph" :class="branchLineMark(r) ? branchLineMark(r).icon + ' ' + branchLineMark(r).cls : ''"></i>
                          <span x-text="'#' + rowPR(r)?.number"></span></span>`,
        under: `
                        <span class="inline-flex shrink-0" x-html="repoMarkHtml(r.repo)"></span>
                        <span class="truncate" x-text="repoShort(r.repo)"></span>` }),
      sessionsStrip: strip('sessions', { at: 'session-strip', key: 'srow', nouns: "'session'",
        id: 'r.id', rail: "strips.sessions?.accent[r.id] || 'border-base-300 bg-base-100'", tip: 'sessionLabel(r) || r.id',
        line: `
                        <span class="text-sm font-semibold truncate" x-text="sessionLabel(r) || r.id"></span>
                        <span class="ml-auto flex-none font-mono text-xs text-base-content/60 tabular-nums" x-text="window.GH.agoShort(sessionLastAt(r))"></span>`,
        under: `
                        <span x-show="sessionStripRepo(r)" class="inline-flex shrink-0" x-html="repoMarkHtml(sessionStripRepo(r))"></span>
                        <span class="truncate" x-text="repoShort(sessionStripRepo(r)) || r.day"></span>` }),
    };
  },
};
