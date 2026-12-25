// kits/estate-sessions.js: the Sessions list (window.EstateSessions): its tabs, the
// filter chips, each session as a card with the branches it left, and the switch to
// the Table and the tabs drawn by files of their own.
//
// A part of the estate (alpineComponents/estate.js, ESTATE_PARTS, which says when it
// opens): its members become the estate's own, so `this` is the estate.
window.EstateSessions = {
  members({ SITE, WHERE, clockAt, otherDay }) {
    // The default skill files' listing at each commit a session row names, file
    // name to blob sha; see sessionDefaultStale. Outside Alpine for the same
    // reason as replyMounted: it is written from inside a render, and the
    // component's _defaultFilesRev is what tells the rows to look again.
    const defaultFiles = new Map();
    // Why and when a listing's read failed, by the same key.
    const defaultFilesErr = new Map();
    return {
      showAttention: false,
      sessionIsOpen(n){
        const d = this.sessionDeckRow;
        return !!d && !!n?.row && n.row.id === d.id;
      },
      get sessionNodesShown(){ return this.sessionNodes.slice(0, this.sessionShowN); },
      get compactionsSeen(){ return !!window.__app?.compactionsSeen; },
      // A topic's status (RepoSessionsCache.topicStatuses): a row marks an
      // open topic with who moves next, and strikes a dropped one through;
      // the owner reads this, so the owner is "you".
      TOPIC_WAITS: { owner: 'you', session: 'the session', external: 'someone outside' },
      // The lit filter's label and tip: a status spec in words, a topic or an
      // area as it is.
      sessionTopicChip(){
        const want = window.RepoSessionsCache?.statusSpec?.(this.sessionTopic);
        if (!want) return { label: this.sessionTopic, tip: 'Showing only sessions Gemini tagged ' + this.sessionTopic + '. Clear to show all.' };
        const who = want.waits_on ? ', waiting on ' + this.TOPIC_WAITS[want.waits_on] : '';
        return { label: want.status + (want.waits_on ? ' \u00b7 ' + this.TOPIC_WAITS[want.waits_on] : ''),
                 tip: 'Showing only sessions with a ' + want.status + ' topic' + who + '. Clear to show all.' };
      },
      // 🌿 for a branch named by owner/repo, the absolute address.
      branchPageFor(repo, branch){ return window.RepoAddress.branch(repo, branch); },
      // The render of a guide a session touched, at the branch it was on, since
      // that is the version it wrote; the default branch where the row names none.
      guideRenderFor(row, path){
        const slash = String(path || '').indexOf('/');
        const name = slash < 0 ? '' : path.slice(0, slash);
        const rel = slash < 0 ? path : path.slice(slash + 1);
        const { repo, branch } = this.rowCheckout(row, name);
        if (!repo) return '';
        return SITE + 'pages/toss-render.html'
             + '#gh=' + repo + (branch && branch !== 'main' ? '@' + branch : '') + ':' + rel;
      },
      // ── The scope: which repos a session stood in ────────────────────────
      // A record names the repos it worked in, so the row can say what a
      // session's scope WAS. It is a FACT and nothing else. An act to go with
      // it, starting another session in the same place, was tried here as two
      // marks on 2026-09-06 and came off the same day, then lived on the
      // session detail page as a microphone until 2026-10-22, when it went
      // unused and came off there too.
      //
      // THE SCOPE IS WHERE THE SHELL STOOD, which is narrower than what was
      // attached to the session. repos_from(cwds) in the recorder says so in
      // its own docstring: an absolute-path Read or Edit and `git -C` never
      // move the cwd, so a checkout worked entirely that way leaves no trace.
      // The chips carry that caveat in their title, because a scope read off
      // the narrower field carries the omission with it.
      //
      // Note what does NOT limit this. `branches` drops any repo sitting on the
      // default branch, which is why a branch-keyed reading of a session loses
      // the repos it only read from; `repos` keeps them, so these chips are the
      // fuller list and the branch tiles below are the narrower one.
      // TWO FIELDS, ONE STRIP, and the reader is told which is which. `attached`
      // (record schema 8) is the container's repo list and is the honest scope;
      // `repos` is where the shell actually stood and is the only field an older
      // record has. So the strip is their union, `repos` supplying the branch
      // and the share, and a repo present in one and not the other says
      // something true either way: attached but never entered, or entered on a
      // record too old to have the wider list.
      //
      // An empty `attached` means "this record cannot say", never "nothing was
      // attached": records are never revisited, so every row written before
      // schema 8 stays empty forever and `repos` is all it will ever have.
      sessionRepoRows(row){
        // Folded through sessionRepoName, so a renamed folder and its repo are
        // one mark; the first entry by name keeps its branch and position.
        const worked = new Map();
        for (const x of row?.repos || []) {
          const n = this.sessionRepoName(x);
          const had = worked.get(n);
          worked.set(n, had ? { ...had, lines: (had.lines || 0) + (x.lines || 0) } : x);
        }
        const attached = (row?.attached || []).map((n) => this.sessionRepoName({ name: n }));
        const names = [...new Set([...attached, ...worked.keys()])].sort();
        return names.map((name) => {
          const x = worked.get(name);
          return {
            name,
            branch: x ? (x.branch || '') : '',
            lines: x ? (x.lines || 0) : 0,
            // Only meaningful where the record carries the wider list at all.
            idle: attached.length > 0 && !x,
            slug: this.estateRepoFor(name),
            // Position against main, where the row carries it (record schema
            // 13, row version 23). sessionRepoPosition phrases it.
            ...(x && 'base' in x ? {
              base: x.base, behind_main: x.behind_main, ahead_base: x.ahead_base,
            } : {}),
          };
        });
      },
      // One repo's line in the scope strip. `lines` is transcript lines seen
      // while that checkout was the working directory, so it is a share of the
      // session rather than a measure of the repo, and it is phrased that way.
      sessionRepoNote(r){ return r.name + ' · ' + this.sessionRepoTip(r); },
      // Where a checkout sat against main when the record was last written,
      // in git's own words for the two counts: "3 ahead, 5 behind main (base
      // a1b2c3d)". `behind` is measured against main as that checkout last
      // fetched it, and the recorder never fetches, so it is a floor; the
      // phrase reports the counts rather than saying "up to date". A row from
      // a record before schema 13 has no `base` key and gets nothing. A null
      // base is git asked and unable to answer, and says so, so a session that
      // was measured does not read like one that was not.
      sessionRepoPosition(r){
        if (!r || !('base' in r)) return '';
        if (!r.base) return 'no merge base with main found';
        const n = (v) => (Number.isInteger(v) ? v : '?');
        return n(r.ahead_base) + ' ahead, ' + n(r.behind_main) + ' behind main (base ' + r.base + ')';
      },
      // The body of the title-tip when hovering or tapping an icon in the scope
      // strip. data-title-tip-lead supplies the repo name, so this carries the
      // details without repeating the lead.
      sessionRepoTip(r){
        const bits = [];
        if (r.branch) bits.push('on ' + r.branch);
        if (r.lines) bits.push(r.lines + ' transcript lines ran here');
        const pos = this.sessionRepoPosition(r);
        if (pos) bits.push(pos);
        if (r.idle) bits.push('attached, but never the working directory');
        if (!r.slug) bits.push('no repository of that name in the estate');
        return bits.length ? bits.join(' · ') : 'attached checkout';
      },
      get sessionsBusy(){ return !!(window.__app?.sessionsRefreshing || window.__app?.activityGroupRefreshing); },
      // The scopes. Time-based, because how recently a session ran is the axis a
      // scan opens with. A Snagged scope (sessions with a failing tool call)
      // sat among them until 2026-11-16, when the owner found it no help; the
      // amber failure count on each row is where that reading stays.
      //
      // It read "a session has no state to be in: it ran" until 2026-08-28, and
      // that premise is gone: a session closes in a state and the row now draws
      // it. But the state is a SECOND axis rather than another scope, because
      // the question it answers is "in this window, which of these still want
      // me", and a scope row is single-select. It gets its own chips below,
      // on the repo filter's contract.
      // ── The scope group's icons, and the width they add up to ───────────
      // A calendar holding what the window is: 1, 3 or 7 for that many days, an
      // asterisk for all of them. Drawn on Phosphor's own 256 grid, a little
      // lighter than its regular weight since they are drawn large, in strokes
      // rather than text, so they sit beside Phosphor's icons and do not
      // depend on a font. A listed set keeps its
      // Phosphor bookmark.
      SCOPE_GLYPH: {
        // Each mark is centred on the page, the rectangle, whose middle is
        // y=130. Centred under the binding clips, as they first were, they
        // sat visibly low (the owner, 2026-11-16).
        day: '<path d="M108 108l22-14v74"/>',
        three: '<path d="M104 94h48l-26 30a22 22 0 1 1-22 30"/>',
        week: '<path d="M100 94h56l-34 74"/>',
        all: '<path d="M128 98v64M100 114l56 32M156 114l-56 32" stroke-width="15"/>',
      },
      scopeIcon(s, px = 24){
        const glyph = this.SCOPE_GLYPH[s.key];
        // Phosphor's own icon, sized by a utility: the two sizes are the two
        // this is called with, the button's and the menu row's.
        if (!glyph) return '<i class="ph leading-none ' + (px === 20 ? 'text-xl ' : 'text-2xl ') + s.icon + '"></i>';
        return '<svg viewBox="0 0 256 256" width="' + px + '" height="' + px + '" fill="none" stroke="currentColor" stroke-width="14" '
          + 'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
          + '<rect x="40" y="44" width="176" height="172" rx="14"/><path d="M176 24v36M80 24v36"/>' + glyph + '</svg>';
      },
      // The badge holds four characters, so a count past 999 goes to "1.2k".
      scopeCount(n){ return this.shortNum(n); },
      // Ids the list names that this crawl has no row for, so the pane can say
      // how much of the link it is actually showing.
      get sessionListMissing(){
        if (!this.sessionListActive) return [];
        const have = new Set(this.sessionTree.nodes.map(n => n.id));
        return this.sessionListIds.filter(id => !have.has(id));
      },
      // Ids the list names that the crawl does have but the search, the topic or
      // a repo or state chip leaves off screen. The chips count within the list,
      // so a narrowing is visible there; a search is not, and this says so.
      get sessionListHidden(){
        if (!this.sessionListActive) return [];
        const have = new Set(this.allSessionRows.map(r => r.id));
        const shown = new Set(this.sessionRows.map(r => r.id));
        return this.sessionListIds.filter(id => have.has(id) && !shown.has(id));
      },
      get discussionMetadataNote(){
        if (this.discussionSessionRows === this.allSessionRows) return '';
        return 'Some indexed matches have only an ID and record date. Filters requiring session details can leave them out.';
      },
      // ── The launched chips ───────────────────────────────────────────────
      // Counted over the rows the open tab draws BEFORE this filter, so a chip
      // says how many it would leave there. The row tabs count under the
      // query, the topic and the time scope, as the repo chips count under
      // the scope; Repos folds every row and Counts every row the hidden list
      // leaves, so on those two the chips count that.
      get sessionLaunchedCounts(){
        const tab = this.sessionPane;
        let rows = this.allSessionRows;
        if (tab !== 'repos') {
          const hidden = this.hiddenSessionRepos();
          if (hidden.size) rows = rows.filter(r => !this.sessionTouchesHidden(r, hidden));
        }
        if (this.sessionLayoutTab) {
          const nodes = this.scopedNodes(this.activeSessionScope, '');
          const launched = nodes.filter(n => n.row?.launched).length;
          return { all: nodes.length, launched, rest: nodes.length - launched };
        }
        if (tab !== 'repos' && tab !== 'counts') {
          const hits = this.sessionQueryHits, scope = this.activeSessionScope;
          const t = (tab === 'topics' || tab === 'topic-map') ? '' : this.sessionTopic, has = window.RepoSessionsCache?.carriesTopic;
          rows = rows.filter(r => (!hits || hits.has('r:' + r.id)) && (!t || !has || has(r, t))
                                  && this.inSessionScope(r, scope));
        }
        let launched = 0;
        for (const r of rows) if (r.launched) launched++;
        return { all: rows.length, launched, rest: rows.length - launched };
      },
      // Drawn on every tab whose rows are sessions, and only where it has two
      // options or is lit: a
      // filter with one option is furniture, and a lit one must stay in reach
      // of the reader who wants it off.
      get showLaunchedChips(){
        if (!this.authed || this.sessionsLoading) return false;
        // The Gemini tab's Latest list is read from the companions, not
        // from the session rows, so no row filter reaches it.
        // The Compactions and Local lists are not session rows either: Local
        // draws pills of its own.
        if (['gemini', 'compactions', 'local'].includes(this.sessionPane)) return false;
        if (this.sessionLaunched) return true;
        const c = this.sessionLaunchedCounts;
        return c.launched > 0 && c.rest > 0;
      },
      // ── The text box, applied ────────────────────────────────────────────
      // OUTSIDE the chips, so every count on every chip row recounts against
      // what the query leaves. That is the reading a reader wants from a box
      // above a chip row: "Day 0, Week 4" then says widen the scope, where
      // counts taken off the unfiltered store would say nothing at all.
      //
      // It matches RepoSessionsCache.searchSegs, which is the cache row and
      // therefore the opening ask, the two names, and the work's vocabulary.
      // The kit owns that list because the kit owns the row shape; adding a
      // field to a row and to what a search reaches is then one edit.
      //
      // A MISSING KIT LEAVES THE LIST WHOLE. The pane can render before
      // gh.load resolves, and a filter that silently matched nothing in that
      // window would read as an empty store rather than as a loading one.
      get queriedSessions(){
        const t = this.sessionTopic, rows = this.textQueriedSessions;
        const has = window.RepoSessionsCache?.carriesTopic;
        return t && has ? rows.filter(r => has(r, t)) : rows;
      },
      // What the query left, against what it searched. The denominator is the
      // WHOLE store rather than the open scope, which is the point: the box runs
      // outside the chips and they recount inside it, so a reader who cannot see
      // that from the chip row can read it here. Blank when nothing is typed.
      get sessionQueryCount(){
        if (!this.activityQuery.trim()) return '';
        if (this.sessionSearchPending) return 'Searching…';
        const total = this.sessionDiscussion && this.discussionQuery === this.activityQuery.trim()
          ? Math.max(this.allSessionRows.length, this.discussionSearched) : this.allSessionRows.length;
        return this.queriedSessions.length + ' of ' + total;
      },
      // Drop the list and fall back to the default scope, in one move, because
      // leaving `list=` in the address with another scope lit would keep a chip
      // on the row that the reader has finished with.
      clearSessionList(){
        window.__app?.setSessionList?.('');
        this.sessionScope = this.SESSION_SCOPES[0].key;
      },
      // An address that reproduces the list, for passing it on.
      sessionListLink(){
        return this.sessionListActive ? this.viewLink('sessions', { list: this.sessionListIds.join(',') }) : '';
      },
      async copySessionListLink(){
        const url = this.sessionListLink();
        if (!url) return;
        return this.copyText(url, 'Address of this list copied');
      },
      get sessionRows(){
        const st = this.activeSessionState;
        const rows = this.repoScopedSessions;
        return st ? rows.filter(r => r.state === st) : rows;
      },
      // How many rows in this scope predate the field, so the empty slots on
      // screen are explained by the pane rather than by each row's tooltip.
      // Only the rows a REFRESH would fix: a row at the current version that
      // still has no state is a session that did not close in the shape, and
      // no crawl will change that.
      get sessionsBehindState(){
        return this.repoScopedSessions.filter(r => !r.state && this.sessionRowBehind(r)).length;
      },
      // What the opening ask arrived with. The count is on the row and the names
      // are here, in the order the prompt carried them.
      attachLabel(row){
        const names = (row?.attachments || []);
        if (!names.length) return '';
        const n = names.length === 1 ? 'One file was' : names.length + ' files were';
        return n + ' attached to the opening ask: ' + names.join(', ');
      },
      // WHICH OF THE TWO IS ON SCREEN, and nothing else. Said in the tooltip
      // rather than in the layout: the distinction matters when you are
      // wondering why a name reads like a slug, and never before.
      //
      // It carried the export's date until 2026-08-28 and does not now. A date
      // here was a freshness claim reachable only by hovering one row, which on
      // a phone is not reachable at all, and it aged inside a tooltip with
      // nothing to report it. The column's age, its coverage, its source file
      // and the venue that writes it are one reading, and they are stated
      // together on the State view; this says which name you are looking at and
      // sends the other question there.
      sessionLabelNote(row){
        if (row?.light) return 'Session details are unavailable until this record is opened.';
        if (row?.assistant) return 'The title captured from ' + row.engine + ' on the Lenovo. Conversation coverage: ' + (row.capture?.state || 'unknown') + '.';
        if (row && row.title)
          return 'The session title, joined from a dated export of the Claude sidebar rather than '
               + 'read from the record. How old that export is, and how much of the store it '
               + 'covers, are on the State view.';
        if (row && row.topicTitle)
          return 'A title Gemini wrote from the session\'s prompts (state/session-topics.json in the '
               + 'registry), shown because the sidebar export does not name this session.';
        return 'Derived from the branch name; this session is not in the titles export. '
             + 'A branch slug is the title lowercased, hyphenated, and cut, so it is a prefix rather than the title.';
      },
      // ── What came of a session, as the rail already reads on a branch ────
      //
      // The rail carried ONE thing until 2026-08-27: amber where the session
      // hit a failing tool call, muted otherwise. That is a fact about how the
      // run went, and it was standing on the only 4px of colour the row has
      // while the question a reader scans this list with is what came of the
      // work. The branch tiles nested under each card already answer it, in the
      // estate's own five-state palette; the card above them said nothing.
      //
      // So the rail takes the ROLLUP of its children, in the palette every
      // branch row and every branch tile already uses (branchAccent,
      // branchTileAccent, BRANCH_STATE_MARK). Nothing new to learn: a reader
      // who knows what violet means on a branch knows what it means here, and
      // the tiles inside the card are the legend, one indent down.
      //
      // LIVE WORK OUTRANKS FINISHED WORK, which is the whole precedence. A
      // session that left one PR open and three merged is a session with
      // something still in flight, and that is what a list is scanned for.
      // Merged only after that, since most sessions here are done (329 of 398
      // branch rows on the last count), and a list where the common case is
      // loudest is a list that says nothing.
      //
      // The failure signal did not go: it moved to the FILL, which is the other
      // visual channel this pane already distinguishes ("a container states its
      // branch state on a RAIL, and a nested tile states it as a FILL"). Two
      // axes, two channels, so a snagged session that shipped reads as both at once
      // rather than one of them winning. The amber count on the control line
      // is unchanged and is where the number is.
      SESSION_OUTCOME_NOTE: {
        ready: 'Left an open pull request, ready for review',
        draft: 'Left a draft pull request open',
        merged: 'Its work shipped: every branch it left has merged',
        closed: 'Every branch it left was closed without merging',
        none: 'Left no branch with a pull request behind it',
        stub: 'Named by a branch commit trailer; no record in the sessions store',
      },
      sessionOutcomeNote(n){
        const s = this.sessionOutcome(n);
        const base = this.SESSION_OUTCOME_NOTE[s] || '';
        const f = n?.row?.failures;
        return f ? base + '. ' + window.plural(f, 'tool call') + ' failed in this session'
                 : base;
      },
      // Unless a crawl IS running, in which case something is in flight and a
      // spinner is the true statement rather than the decorative one. It stops
      // when the pass ends, whether or not this row was one of the ones it
      // reached, because the claim is about the crawl and not the row.
      sessionStateSpinning(row){ return this.sessionsBusy && this.sessionRowBehind(row); },
      // The id's tooltip, and it earns its place by putting back what the
      // swap took away: `<day>-<id>` is the record's filename, and with the
      // name now sitting between the two halves they no longer read as one
      // string. So the note says the path whole, which is also the argument
      // for keeping eight hex characters on a phone row at all.
      sessionRecordNote(row){
        const path = window.RepoSessionsCache?.pathOf?.(row) || '';
        return 'Open this session here; swipe or arrow through the list.'
             + (path ? ' Record: ' + path : '');
      },
      // The pointer, folded in the kit (RepoSessionsCache.pointerOf) because it
      // is a pure function of the row and belongs where pathOf and nameOf are.
      // The shell supplies the two things the kit deliberately does not decide:
      // which store this estate reads, and how a duration reads.
      copySessionPointer(row){
        const S = window.RepoSessionsCache;
        if (!S?.pointerOf) return;
        return this.copyText(
          S.pointerOf(row, { store: this.registry(), dur: window.Traffic.fmtSpan(row.mins) }),
          'Session pointer copied');
      },
      // The row's lifespan, through the BRANCH row's helpers rather than a
      // second pair of its own. They are generic over (first, tip): the branch
      // passes its first commit and its tip, the session passes its opening
      // turn and its last activity. One rule for when the start is worth
      // drawing, so the two rows in one card cannot round differently.
      sessionStartAgo(row){
        return window.BranchStatus.lifespanStart(row.started, this.sessionLastAt(row),
                                                 window.GH.agoShort);
      },
      // The clock times and the duration, since the row already shows the
      // relative pair.
      sessionSpanTitle(row){
        const dur = window.Traffic.fmtSpan(row.mins), [a, b] = [Date.parse(row.started), Date.parse(row.ended)];
        return clockAt(a, true) + ' → ' + clockAt(b, otherDay(a, b))
             + (dur ? ' · ' + dur : '') + ' (as of the last recorded turn)';
      },
      // ── Whether the session holds the current default skill files ─────────
      // A session reads skills/default/ when it loads /portable:default and
      // keeps that copy; the row's defaultAt names the plugin commit it came
      // from (RepoSessionsCache.defaultAtOf). The mark is for a session whose
      // copy main has changed since, and it is expected to clear itself: at
      // the session's next prompt, skills/hooks/default-files-hint.py tells it
      // to load the skill again, and the next crawl carries the new commit.
      //
      // Only within a week of the session's last activity, the window /tend
      // prod uses: an older session has no next prompt for the mark to be
      // about, and every finished session would otherwise wear it.
      //
      // The test is the folder's listing at each commit, with doc-craft's
      // SKILL.md beside it (which the skill loads and the hint
      // also watches), compared with main's by blob sha: two contents reads per
      // distinct commit, kept across loads since a commit's files never change,
      // and two for main per page.
      // Needs a token; without one the mark never shows.
      //
      // The names of the files that differ, or none: what the mark's tip says.
      sessionDefaultChanged(row){
        const at = this.sessionDefaultAt(row);
        const main = at && this.defaultFilesAt('main'), read = at && this.defaultFilesAt(at);
        if (!main || !read) return [];
        return [...new Set([...Object.keys(main), ...Object.keys(read)])].sort().filter(n => main[n] !== read[n]);
      },
      // The commit to compare, or '' for a row the mark is never about.
      sessionDefaultAt(row){
        this._defaultFilesRev;
        const at = row?.defaultAt;
        return at && window.TOKEN && Date.now() - Date.parse(this.sessionLastAt(row)) < 7 * 864e5 ? at : '';
      },
      sessionDefaultStale(row){
        return this.sessionDefaultChanged(row).length > 0;
      },
      // Why the comparison could not be made: the failed read's message, or ''.
      sessionDefaultUnread(row){
        const at = this.sessionDefaultAt(row);
        return at ? (defaultFilesErr.get(at) || defaultFilesErr.get('main'))?.message || '' : '';
      },
      sessionDefaultMark(row){
        return this.sessionDefaultStale(row) ? '!' : this.sessionDefaultUnread(row) ? '?' : '';
      },
      sessionDefaultNote(row){
        const names = this.sessionDefaultChanged(row), unread = !names.length && this.sessionDefaultUnread(row);
        if (unread) return 'Could not read the default skill files: ' + unread;
        const list = names.length < 3 ? names.join(' and ')
                   : names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1];
        return list + (names.length === 1 ? ' has' : ' have') + ' changed on main since this session loaded the default skill files at '
             + String(row?.defaultAt || '').slice(0, 7) + '. Its next prompt tells it to load them again.';
      },
      defaultFilesAt(ref){
        // The number moves when the set of files a listing holds changes, since
        // one kept without a file would read as changed.
        const KEY = 'wt:defaultFilesAt:4';
        if (!defaultFiles.size) {
          try { for (const [k, v] of Object.entries(JSON.parse(localStorage.getItem(KEY) || '{}'))) defaultFiles.set(k, v); } catch {}
        }
        // A read that failed is asked for again after a minute.
        const failed = defaultFilesErr.get(ref);
        if (failed && Date.now() - failed.at > 60000) { defaultFilesErr.delete(ref); defaultFiles.delete(ref); }
        if (defaultFiles.has(ref)) return defaultFiles.get(ref);
        defaultFiles.set(ref, null);
        (async () => {
          try {
            const gh = new window.GH({ token: window.TOKEN, repo: 'mehrlander/web-tools' });
            const at = '?ref=' + encodeURIComponent(ref);
            const [list, craft] = await Promise.all([gh.req('contents/skills/default' + at),
                                                     gh.req('contents/skills/documentation/SKILL.md' + at)
                                                       .catch((e) => { if (e?.status === 404) return null; throw e; })]);
            if (!Array.isArray(list)) return;
            const files = Object.fromEntries(list.filter(f => f.type === 'file').map(f => [f.name, f.sha]));
            if (craft?.sha) files['documentation/SKILL.md'] = craft.sha;
            defaultFiles.set(ref, files);
            if (ref !== 'main') {
              try {
                const kept = Object.fromEntries([...defaultFiles].filter(([k, v]) => k !== 'main' && v).slice(-100));
                localStorage.setItem(KEY, JSON.stringify(kept));
              } catch {}
            }
            this._defaultFilesRev++;
          } catch (e) {
            // 404: main's repository no longer holds that commit's folder,
            // which another read would not change.
            if (e?.status === 404) return;
            defaultFilesErr.set(ref, { at: Date.now(), message: window.GH.why(e) });
            this._defaultFilesRev++;
            window.__note?.(e, { where: WHERE,
              why: 'Sessions are not compared with the default skill files at ' + (ref === 'main' ? 'main' : ref.slice(0, 7)) });
          }
        })();
        return null;
      },
      topToolsLabel(row){
        const t = (row.tools || []).map(([n, c]) => n + ' ' + c).join(', ');
        return window.plural(row.calls, 'tool call') + (row.failures ? ' (' + row.failures + ' failed)' : '') + (t ? ' · ' + t : '');
      },
      // The fan-out, in a tooltip. Agent spend is named as separate from the
      // session's own, because the row's token figure sits inches away and a
      // reader adding them would be double-counting nothing but would still be
      // wrong about which side did the work.
      agentsLabel(row){
        // "ran" is the claim schema 8 supports and the tally fallback does not,
        // the difference being the refusals: on the one record carrying both,
        // 126 were attempted and 2 were turned away at the concurrency cap. So
        // the refusals are named where they are known, and the verb stays true
        // of a tally row by understating rather than overstating.
        const bits = [window.plural(row.agents, 'subagent ran', 'subagents ran')];
        if (row.agentsRefused)
          bits.push(row.agentsRefused + ' more refused at the concurrency cap');
        const out = row.agentTokens && row.agentTokens.output;
        if (out) bits.push(out.toLocaleString() + ' output tokens of their own, beside the session\u2019s');
        if (row.agentsUnaccounted)
          bits.push(row.agentsUnaccounted + ' launched and never reported');
        return bits.join('; ');
      },
      // Two fixes in one line, and the second is why the first was needed.
      //
      // The SEPARATOR was '\\n', a literal backslash and an n, so the busiest
      // files ran together on one line with the escape showing between them.
      // That escaping is right INSIDE this component's template literal, where
      // two other titles use it correctly, and wrong out here in a plain
      // method: the double backslash came along when the label moved out.
      //
      // And "opened" is the exact word that is still read as "read", so the
      // label now says what the count cannot: four file tools are counted and
      // a shell read is not, which means the figure can be low for a session
      // that read a great deal. The deck's closing card and session.html's
      // strip carry the same caveat; this row showed the figure without it.
      filesLabel(row){
        const f = (row.files || []).map(([p, n]) => n + '× ' + p).join('\n');
        return window.plural(row.filesTotal, 'file') + ' opened by Read, Edit, Write or NotebookEdit'
          + ' (a file read through a shell command is not counted)'
          + (f ? ':\n' + f : '');
      },
      // Tokens as one compact reading. Cache reads dominate by two orders of
      // magnitude and say nothing about the work, so the headline is output:
      // what the session actually produced.
      tokenShort(row){ return window.Traffic.fmtCount(row.tokens?.output || 0); },
      tokenLabel(row){
        const t = row.tokens || {};
        return 'output ' + (t.output || 0) + ' · input ' + (t.input || 0)
             + ' · cache read ' + (t.cache_read || 0) + ' · cache write ' + (t.cache_write || 0);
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
      // A session's record is a file in the registry, and that file's locator
      // is how a finding names the session: sessions/YYYY/MM/<day>-<id>.json.
      sessionFindings(row){
        if (!window.Findings || !row?.id || !row?.day) return [];
        const loc = this.registry() + ':sessions/' + row.day.slice(0, 4) + '/' + row.day.slice(5, 7) + '/' + row.day + '-' + row.id + '.json';
        return this.openFindings.filter(f => f.subjects.includes(loc));
      },
      _defaultFilesRev: 0,
      toggleSessionGroup(g){ this.sessionGroupsOpen = { ...this.sessionGroupsOpen, [g.key]: !this.sessionGroupIsOpen(g) }; },
      sessionGroupLabel(g){ return g.p ? g.p.label || g.p.name : 'Other sessions'; },
      sessionGroupTip(g){
        return g.p ? 'Sessions ' + this.sessionGroupLabel(g) + ' started, and the sessions those started'
                   : 'Sessions no standing session started';
      },
      // The cards' loop: each group's head, then, when open, its sessions a
      // page at a time with a "more" row. Under `&list=`, the plain page.
      get sessionListItems(){
        const groups = this.sessionGroups;
        if (!groups) return this.sessionNodesShown;
        const out = [];
        for (const g of groups) {
          out.push({ key: g.key, head: g });
          if (!this.sessionGroupIsOpen(g)) continue;
          const show = this.sessionGroupShow[g.key] || this.LIST_PAGE;
          out.push(...g.nodes.slice(0, show));
          if (g.nodes.length > show) out.push({ key: g.key + ':more', more: g, shown: show });
        }
        return out;
      },
      showMoreInGroup(g){ this.sessionGroupShow = { ...this.sessionGroupShow, [g.key]: (this.sessionGroupShow[g.key] || this.LIST_PAGE) + this.LIST_PAGE }; },
      get sessionOrphans(){
        const f = this.activeSessionRepo;
        const scope = this.activeSessionScope;
        // SCOPED LIKE EVERY OTHER ROW IN THE PANE. The repo chip was applied
        // here from the start and the time scope was not, so the block answered
        // a different question from the cards above it and grew to 145 rows of
        // April-to-June residue under a Day view showing eight sessions.
        //
        // `list` empties it, by the reasoning nodeInSessionScope gives for a
        // stub: a list names RECORDS, and an orphan is precisely a branch no
        // record claims. Empty is the honest answer rather than the
        // unfiltered one.
        if (scope === 'list') return [];
        return this.sessionTree.orphans.filter(b =>
          (!f || this.repoShort(b.repo) === f)
          && (scope === 'all' || this.withinSessionWindow(b.date, scope)));
      },
      // How many the scope is hiding, which is the count the summary owes a
      // reader who has just been told there are six: without it the block reads
      // as the whole truth about the estate rather than as this window's slice.
      get sessionOrphansOutOfWindow(){
        const f = this.activeSessionRepo;
        const inRepo = this.sessionTree.orphans.filter(b => !f || this.repoShort(b.repo) === f);
        return Math.max(0, inRepo.length - this.sessionOrphans.length);
      },
      // Shut by default, and this is the whole of the change a reader feels.
      // The FACT that branches went unattributed is worth a line; their names
      // are a list nobody scrolls a session pane to read, and the Branches pane
      // is where a branch is worked as a branch.
      orphansOpen: false,
      setSessionLayout(k){
        try { localStorage.setItem('web-tools:sessions-layout', k); } catch {}
        this.setSessionTab(k);
      },
      openSessionsTab(){
        if (this.sessionLayoutTab) return;
        let k = '';
        try { k = localStorage.getItem('web-tools:sessions-layout') || ''; } catch {}
        this.setSessionTab(k === 'table' ? 'table' : 'list');
      },
      // The same vocabulary as branchAccent, at tile strength: the Sessions
      // pane's nested branches are surfaces rather than rows behind a rail, so
      // the state has to arrive as a tint and a hairline instead of as a
      // 4px stripe. Same hues, same meanings, and the same DASHED treatment for
      // `unknown`, which is the one state that is an absence of knowledge
      // rather than an outcome and would otherwise be indistinguishable from
      // `nopr` here exactly as it was in the branch list before the rail
      // carried it.
      //
      // Multiples of ten only (python/dead-opacity.py holds it).
      //
      // It also settles the level: a container states its branch state on a
      // RAIL, and a nested tile states it as a FILL. Two levels, two channels,
      // so a tinted tile inside a railed card never reads as one surface.
      branchTileAccent(row){
        const s = this.branchState(row);
        // A FILL is for live work. Merged is finished, and a session's tiles
        // are merged four times out of five (329 of 398 branch rows), so
        // filling them violet paints the common case loudest and leaves the
        // open branch competing with it. Merged keeps the hue on its border and
        // its glyph and gives up the fill; closed keeps a fill, because a
        // branch closed unmerged is the one that wants a second look.
        return s === 'ready' ? 'border-success/40 bg-success/10'
             : s === 'draft' ? 'border-warning/40 bg-warning/10'
             : s === 'merged' ? 'border-secondary/30 bg-base-200/50'
             : s === 'closed' ? 'border-error/40 bg-error/10'
             : s === 'unknown' ? 'border-base-300 border-dashed bg-base-200/50'
             : 'border-base-300/60 bg-base-200/50';
      },
      // A branch LINE in a session row's list: a plain surface, since the
      // state is in the line's mark. While the branch deck shows the branch,
      // the line is marked with an inset ring in its state's colour.
      branchLineClass(row){
        if (!this.branchIsOpen(row)) return 'bg-base-100';
        return 'bg-base-100 ring-2 ring-inset ' + this.branchTileAccent(row).split(' ')
          .filter(c => c.startsWith('border-') && c !== 'border-dashed')
          .map(c => c.replace('border-', 'ring-')).join(' ');
      },
    };
  },
  seats({ agePill, chipLit, crawlBar, crawlLine, estatePill, findingLines, lifespan, moreButton, partPane, readFailure, seat, signedOut }) {
    return {
      sessions: `
            <!-- The sessions crawl is lighter than the branch scan but not
                 instant: a tree read, then up to 120 record blobs six at a
                 time, which is the same tens of seconds on a cold pass. It had
                 a spinner and a word; it draws the same bar as Branches now. -->
            ${crawlBar('sessions', 'sessionsBusy')}
            ${signedOut('Session records live in the private registry.')}

            <!-- ── Tabs ─────────────────────────────────────────────────────
                 The list answers what happened. Repos and Counts answer what
                 SHAPE this is, which no list of rows can: a session holds
                 several branches, a branch holds one session, and that fan is
                 the whole reason the list nests this way round. They read the
                 same two caches the list does, so a tab costs one render and
                 no fetch.

                 ONE LINE, as the pane row above: an icon per tab, with every
                 tab's name from sm up. Repos replaced the Stars tab and the
                 repo graph on 2026-11-18. -->
            <div x-show="authed" class="flex items-center gap-2 flex-wrap" :class="(sessionLayoutTab || sessionTab === 'gemini') ? 'mb-2' : 'mb-3'">
              <div class="flex flex-none items-center gap-0.5 rounded-lg bg-base-200/60 p-0.5" role="tablist" data-slot="frame:subtabs">
                <template x-for="l in [
                    { key: 'sessions', label: 'Sessions', icon: 'ph-clock-counter-clockwise', note: 'The standing sessions, then every other session grouped by the standing session that started it, as cards with the branches each left behind nested under it, or as a sortable, queryable table' },
                    { key: 'repos',    label: 'Repos',    icon: 'ph-graph', note: 'Each repo and the repos it is worked with: nearer the more of its sessions they shared' },
                    { key: 'counts',   label: 'Counts',   icon: 'ph-chart-bar-horizontal', note: 'Branches per session, and sessions per branch' },
                    { key: 'gemini',   label: 'Gemini',   icon: 'ph-sparkle', note: 'The session topics Gemini wrote, in one place: the latest summaries, or the same topics by area or by topic, with when Gemini last wrote and how far the session records are ahead of it' },
                    { key: 'compactions', label: 'Compactions', icon: 'ph-arrows-in-line-vertical', note: 'The summaries the harness wrote each time the context of a session filled, newest first' },
                    { key: 'local', label: 'Local', icon: 'ph-laptop', note: 'Codex and Gemini conversations captured on the Lenovo' },
                  ]" :key="l.key">
                  <button role="tab" @click="l.key === 'sessions' ? openSessionsTab() : setSessionTab(l.key)" :data-at="'session-tab-' + l.key" :data-title-tip="l.note" :data-title-tip-lead="l.label"
                          :aria-selected="l.key === 'sessions' ? sessionLayoutTab : sessionTab === l.key" :aria-label="l.label"
                          class="flex flex-none items-center gap-1.5 px-1.5 sm:px-3 py-1.5 rounded-md text-base font-medium transition-colors"
                          :class="(l.key === 'sessions' ? sessionLayoutTab : sessionTab === l.key) ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'">
                    <i class="ph text-lg" :class="l.icon"></i><!-- On a phone the lit tab keeps its word, which names the view. --><span class="sm:inline" :class="(l.key === 'sessions' ? sessionLayoutTab : sessionTab === l.key) ? '' : 'hidden'" x-text="l.label"></span></button>
                </template>
              </div>
              <!-- The topic filter, lit, wherever it narrows what is drawn:
                   the table's session and pair grains, which are built off
                   scopedSessions. The cards dropped it on 2026-12-18. The other tabs read every
                   row, so it stays dark there rather than claiming a filter
                   they do not apply. The cross clears it. -->
              <!-- The Open button, which set the topic filter to status:open,
                   was retired on 2026-12-02 on the owner's word that the filter
                   is not useful (inquiry topics-view-b7jhda). An address that
                   carries status:open still narrows the rows, and the lit chip
                   below names and clears it. -->
              <button x-show="sessionTopic && sessionTab === 'table'"
                      x-cloak @click="setSessionTopic('')"
                      :data-title-tip="sessionTopicChip().tip"
                      class="${estatePill} bg-primary/10 text-primary">
                <i class="ph" :class="sessionTopic.startsWith('status:') ? 'ph-hourglass-medium' : 'ph-tag'"></i><span class="font-mono" x-text="sessionTopicChip().label"></span>
                <span class="font-mono opacity-60" x-text="queriedSessions.length"></span>
                <i class="ph ph-x"></i></button>

              <!-- The filter, now set from the header's find bar, also matches
                   the captured prompts and replies whenever a query is set; the
                   count here says what it left, or that the search is running. -->
              <span x-show="sessionDiscussionTab && activityQuery.trim()"
                    class="shrink-0 font-mono text-sm text-base-content/50 tabular-nums"
                    x-text="sessionQueryCount"></span>
              <span x-show="sessionDiscussionTab && discussionError" role="status"
                    class="text-sm text-warning" x-text="discussionError"></span>
              <span x-show="discussionMetadataNote" role="status" data-session-discovery-note
                    class="text-sm text-base-content/60" x-text="discussionMetadataNote"></span>
              <!-- The cache's age, at the end of the tab row. It rode the scope
                   row until 2026-11-16, when the scope group moved beside the
                   timeline and left that row empty. "Crawling…" still replaces
                   the age while a pass runs, which is the one thing this
                   reading has to be able to say about itself. -->
              <!-- Off on Gemini's Latest and on Local: each draws its own
                   source, with its own age and its own re-read. -->
              <div x-show="sessionTab !== 'local' && !(sessionTab === 'gemini' && geminiOrder === 'latest')" class="ml-auto shrink-0 flex items-center gap-2" data-at="session-age">
                ${crawlLine('sessions', 'sessionsBusy')}
                ${agePill('sessions', "['sessions','activity']", 'Sessions and branches', 0, 'window.__app?.refreshActivityGroup()', 'tap to check both now')}
              </div>
            </div>

            <!-- ── The tab's own switch, a row under the tabs ──────────────
                 A third level (the Sessions tab's Cards or Table, the Gemini
                 tab's ordering) takes a row of its own under the tab strip,
                 drawn as the Map's second strip (map.js, frame:subtabs), as
                 the owner asked on 2026-12-17: "By area and By topic should
                 appear on a separate row ... As well as Latest? Look for
                 consistent treatment." The Gemini tab's health badge closes
                 the row at its right. -->
            <div x-show="authed && (sessionLayoutTab || sessionTab === 'gemini')" class="flex items-center gap-2 mb-3 min-w-0" :class="sessionTab === 'table' && 'flex-wrap'" data-at="session-switch-row">
              <!-- The Sessions tab's layout switch: Cards (tab=list) or Table
                   (tab=table), over the same filtered rows. -->
              <div x-show="sessionLayoutTab" class="relative flex flex-nowrap min-w-0 max-w-full overflow-x-auto [scrollbar-width:thin] items-center gap-0.5 rounded-lg bg-base-200/40 p-0.5 w-fit" role="radiogroup" aria-label="Layout" data-slot="frame:session-layout" data-at="session-layout">
                <template x-for="v in [
                    { key: 'list',  label: 'Cards', icon: 'ph-cards', note: 'Each session as a card, with the branches it left nested under it' },
                    { key: 'table', label: 'Table', icon: 'ph-table', note: 'The same sessions as a sortable table with a filter under every column, one row per session or per session-and-branch pair. Branches have a table of their own on the Branches view' },
                  ]" :key="v.key">
                  <button role="radio" @click="setSessionLayout(v.key)" :data-at="'session-layout-' + v.key" :data-title-tip="v.note" :data-title-tip-lead="v.label"
                          :aria-checked="sessionTab === v.key" :aria-label="v.label"
                          class="shrink-0 whitespace-nowrap flex items-center gap-1.5 px-2.5 py-1 rounded-md text-sm font-medium transition-colors"
                          :class="sessionTab === v.key ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/50 hover:text-base-content'">
                    <i class="ph text-base" :class="v.icon"></i><span x-text="v.label"></span></button>
                </template>
              </div>
              ${seat('sessionTableControls')}
              ${seat('geminiControls')}
            </div>
            ${readFailure('sessions', 'sessions')}
            ${seat('standing')}
            <h3 x-show="authed && sessionTab === 'list' && !sessionStrip && activeSessionScope !== 'list' && standingRows.length && sessionNodes.length"
                class="px-2 mb-2 text-sm font-semibold uppercase tracking-wide text-base-content/50" data-standing-other>Other</h3>

            <!-- ── Launched chips ────────────────────────────────────────────
                 Sessions another Claude session started with create_session,
                 rather than the owner: batches of readers and tests, mostly,
                 which crowd a repo's count on the Repos tab. Shown by default
                 and labelled, never left out, since one can be ordinary work;
                 this row shows only them or leaves them out. Every tab follows
                 it, so it is drawn on every tab whose rows are sessions, with
                 counts taken as sessionLaunchedCounts says. The robot is the
                 mark a launched session carries in the list and the table. -->
            <div x-show="showLaunchedChips" x-cloak data-slot="frame:count-chips" data-session-launched
                 class="flex items-center gap-1.5 mb-3 -mx-1 px-1 pb-0.5 overflow-x-auto">
              <button @click="sessionLaunched = ''"
                      data-title-tip="Every session, whoever started it"
                      class="${estatePill} transition-colors"
                      :class="${chipLit("!sessionLaunched")}">
                All<span class="font-mono opacity-60 tabular-nums" x-text="sessionLaunchedCounts.all"></span></button>
              <button @click="sessionLaunched = (sessionLaunched === 'only' ? '' : 'only')" data-launched="only"
                      data-title-tip="Only the sessions another Claude session launched" data-title-tip-lead="Launched"
                      aria-label="Launched by another session"
                      class="${estatePill} transition-colors"
                      :class="${chipLit("sessionLaunched === 'only'")}">
                <i class="ph ph-robot text-[17px] leading-none" aria-hidden="true"></i>
                <span class="font-mono opacity-60 tabular-nums" x-text="sessionLaunchedCounts.launched"></span></button>
              <button @click="sessionLaunched = (sessionLaunched === 'hide' ? '' : 'hide')" data-launched="hide"
                      data-title-tip="Leave out the sessions another Claude session launched" data-title-tip-lead="Not launched"
                      aria-label="Not launched by another session"
                      class="${estatePill} transition-colors"
                      :class="${chipLit("sessionLaunched === 'hide'")}">
                <i class="ph ph-user text-[17px] leading-none" aria-hidden="true"></i>
                <span class="font-mono opacity-60 tabular-nums" x-text="sessionLaunchedCounts.rest"></span></button>
            </div>

            <!-- Repo chips, same contract as the Open view's: only repos that
                 actually appear get one, and the row hides below two of them,
                 since a filter with one option is furniture. A session lists a
                 repo when that checkout was its working directory, which is
                 narrower than "worked in" (an absolute-path Read never moves
                 the cwd), or when one of its branches lives there.

                 MARK AND COUNT, no name, like the state chips below: each repo
                 is drawn by its own mark, the one the sidebar and the session
                 cards already use, and the name leads the title-tip. They
                 carried the name in mono until 2026-11-16, and eleven names
                 ran past a phone's width.

                 ONE SIZE OF MARK ACROSS THE TWO ROWS. An emoji's ink fills its
                 em and a Phosphor glyph's about three quarters of it, so at one
                 font size the state chips' emoji drew about half again as tall
                 as these marks (measured 2026-11-16: 17.5px of ink against
                 11.5 to 14.5). The emoji are set at 13px and the marks at
                 17px. An emoji's size varies by platform, so the pair was
                 matched by eye on the owner's desktop (2026-11-17): at 20px
                 and then 18px the marks read larger than the emoji.

                 A REPO THAT DECLARES NO ICON is drawn from its parent, its
                 parent's mark in a dashed ring (repoMarkHtml says how). -->
            <div x-show="authed && (sessionLayoutTab || (sessionDiscussion && sessionRowsTab)) && !sessionsLoading && (sessionRepos.length > 1 || (sessionDiscussion && sessionRepoFilter))" data-slot="frame:count-chips"
                 class="flex items-center gap-1.5 mb-3 -mx-1 px-1 pb-0.5 overflow-x-auto">
              <button @click="sessionRepoFilter = ''"
                      class="${estatePill} transition-colors"
                      :class="${chipLit("!activeSessionRepo")}">
                All<span class="font-mono opacity-60" x-text="scopedNodes().length"></span></button>
              <template x-for="r in sessionRepos" :key="r.repo">
                <button @click="sessionRepoFilter = (activeSessionRepo === r.repo ? '' : r.repo)"
                        :data-title-tip="r.count + ' of these sessions worked in it or left a branch there'" :data-title-tip-lead="r.repo"
                        :aria-label="r.repo + ', ' + r.count" :data-repo="r.repo"
                        class="${estatePill} transition-colors"
                        :class="${chipLit("activeSessionRepo === r.repo")}">
                  <span class="inline-flex leading-none" x-html="repoMarkHtml(r.repo, { cls: 'text-[17px]' })"></span>
                  <span class="font-mono opacity-60" x-text="r.count"></span></button>
              </template>
            </div>

            <!-- ── State chips ───────────────────────────────────────────────
                 The second narrowing axis, and the one that answers the
                 question a list of sessions is scanned with: which of these
                 still want something. Same contract as the repo row above,
                 including hiding below two options, since a filter with one
                 option is furniture.

                 GLYPH AND COUNT, no label. The glyph is the whole word here:
                 it is the one the reply itself ended with, so a reader who has
                 seen the chat needs no legend, and one who has not gets the
                 sentence in the tooltip. A row of eleven named chips would
                 also not fit a phone, which is the other half of it. -->
            <div x-show="authed && (sessionLayoutTab || (sessionDiscussion && sessionRowsTab)) && !sessionsLoading && (sessionStates.length > 1 || (sessionDiscussion && sessionStateFilter))" data-slot="frame:count-chips"
                 class="flex items-center gap-1.5 mb-3 -mx-1 px-1 pb-0.5 overflow-x-auto">
              <button @click="sessionStateFilter = ''"
                      data-title-tip="Every session in this scope, whatever it closed in, including those that closed in no state at all"
                      class="${estatePill} transition-colors"
                      :class="${chipLit("!activeSessionState")}">
                All<span class="font-mono opacity-60" x-text="repoScopedNodes.length"></span></button>
              <template x-for="s in sessionStates" :key="s.key">
                <button @click="sessionStateFilter = (activeSessionState === s.key ? '' : s.key)"
                        :data-title-tip="s.note"
                        class="${estatePill} transition-colors"
                        :class="${chipLit("activeSessionState === s.key")}">
                  <span class="text-[13px] leading-none" x-text="s.mark"></span>
                  <span class="hidden xl:inline" x-text="stateWords(s.key)"></span>
                  <span class="font-mono opacity-60" x-text="s.count"></span></button>
              </template>
            </div>

            <!-- ── What the list says about itself ──────────────────────────
                 The list is the one scope whose count can exceed what the pane
                 can draw: an id this crawl has not folded in has no record to
                 read, and a search or a chip can hide a listed session. So the
                 line states each figure and never only the one on screen. It
                 also carries the list's two verbs: pass it on, or put it down.
                 Shown under every tab, because the list narrows the Table's
                 session and pair grains too. -->
            <div x-show="authed && !sessionsLoading && activeSessionScope === 'list'"
                 class="flex items-center gap-2 flex-wrap text-sm text-base-content/50 mb-3">
              <span x-text="sessionListIds.length + ' listed in this address'"></span>
              <span x-show="sessionListMissing.length" class="text-warning/80"
                    :data-title-tip="'Not in this crawl: ' + sessionListMissing.join(', ') + '. The list carries short ids and a record is reached by its day, so an id the sessions cache has not folded in cannot be read here. Tap “checked” above to read the store now, or open it on pages/session.html, which resolves an id against the store by suffix.'"
                    x-text="sessionListMissing.length + ' not in this crawl'"></span>
              <span x-show="sessionListHidden.length" class="text-warning/80"
                    :data-title-tip="'Listed but hidden by the search, the topic or a chip: ' + sessionListHidden.join(', ')"
                    x-text="sessionListHidden.length + ' hidden by the search or a chip'"></span>
              <button @click="copySessionListLink()" class="underline underline-offset-2 hover:text-base-content"
                      data-title-tip="Copy an address that reopens this list">Copy the list</button>
              <button @click="clearSessionList()" class="underline underline-offset-2 hover:text-base-content"
                      data-title-tip="Drop the list and return to the default scope">Clear</button>
            </div>

            <!-- ── THE DAY LANE, one copy for every rail below it ────────
                 The rails in the rows share a span AND a left edge, so the days
                 are drawn once here rather than 298 times down the list.

                 THE PADDING IS THE CARD'S OWN, ARITHMETIC INCLUDED (and no
                 backticks in this comment: the markup around it is a JS
                 template literal). A card carries a 4px left accent border and
                 12px of padding either side, so its content starts 16px in and
                 ends 12px short: pr-3 here, and no second inset inside it. The
                 left side has no padding because the scope button sits in it,
                 flush with the cards' edge, and --scope-gutter makes up the
                 difference on each card's rail (scopeGutter says how).
                 The first draft nested px-3 inside pl-4 and put the lane 12px
                 right of every rail it labels, which is visible at a glance and
                 is the whole failure mode of aligning one element to another it
                 does not contain. Change the card's padding and this follows.

                 STICKY, because the lane is the rail's legend and a long scope is
                 hundreds of rows: unpinned it scrolls away in the first flick and leaves
                 every rail below it an extent-less row of marks. It pins to the
                 scrolling pane (the estate pane is the overflow-y-auto), so the
                 chips above it scroll under and the days stay put.

                 The left end is dated and the right end says "now", because the
                 one thing a timeline must never leave to inference is its own
                 extent, and of the two ends only one needs a date. -->
            <div x-show="authed && sessionRowsTab && !sessionsLoading"
                 data-session-lane data-slot="frame:contents-rail"
                 class="sticky top-0 z-10 bg-base-100 pr-3 pt-1 pb-1.5 flex items-center gap-4">
              <!-- ── THE TIME SCOPE, at the head of the line it sizes ──────
                   The window sets the timeline's extent, so its control leads
                   the timeline and pins with it. It was a row of chips two
                   rows above until 2026-11-16.

                   ONE BUTTON, AND IT SHOWS THE WINDOW IN FORCE. A calendar
                   holding 1, 3 or 7, or an asterisk for the whole range: the
                   owner's design, drawn here because Phosphor has no such set.
                   It is as tall as the capsules, the marks and the labels
                   together, with nothing drawn behind it, so it reads as the
                   timeline's own head. Its badge is the count in that window.

                   A TAP OPENS THE OTHER WINDOWS, each with its icon, its
                   length in words and its count, so "1 day 0, 7 days 4" still
                   says where a filter's matches are. Three buttons side by
                   side said the same and cost each card's rail 124px; one
                   costs 48.

                   A FIXED GUTTER KEEPS THE RAILS ALIGNED. The button is one
                   34px slot whatever its count, flush with the cards' left
                   edge, and --scope-gutter on the pane sets each card's rail
                   in by the same distance the timeline starts at. So the
                   timeline and every rail under it still share a left edge, a
                   right edge and a span.

                   SHOWN WITHOUT THE TIMELINE on the Table and Areas tabs and
                   on an empty scope, since the scope applies there too and an
                   empty window needs its way out. -->
              <div class="relative shrink-0" @click.outside="timeMenu = false" @keydown.escape="timeMenu = false"
                   role="group" aria-label="Time scope" data-slot="frame:count-chips">
                <button type="button" @click="timeMenu = !timeMenu" aria-haspopup="menu" :aria-expanded="timeMenu ? 'true' : 'false'"
                        :aria-label="'Time scope: ' + sessionScopeMeta.label"
                        :data-title-tip="timeMenu ? '' : sessionScopeMeta.label + ' · ' + sessionScopeMeta.note" :data-scope="sessionScopeMeta.key"
                        class="relative grid place-items-center justify-items-start h-7 w-[34px] rounded-lg text-primary transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
                  <span class="grid place-items-center" x-html="scopeIcon(sessionScopeMeta)"></span>
                  <span class="absolute -top-0.5 right-0 min-w-[15px] h-3.5 px-[3px] rounded-full ring-[1.5px] ring-base-100 bg-primary text-primary-content
                               font-mono text-[9px] leading-[14px] font-semibold tabular-nums text-center"
                        x-text="scopeCount(sessionScopeMeta.count)"></span>
                </button>
                <template x-if="timeMenu">
                  <ul role="menu" class="menu absolute left-0 top-full z-30 mt-1 w-44 rounded-box border border-base-300 bg-base-100 p-1 text-base shadow-lg">
                    <template x-for="s in sessionScopes" :key="s.key">
                      <!-- The tap re-anchors the rail's right edge with the scope
                           it sets: see railNow for why that is where the clock
                           is read rather than on a timer. -->
                      <li><button type="button" role="menuitemradio" :aria-checked="String(activeSessionScope === s.key)" :data-scope="s.key"
                                  :class="activeSessionScope === s.key && 'text-primary font-semibold'"
                                  @click="sessionScope = s.key; railNow = Date.now(); timeMenu = false">
                        <span class="inline-flex" x-html="scopeIcon(s, 20)"></span>
                        <span class="grow" x-text="s.menu || s.label"></span>
                        <span class="font-mono text-sm tabular-nums opacity-60" x-text="s.count"></span></button></li>
                    </template>
                  </ul>
                </template>
              </div>
             <div class="flex-1 min-w-0">
              <!-- A class and not x-show, which hides and shows on a later
                   frame: rows and an addressed session's strip landing in one
                   frame left the timeline drawn over the strip. -->
              <div :class="sessionTab === 'list' && sessionNodes.length && sessionRailSpan.ms && !sessionStrip ? '' : 'hidden'">
              ${seat('lane')}
              </div>
             </div>
            </div>
            <!-- The backfill, said once by the pane: a row summarised before the
                 state existed draws the same empty slot as a session that closed
                 in none. Only the rows a crawl would fix are counted. -->
            <p x-show="authed && sessionTab === 'list' && !sessionsLoading && sessionsBehindState"
               class="text-sm text-base-content/40 mb-3"
               x-text="sessionsBehindState === 1
                 ? '1 row here predates the closing state and draws no marker either way. Tap “checked” above to read it.'
                 : sessionsBehindState + ' rows here predate the closing state and draw no marker either way. Tap “checked” above to read them.'"></p>

            <div x-show="authed && sessionsLoading" class="flex justify-center py-16">
              <span class="loading loading-dots loading-md opacity-30"></span>
            </div>

            <div x-show="authed && sessionTab === 'list' && !sessionsLoading && !sessionsReadError && !sessionSearchPending && !discussionError && !sessionNodes.length"
                 class="rounded-xl bg-base-200/40 p-4 text-base text-base-content/60 max-w-lg">
              <span x-text="'Nothing in ' + sessionScopeMeta.label + '.'"></span>
              <!-- Which of the two emptied it, because the reader's next move
                   differs: an empty cache wants a check, a query that matched
                   nothing wants a wider scope or the exhaustive pass. -->
              <span x-show="activityQuery.trim() && allSessionRows.length && !activityCounts?.sessions"
                    x-text="' No session matches ' + JSON.stringify(activityQuery.trim()) + '.'"></span>
              <!-- Matches the scope or a chip hides: say where they are rather
                   than that there are none, with the one tap that shows them. -->
              <span x-show="activityQuery.trim() && activityCounts?.sessions">
                <span x-text="' ' + window.plural(activityCounts?.sessions, 'session matches', 'sessions match') + ' outside this view.'"></span>
                <button type="button" class="link link-primary" @click="showQueryIn('sessions')">Show all</button></span>
              <span x-show="!allSessionRows.length"> The sessions cache is empty. Tap “checked” above to read the store now.</span>
            </div>

            <!-- data-pattern and data-part declare this a List and name its
                 parts (data/ui-units/codebook.md, "Declaring a pattern in
                 markup"); nothing at runtime reads them. -->
            <div x-show="authed && sessionTab === 'list' && sessionNodes.length && !sessionStrip" class="flex flex-col" :class="sessionGroups ? '' : 'gap-2'"
                 x-ref="sessionCards" data-pattern="list" data-part="list">
              <!-- PAGED, sixty at a time. Unpaged, All drew all 889 sessions
                   at once, about 98,000 elements, and the Activity query's
                   lift put a reader there on a keystroke: the page froze. The
                   rail above still sums every listed session, since it reads
                   sessionNodes and not the page. -->
              <template x-for="n in sessionListItems" :key="n.key">
               <div :data-session-item="n.head ? 'head' : n.more ? 'more' : 'card'"
                    :class="!sessionGroups ? '' : n.head ? 'py-0.5' : 'ml-2 sm:ml-3 pl-2 sm:pl-3 pb-2 border-l border-base-300'">
                <!-- A GROUP'S HEAD: the standing session that started its
                     sessions (or none, for Other sessions), with a count and
                     the newest activity. Shut by default; the cards below it
                     exist only while it is open (sessionListItems). -->
                <template x-if="n.head">
                  <button type="button" @click="toggleSessionGroup(n.head)" :aria-expanded="String(sessionGroupIsOpen(n.head))"
                          :data-session-group="n.head.p ? n.head.p.name : 'other'" :data-title-tip="sessionGroupTip(n.head)"
                          class="flex w-full items-center gap-2 min-w-0 rounded-lg px-2 py-1.5 text-left hover:bg-base-200/60 transition-colors"
                          :class="sessionGroupIsOpen(n.head) ? 'bg-base-200/40' : ''">
                    <i class="ph text-sm text-base-content/40 shrink-0" :class="sessionGroupIsOpen(n.head) ? 'ph-caret-down' : 'ph-caret-right'"></i>
                    <template x-if="n.head.p && standingIconSrc(n.head.p)"><img :src="standingIconSrc(n.head.p)" alt="" class="size-5 shrink-0"></template>
                    <span x-show="n.head.p && !standingIconSrc(n.head.p)" class="w-5 shrink-0 text-center text-base leading-none" x-text="n.head.p?.emoji || ''"></span>
                    <i x-show="!n.head.p" class="ph ph-dots-three-circle w-5 shrink-0 text-center text-lg text-base-content/40"></i>
                    <span class="min-w-0 truncate font-medium" x-text="sessionGroupLabel(n.head)"></span>
                    <span class="shrink-0 text-sm tabular-nums text-base-content/50"><span class="font-mono" x-text="n.head.nodes.length"></span><span x-show="n.head.p" class="hidden sm:inline"> started</span></span>
                    <span x-show="n.head.at" class="ml-auto shrink-0 font-mono text-sm text-base-content/40" :data-title-tip="'Latest activity among these sessions, ' + whenAgo(n.head.at)" x-text="window.GH.agoShort(n.head.at)"></span>
                  </button>
                </template>
                <template x-if="n.more">
                  ${moreButton('n.shown', 'n.more.nodes.length', 'showMoreInGroup(n.more)')}
                </template>
                <template x-if="!n.head && !n.more">
                <!-- No title on the card. The rail's legend hung here, so a
                     native tooltip fired over every line inside it, the ask
                     included, and raced the styled card that line opens: two
                     tooltips for one hover, saying different things. It moved
                     to the day, one token right of the rail it explains. -->
                <!-- The row's ANCHOR, which is what a lane tap scrolls to. The
                     x-for key is already this string; it is repeated in the DOM
                     because a keyed element is not addressable from outside
                     Alpine, and the lane has to find this card without holding
                     a reference to it. The flash is the tap's receipt: the
                     scroll lands among near-identical cards and a ring is the
                     cheapest answer to "which one". -->
                <div class="rounded-lg border-l-4 pl-3 py-2 transition-colors hover:brightness-[1.02]"
                     :data-session-node="n.key" data-part="item"
                     :aria-current="sessionIsOpen(n) ? 'true' : null"
                     :class="sessionAccent(n) + (sessionIsOpen(n) ? OPEN_ROW : SHUT_ROW)
                              + (sessionFlash === n.key ? ' ring-2 ring-[var(--color-primary)]/40' : '')">

                <!-- A STUB: a session named by a branch's Claude-Session commit
                     trailer, with no record in the store. It is the reason this
                     list reaches past the recorder's window at all, so it gets
                     a row of its own rather than being dropped, and says out
                     loud that there is nothing to read. -->
                <template x-if="n.kind === 'stub'">
                  <div class="flex items-center gap-2 min-w-0">
                    <span class="font-mono text-base text-base-content/50 shrink-0 tabular-nums" data-part="meta" x-text="n.day"></span>
                    <!-- The state slot, empty and reserved, so a stub's id sits
                         in the same column as a record's name rather than a
                         glyph's width to its left. There is nothing to read it
                         from: a stub is a session with no record. -->
                    <span class="shrink-0 w-5"></span>
                    <!-- A title-tip, not a native title: the second sentence is a
                         fact, and a title reaches no phone (house style, rule 10). -->
                    <a :href="n.url" target="_blank" rel="noopener"
                       data-title-tip="Opens this session in Claude Code. No record was published for it, so there is no conversation to read here."
                       class="font-mono text-base font-semibold text-base-content/40 hover:text-primary transition-colors shrink-0"
                       data-part="title" x-text="n.id"></a>
                    <span class="font-mono text-xs text-base-content/30 shrink-0" data-part="meta"
                          data-title-tip="Named by a branch's Claude-Session commit trailer; no record in the sessions store">no&nbsp;record</span>
                  </div>
                </template>

                <!-- A RECORD. Everything below is the row this pane always drew,
                     taking its row from this scope, so the nesting cost the
                     row itself nothing. -->
                <template x-if="n.kind === 'record' && n.row?.light">
                  <div class="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0" data-session-light-row>
                    <span class="font-mono text-base text-base-content/50 tabular-nums" x-text="n.day"></span>
                    <button @click="openSessionDetail(n.row)" class="font-mono text-base font-semibold hover:text-primary"
                            :data-title-tip="sessionLabelNote(n.row)" x-text="n.id"></button>
                    <span class="text-sm text-base-content/60">Session details unavailable until opened</span>
                  </div>
                </template>
                <template x-if="n.kind === 'record' && !n.row?.light">
                <!-- A GETTER, not a plain row property, which is what this
                     was and which froze the row at first paint. x-data runs once
                     and x-for reuses a keyed element, so a node rebuilt under
                     the same session id reached the node and never reached the
                     scope reading it: a crawl repainted nothing. It shows up
                     twice. The live session's own record is rewritten on every
                     Stop, so its sha moves constantly and its row was the one
                     guaranteed to be stale; and a summarizer bump heals rows in
                     place, so a new field arrived in the cache and not on the
                     screen. Probed 2026-08-28: a second summarize() of the same
                     id, with a different ask, left the first ask on screen. -->
                <div x-data="{ get row(){ return n.row } }">
                  <div class="flex items-center gap-2 min-w-0">
                    <!-- Day and short id: the record's own filename, which is
                         how search.py --show addresses it, so what is on screen
                         is what you type at a terminal. -->
                    <!-- The day, and on a phone only the part that varies. A
                         list sorted by date repeats the year on every row and
                         spends four mono characters saying it; what a reader
                         is scanning for is which day. The full date returns at
                         sm, and the whole date is in the title either way.

                         Measured at 430px, where the row's name had been
                         truncating to two characters and a third icon in the
                         cluster was about to make that worse. This is where
                         the width came from.

                         It also carries the RAIL'S legend, which used to hang
                         on the whole card and so fired over the ask as well.
                         The day is the token immediately right of the coloured
                         edge, and it is the one thing in the row already
                         asking to be hovered for a longer form. -->
                    <span class="font-mono text-base text-base-content/50 shrink-0 tabular-nums" data-part="meta"
                          :data-title-tip="[row.day, sessionOutcomeNote(n)].filter(Boolean).join(' · ')">
                      <span class="sm:hidden" x-text="(row.day || '').slice(5)"></span>
                      <span class="hidden sm:inline" x-text="row.day"></span>
                    </span>
                    <!-- The closing state, in a slot the day's fixed width
                         lines up into a column down the list. Reserved even
                         when empty: the name beside it would otherwise shift
                         left by a glyph on every row that carries none, and a
                         column that jitters is not one the eye can run down,
                         which was the only reason to draw it. See
                         SESSION_STATE for what it reads and why it is a glyph
                         rather than a fourth use of colour.

                         IT OPENS THE SEQUENCE, and that is the whole reason it
                         became a control after shipping as a span. A session
                         closes at the end of every stretch of work, not once:
                         median 12 states a record over the 183 that carry any,
                         and 180 of them CHANGE state at least once. So the
                         glyph is the last frame of a history, and tapping it
                         opens that history in the prose card the ask line
                         already opens, newest first with the earlier ones a
                         scroll up.

                         Its native title went with the change. A title attribute and a
                         styled card fire on one hover and say different
                         things, which is the exact failure the rail's legend
                         made and the day is now carrying: two tooltips, one
                         gesture. What the note said is in the card.

                         Padded past the glyph with a negative margin, so the
                         target is a finger without the column moving. Two
                         characters is the tap size this row's own comments
                         complain about, and it was the argument for leaving
                         this a span. -->
                    <button class="cursor-pointer shrink-0 w-5 -my-1 py-1 text-center text-base leading-none
                                   hover:opacity-75 transition-opacity" data-part="meta"
                            :class="row.state ? '' : 'text-base-content/30 text-sm'"
                            @click.stop="openSessionCard(row, 'state', $event)"
                            @mouseenter="hoverSessionCard(row, 'state', $event)"
                            @mouseleave="hoverLeaveRowCard()">
                      <span x-show="!sessionStateSpinning(row)" x-text="sessionStateMark(row)"></span>
                      <span x-show="sessionStateSpinning(row)" x-cloak
                            class="loading loading-spinner loading-xs align-middle opacity-60"></span>
                    </button>
                    <!-- What the session is CALLED, and it leads: the title from
                         the export where it names this one, the branch-derived
                         slug otherwise. The fallback is per ROW, never per pane,
                         so a list never goes blank for the records that predate
                         the recorder's session-URL field while showing real
                         titles for the rows beside them. Which of the two is on
                         screen is in the tooltip, not in the styling: a title
                         and a slug read differently enough on their own, and a
                         second visual channel here would compete with the
                         failure rail.

                         It carried the id's weight until 2026-08-28, in second
                         place and at /70, which put the boldest thing on the
                         row on eight hex characters that distinguish sessions
                         from each other and describe none of them. A list is
                         scanned for the one about the submittal labels, so the
                         name reads first and the id follows as the address it
                         is. Both still open the session, which is what made
                         the swap free: the pair is an identifier and a label,
                         and only their order and weight moved. -->
                    <button x-show="sessionLabel(row)" @click="openSessionDetail(row)"
                            class="cursor-pointer text-base font-semibold truncate min-w-0 text-left
                                   hover:text-primary transition-colors" data-part="title"
                            :data-title-tip="sessionLabelNote(row)"
                            x-text="sessionLabel(row)"></button>
                    <button x-show="n.reviews?.length" type="button" @click="openReviews(n)" data-reviews data-part="meta"
                            :data-title-tip="reviewsTip(n.reviews?.length || 0)"
                            class="cursor-pointer inline-flex shrink-0 items-center gap-0.5 text-sm tabular-nums text-base-content/50 hover:text-primary">
                      <i class="ph ph-shield-check text-base" aria-hidden="true"></i><span x-text="n.reviews?.length"></span></button>
                    <!-- The id, which is the record's ADDRESS: day-then-id is
                         the filename in the store, so what is on screen is what
                         search.py --show takes and what the pointer block
                         copies. Demoted to the day's weight, since the two are
                         one string split around the name, and the title says
                         the filename whole so the split costs nothing.

                         It takes the bold back where a row has no name at all:
                         a session that never got a branch has nothing else to
                         be called, and an unemphasised id under a blank would
                         leave the row with no identity in the type.

                         AND IT GOES AWAY ON A PHONE, on the same argument the
                         day makes three lines up: eight fixed mono characters
                         is 85px of a 430px row spent on the token that
                         distinguishes sessions rather than the one that
                         describes them, and it was the name truncating to pay
                         for it. The address stays one tap away either way, on
                         the copy button that ends the line below, which writes
                         the pointer block that names it.

                         Unless there is no name, which is the row that has
                         nothing else to be: there the id stays at every width,
                         because the alternative is a row of a date and a
                         duration. -->
                    <button @click="openSessionDetail(row)" :data-part="sessionLabel(row) ? 'meta' : 'title'"
                            class="cursor-pointer font-mono text-base hover:text-primary transition-colors text-left shrink-0"
                            :class="sessionLabel(row) ? 'text-base-content/50 hidden sm:inline-block' : 'font-semibold'"
                            :data-title-tip="sessionRecordNote(row)" x-text="row.id"></button>
                    <!-- LAUNCHED: another Claude session started this one, not
                         the owner. The robot, and its title-tip; the chip row
                         above shows only these or leaves them out. -->
                    <span x-show="row.launched" x-cloak role="img" aria-label="Launched by another session"
                          data-session-launched-mark data-part="meta"
                          data-title-tip="Launched by another Claude session"
                          class="shrink-0 inline-flex text-lg leading-none text-base-content/60"><i class="ph ph-robot" aria-hidden="true"></i></span>

                    <div class="grow"></div>
                    <!-- The session's LIFESPAN, in the branch row's own shape
                         and its own helpers: how long ago it opened, then how
                         long ago it last did anything, as "9h → 1h". The right
                         number is the key the list is sorted on, and it was the
                         one fact the row did not show. Ordering by it while
                         displaying a duration left a list whose order could not
                         be read off it, which is what sent a reader looking for
                         a bug on 2026-09-04: three rows, descending durations,
                         and no way to see that the order was right.

                         It REPLACES the duration rather than joining it. Two
                         durations side by side are not distinguishable at a
                         glance, and the row's width is already spent (the name
                         truncates at 430px, which every comment above is about).
                         The exact minutes stay one hover away in the title, and
                         the span between the two numbers reads as the duration
                         to within its own rounding.

                         Same element, classes and dimming as the branch row
                         below it in the same card, so the two agree. And on the
                         same rule: the start is dropped when it rounds to the
                         same label as the tip, which is a session under an hour
                         and reclaims the width for exactly the rows that have
                         nothing to say with it. -->
                    ${lifespan('sessionStartAgo(row)', 'sessionLastAt(row)', 'sessionSpanTitle(row)', 'row.started', ' data-part="meta"')}
                  </div>
                  <!-- The opening ask, ONE LINE. It wrapped to two lines on a
                       phone and three on a desktop, and the owner found the
                       pane too cluttered to scan (2026-11-23), so the row keeps
                       the first line and the whole ask is on hover, or a tap
                       where nothing hovers.

                       It opens the ask card, which holds the ask alone. It
                       does not open the transcript: that card is every turn of
                       the conversation, opens at the closing reply, and hangs
                       off the turn count that names it. -->
                  <button x-show="row.ask" data-part="summary"
                          class="cursor-pointer block w-full min-w-0 mt-0.5 truncate text-left text-base text-base-content/60
                                 hover:text-base-content/80 transition-colors"
                          @click.stop="openSessionCard(row, 'ask', $event)"
                          @mouseenter="hoverSessionCard(row, 'ask', $event)"
                          @mouseleave="hoverLeaveRowCard()"
                          x-text="sessionAsk(row)"></button>
                  <!-- Open tending findings that name this session's record,
                       the same lines a branch row carries. -->
                  ${findingLines('sessionFindings(row)')}
                  <div x-show="sessionDetailErr && openSessionId === row.id"
                       class="text-base text-error font-mono mt-1" x-text="sessionDetailErr"></div>
                  <!-- ── THE SCOPE: which repos this session stood in ────────
                       The record has carried this since schema 1 and the pane
                       never showed it. Scope existed only as the filter chips
                       above the list (which say how many sessions touched a
                       repo, not which repos this one touched) and as the Repos
                       tab, so the row a reader is actually on could not answer
                       "where was this". The act that reads this set, opening
                       a new session in the same place, is on the session detail
                       page rather than here: a set the row never printed cannot
                       be checked before it is acted on.

                       ICONS, NOT TEXT NAMES. A repo declares its mark in its
                       .web-tools.json (read via repoIcon), which is what branch
                       cards below also show. Using icons fits the scope on a
                       single line even on narrow phone viewports where four
                       monospaced names wrapped onto two lines. The repo name
                       and details (branch, lines, or idle status) are carried
                       on data-title-tip so tapping on mobile or hovering on
                       desktop names the repo without navigating.

                       It sits between the ask and the counts because it belongs
                       with the ask: what was asked, and where. The counts are a
                       different question and keep their own line. -->
                  <div x-show="sessionRepoRows(row).length" data-part="meta"
                       class="flex items-center flex-wrap gap-x-2 gap-y-1 mt-1.5 text-base">
                    <template x-for="r in sessionRepoRows(row)" :key="r.name">
                      <span class="inline-flex items-center shrink-0 cursor-default p-0.5"
                            :class="r.idle ? 'text-base-content/25' : 'text-base-content/60'"
                            :data-title-tip="sessionRepoTip(r)"
                            :data-title-tip-lead="r.name"
                            :aria-label="sessionRepoNote(r)">
                        <span class="inline-flex" x-html="repoMarkHtml(r.name, r.idle ? { tint: 'text-base-content/25' } : {})"></span>
                      </span>
                    </template>
                  </div>
                  <div class="flex items-center flex-wrap gap-x-4 gap-y-1.5 mt-2 text-base">
                    <!-- The counts that say how big a session was, each one a
                         different axis: what the user said, and what the session
                         did. Tool failures are reflected inside the tools card
                         and tooltip rather than standing as a front-row button. -->
                    <button @click.stop="openSessionCard(row, 'turns', $event)"
                            @mouseenter="hoverSessionCard(row, 'turns', $event)"
                            @mouseleave="hoverLeaveRowCard()" data-part="meta"
                            class="cursor-pointer flex items-center gap-1 text-base-content/60 font-mono tabular-nums hover:text-primary transition-colors"
                            :aria-label="window.plural(row.exchanges, 'user turn') + ', ' + window.plural(row.messages, 'assistant message')">
                      <i class="ph ph-chats-circle text-lg opacity-60"></i><span x-text="row.exchanges"></span></button>
                    <button @click.stop="openSessionCard(row, 'tools', $event)"
                            @mouseenter="hoverSessionCard(row, 'tools', $event)"
                            @mouseleave="hoverLeaveRowCard()" data-part="meta"
                            class="cursor-pointer flex items-center gap-1 text-base-content/60 font-mono tabular-nums hover:text-primary transition-colors"
                            :aria-label="topToolsLabel(row)">
                      <i class="ph ph-wrench text-lg opacity-60"></i><span x-text="row.calls"></span></button>
                    <!-- The fan-out. Absent rather than zero on a session that
                         dispatched none: "none ran" and "not captured" are
                         different answers and a zero states the wrong one. The
                         count is what ran where schema 8 says so and the tool
                         tally otherwise, a union that answers on 30 of 341
                         records rather than on the 1 the accurate field
                         reaches; the summarizer's agents field says why.
                         Warning-coloured when a dispatch launched and never
                         reported, which needs schema 8 and is the silent drop
                         worth seeing. A refusal is not that: it is visible in
                         the tool result and rides the label. -->
                    <button x-show="row.agents" @click.stop="openSessionCard(row, 'tools', $event)" data-part="meta"
                            @mouseenter="hoverSessionCard(row, 'tools', $event)"
                            @mouseleave="hoverLeaveRowCard()"
                            class="cursor-pointer flex items-center gap-1 font-mono tabular-nums transition-colors"
                            :class="row.agentsUnaccounted ? 'text-warning hover:underline underline-offset-2'
                                                          : 'text-base-content/60 hover:text-primary'"
                            :aria-label="agentsLabel(row)">
                      <i class="ph ph-tree-structure text-lg opacity-60"></i><span x-text="row.agents"></span></button>
                    <!-- File attention: how many distinct files this session
                         opened, with the busiest few in the tooltip. Absent on
                         a pre-schema-3 record rather than shown as zero, since
                         "not captured" and "opened nothing" are different
                         answers and only one of them is about the session. -->
                    <button x-show="row.filesTotal" @click.stop="openSessionCard(row, 'files', $event)" data-part="meta"
                            @mouseenter="hoverSessionCard(row, 'files', $event)"
                            @mouseleave="hoverLeaveRowCard()"
                            class="cursor-pointer flex items-center gap-1 text-base-content/60 font-mono tabular-nums hover:text-primary transition-colors"
                            :aria-label="filesLabel(row)">
                      <i class="ph ph-files text-lg opacity-60"></i><span x-text="row.filesTotal"></span></button>
                    <span x-show="!row.filesTotal && row.schema < 3 && !row.assistant" data-part="meta"
                          class="flex items-center gap-1 text-base-content/30 font-mono tabular-nums"
                          data-title-tip="This record predates file-attention capture (schema 3); its files were never recorded.">
                      <i class="ph ph-files text-lg"></i><span>&mdash;</span></span>
                    <!-- What the person ATTACHED to the opening ask, which is a
                         different fact from the files above: those are what the
                         session opened, this is what it was handed. It is here
                         at all because the ask line no longer says so. The
                         mentions used to BE the ask (three upload paths spent
                         the whole 240-character budget and the question never
                         reached the row), so lifting them out of the text left
                         the row unable to say a document had been attached; the
                         count is where that fact went. Absent rather than zero,
                         like the two counters above it, and the tooltip carries
                         the names, since a filename is the whole of what is
                         worth knowing here. -->
                    <span x-show="(row.attachments || []).length" data-part="meta"
                          class="flex items-center gap-1 text-base-content/60 font-mono tabular-nums"
                          :data-title-tip="attachLabel(row)">
                      <i class="ph ph-paperclip text-lg opacity-60"></i>
                      <span x-text="(row.attachments || []).length"></span></span>
                    <!-- The guide this session wrote, where it wrote one. Read
                         from the record's own file attention rather than
                         through the branch: a branch says only that its head
                         CONTAINS the file, and it stops saying even that when
                         the PR merges, which is precisely when a guide starts
                         mattering. The record names the path and never stops.
                         Absent rather than dimmed when the session simply wrote
                         no guide, since that is the ordinary case and a page of
                         grey books would say nothing; the dimmed twin is for
                         the records that COULD not say, not for the ones with
                         nothing to report. -->
                    <template x-for="g in (row.guides || []).slice(0, 3)" :key="g[0]">
                      <a :href="guideRenderFor(row, g[0])" target="_blank" rel="noopener" data-part="links"
                         :data-title-tip="'Guide written in this session: ' + g[0]"
                         class="flex items-center gap-1 text-primary/80 hover:text-primary transition-colors">
                        <i class="ph ph-book-open-text text-lg"></i></a>
                    </template>
                    <span x-show="(row.guides || []).length > 3" class="font-mono text-sm text-base-content/50" x-text="'+' + ((row.guides || []).length - 3)"></span>
                    <!-- The Claude session itself, when the record could name
                         it, and a dimmed twin saying so when it could not.
                         Vanishing was the wrong absence: it read as the view
                         forgetting to render a link rather than as the record
                         having no id, and a reader cannot tell those apart from
                         a gap. Same treatment as the files icon above, for the
                         same reason, and the two titles separate the two
                         causes: the field did not exist yet, or it existed and
                         nothing filled it.

                         w-4, not the kit's default w-6, and the pair below
                         matches it. The counts beside it are Phosphor glyphs at
                         text-lg, whose drawn extent is 13.5 to 15.75px inside a
                         17 to 19px box; the mark is a stroked path whose rays
                         reach the edge of its own viewBox, so at w-6 it drew
                         23px of ink and sat visibly above the line. w-4 draws
                         15.25px, inside their range rather than beside it, and
                         it is the size branch-brief and session-brief already
                         give the mark on their tab rows.

                         Sized by DRAWN INK, not by the box, and the two differ
                         here in a way that box-matching would have missed: an
                         18px Phosphor box holds ~14.75px of glyph, a 24px mark
                         box holds ~23px of stroke. w-5 was tried first and read
                         a shade heavy still (19px), which is what the box
                         arithmetic alone would have called a match. The one
                         cost of w-4 is stroke weight, which scales with the
                         box: 1.47px against w-6's 2.2px. -->
                    <!-- The "!" on the mark: this session holds an older copy
                         of the default skill files than main's
                         (sessionDefaultChanged). Its tip names the files.
                         BESIDE the link, not inside it: a touch tap on anything
                         inside a link follows the link and opens no title-tip
                         (kits/title-tip.js, "On a control"), so here a tap on the
                         "!" reads what is stale and a tap on the mark opens the
                         session. Set diagonally off the mark's top-right
                         corner, one pixel over it; the padding and matching
                         negative margin widen the target without moving the
                         glyph, and the mr-1.5 keeps it off the count beside.
                         A muted "?" stands there when the files could not be
                         read, so whether the copy is older is not known. -->
                    <span x-show="row.agent" class="relative flex items-center"
                          :class="sessionDefaultMark(row) ? 'mr-1.5' : ''">
                      <a :href="row.agent" target="_blank" data-part="actions"
                         data-title-tip="Open this session in Claude Code"
                         class="flex items-center gap-0.5 hover:opacity-75 transition-opacity"
                         x-html="window.claudeMark.svg({ cls: 'w-4 h-4 shrink-0' })"></a>
                      <span x-show="sessionDefaultMark(row)" x-cloak data-part="meta" data-default-stale
                            class="absolute left-[calc(100%-1px)] -top-2 p-1 -m-1 text-[14px] leading-none font-black"
                            :class="sessionDefaultMark(row) === '!' ? 'text-error' : 'text-base-content/50'"
                            :data-title-tip-lead="sessionDefaultMark(row) === '!' ? 'Default skill files behind main' : 'Default skill files not compared'"
                            :data-title-tip="sessionDefaultNote(row)" x-text="sessionDefaultMark(row)"></span>
                    </span>
                    <span x-show="row.assistant" class="text-xs text-base-content/60" x-text="row.assistant + ' · Lenovo'"></span>
                    <span x-show="!row.agent && !row.assistant" class="flex items-center gap-1 text-base-content/30 font-mono" data-part="meta"
                          :data-title-tip="row.schema < 3
                                    ? 'This record predates harness-session capture (schema 3); its Claude session was never named.'
                                    : 'This record names no Claude session. Before 2026-08-07 the id could only be recovered from commit trailers, so a session that did not commit has none.'">
                      <span class="flex shrink-0"
                            x-html="window.claudeMark.svg({ cls: 'w-4 h-4 shrink-0', color: 'currentColor' })"></span><span>&mdash;</span></span>
                    <button x-show="row.tokens" @click.stop="openSessionCard(row, 'tokens', $event)" data-part="meta"
                            @mouseenter="hoverSessionCard(row, 'tokens', $event)"
                            @mouseleave="hoverLeaveRowCard()"
                            class="cursor-pointer flex items-center gap-2.5 font-mono tabular-nums text-base-content/40 hover:text-primary transition-colors"
                            :aria-label="tokenLabel(row)">
                      <span x-text="tokenShort(row)"></span>
                    </button>
                    <!-- ── The row's actions, at the end of the line ──────────
                         They used to ride the identity row, right-aligned
                         past the duration. They read fine there and cost the
                         one thing that row cannot spare: the session TITLE,
                         which both identifies the row and opens its brief, and
                         which was truncating to show-rep… at 430px to pay for
                         them.

                         Down here they sit among the other icon buttons, where
                         a reader already looks for something to press, and the
                         identity row goes back to being identity: a day, an id,
                         a name, how long it ran. The branch row moved its own
                         pair the same way in the same commit.

                         FACTS FIRST, then what acts: the counts say how big the
                         session was, the token headline closes them, and these
                         are what you press. Cards is the primary and sits where
                         the eye lands after reading the numbers; copy is last,
                         being the one nobody reaches for twice. Leading the
                         line was tried first and rendered: it works and it puts
                         the press before the facts, which is not how the row is
                         read. -->
                    <!-- ONE SPAN, so the pair travels together. Loose in the
                         wrapping flex they are two items, and at 430px the line
                         broke between them: cards ended one row and the rest
                         started the next, left-aligned under the counts. A cluster
                         that splits is not a cluster. It held three until the ⧉
                         went (see below), and the span survives the loss because
                         two is still a cluster. -->
                    <!-- THE ONE auto margin on this line, and it moved here from
                         the token headline. Two of them is what put a gap in the
                         middle of the row on a desktop: tokens pushed itself right,
                         then the cluster pushed itself right again, and the figure
                         floated between the counts and the actions with nothing
                         either side. One margin makes the tail a single
                         right-aligned group, tokens included.

                         It also resolves per FLEX LINE, so when the run overflows
                         at 430px the cluster wraps alone and still holds the right
                         rather than falling in under the counts. -->
                    <span class="flex items-center gap-2 shrink-0 ml-auto" data-part="actions">
                      <!-- CARDS: the conversation, one exchange at a time. This
                           is the row's primary action and it is why the id could
                           stop being it. It leads the cluster and wears the
                           colour, the same rule branch-brief and
                           session-brief follow on their tab rows: one control
                           here is what most readers came for, and it is this. -->
                      <button @click.stop="openSession(row)"
                              :data-title-tip="row.exchanges ? 'Read ' + window.plural(row.exchanges, 'card') + ' one at a time'
                                                    : 'Read this session as a conversation'"
                              class="cursor-pointer flex items-center text-primary/70 hover:text-primary transition-colors shrink-0">
                        <i class="ph text-xl" :class="sessionDetailLoading && openSessionId === row.id
                                                        ? 'ph-circle-notch animate-spin' : 'ph-cards-three'"></i></button>
                      <button @click.stop="copySessionPointer(row)"
                              data-title-tip="Copy a pointer to this session: id, name, opening ask, store path, page link, and the search.py command a later session can run"
                              class="cursor-pointer flex items-center text-base-content/30 hover:text-primary transition-colors shrink-0">
                        <i class="ph ph-copy text-lg"></i></button>
                    </span>
                  </div>

                  ${window.EstateRail.row()}

                </div>
                </template>

                <!-- ── The branches this session left behind ─────────────────
                     ONE LIST, a single bordered surface with a hairline
                     between lines, rather than a tile per branch. A tile per
                     branch made sense while each held a full branch row; once
                     each became one line, a stack of separate boxes read as
                     several things where there is one list (the owner,
                     2026-11-23). The lines share one plain surface, and the
                     PR's state is the mark after its number (branchLineMark),
                     bold and in full colour, rather than a fill: the fill and
                     the mark said the same thing twice. -->
                <!-- data-pattern and data-part declare the nested branches a
                     List of their own (data/ui-units/codebook.md, "Declaring a
                     pattern in markup"), so the parts branchRowBody carries
                     belong to the branch rather than to the session around it;
                     nothing at runtime reads them. -->
                <div x-show="n.children.length"
                     class="mt-2 ml-1 flex flex-col overflow-hidden rounded-lg border border-base-300
                            divide-y divide-base-300"
                     data-pattern="list" data-part="list">
                  <template x-for="b in n.children" :key="b.repo + '/' + b.name">
                    <!-- ONE LINE per branch: the repo's glyph, the PR as
                         repo#number with its state, then what the branch is
                         (the PR's title, else its newest commit's subject).
                         repo#number is how a reply cites a pull request, so
                         the line reads as the citation does. The owner found
                         the full tile too much for a pane of sessions
                         (2026-11-23). The tile itself is not gone: hovering the
                         line, or tapping it, opens the branch panel-tip, which
                         draws branchRowBody whole, so every control and hover
                         card the Branches pane has is one gesture away and
                         still has one definition. The branch NAME leaves the
                         line because a harness-made name repeats across the
                         repos a session touched and describes none of them.

                         A div acting as a button, not a button, because the
                         state mark inside it is a control of its own and a
                         button cannot hold one. The mark opens the GUIDE PEEK,
                         a panel-tip holding the PR's state and its guide: on
                         hover where the pointer can hover, where a click goes
                         on to the branch's Guide pane, and on a tap where it
                         cannot, since a phone has no hover to peek with. The
                         peek's Open guide button follows through either way.
                         The peek carries the state's label, so the mark has no
                         title-tip of its own: one hover, one popup. -->
                    <div role="button" tabindex="0" data-part="item" data-branch-line
                         class="flex items-center gap-2 w-full min-w-0 px-2.5 py-1 text-left cursor-pointer
                                transition-colors hover:brightness-[1.02]"
                         :class="branchLineClass(b)"
                         :aria-current="branchIsOpen(b) ? 'true' : null"
                         :aria-label="'Branch ' + b.repo + '/' + b.name"
                         @click.stop="toggleBranchTip(b, n.children, $event.currentTarget)"
                         @keydown.enter.prevent.stop="toggleBranchTip(b, n.children, $event.currentTarget)"
                         @keydown.space.prevent.stop="toggleBranchTip(b, n.children, $event.currentTarget)"
                         @mouseenter="hoverBranchTip(b, n.children, $event.currentTarget)"
                         @mouseleave="leaveBranchTip($event)">
                      <span class="inline-flex shrink-0" x-html="repoMarkHtml(b.repo)"></span>
                      <span class="shrink-0 font-mono text-sm" data-part="title"><span
                            class="text-base-content/50" x-text="repoShort(b.repo)"></span><span
                            x-show="rowPR(b)" class="font-bold text-base-content/80"
                            x-text="rowPR(b) ? '#' + rowPR(b).number : ''"></span></span>
                      <button type="button" x-show="branchLineMark(b)" data-branch-mark
                              class="cursor-pointer group shrink-0 -ml-1 -my-0.5 flex items-center rounded px-0.5 py-0.5"
                              :aria-label="(branchLineMark(b)?.label || '') + '. Show the PR guide'"
                              @click.stop="tapBranchMark(b, n.children, $el)"
                              @keydown.enter.stop @keydown.space.stop
                              @mouseenter="holdBranchTip(); hoverBranchTip(b, n.children, $el, 'guide')"
                              @mouseleave="leaveBranchMark($event, b, n.children, $el)">
                        <i class="ph-bold text-base group-hover:text-primary transition-colors"
                           :class="branchLineMark(b) ? branchLineMark(b).icon + ' ' + branchLineMark(b).cls : ''"></i>
                      </button>
                      <span class="min-w-0 grow truncate" data-part="summary"
                            :class="branchLine(b)?.pr ? 'text-base text-base-content/70'
                                                      : 'font-mono text-sm text-base-content/50'"
                            x-text="branchLine(b)?.text || branchShort(b.name)"></span>
                    </div>
                  </template>
                </div>

                <p x-show="n.kind === 'record' && !n.row?.light && !n.children.length" data-part="meta"
                   class="text-base text-base-content/30 mt-1"
                   data-title-tip="Either the session committed nothing, or its branches are older than the branch crawl reaches">
                  no branch in the crawl's window</p>
                </div>
                </template>
               </div>
              </template>
              ${moreButton('sessionNodesShown.length', 'sessionNodes.length', 'sessionShowN += LIST_PAGE', '!sessionGroups && ')}

              <!-- The branches the tree cannot hold. No commit trailer and no
                   record naming them, so nothing says which act made them.
                   Unattributed, which is not the same claim as sessionless.

                   A COUNT THAT OPENS, not a list that is always open. The fact
                   is worth a line in a pane about sessions; the names are a
                   list nobody scrolls here to read, and the Branches pane is
                   where a branch is worked as a branch. Scoped like everything
                   else now (sessionOrphans), so the number belongs to the
                   window on screen and the rest is stated rather than drawn. -->
              <div x-show="sessionOrphans.length || sessionOrphansOutOfWindow"
                   class="rounded-lg bg-base-200/40 px-3 py-2 mt-1">
                <button type="button" @click="orphansOpen = !orphansOpen"
                        class="flex items-center gap-2 w-full text-left min-w-0
                               hover:text-primary transition-colors">
                  <i class="ph ph-question text-base-content/50 text-lg shrink-0"></i>
                  <span class="text-base font-medium"
                        x-text="sessionOrphans.length
                                  ? 'Unattributed branches (' + sessionOrphans.length + ')'
                                  : 'No unattributed branches in this window'"></span>
                  <!-- The remainder, said rather than drawn. A reader told
                       "six" in a Week view needs to know the estate holds more,
                       or the six read as the whole of it. -->
                  <span x-show="sessionOrphansOutOfWindow" class="text-base text-base-content/40"
                        x-text="'+' + sessionOrphansOutOfWindow + ' outside it'"></span>
                  <span class="grow"></span>
                  <i x-show="sessionOrphans.length" class="ph shrink-0 text-base-content/40"
                     :class="orphansOpen ? 'ph-caret-up' : 'ph-caret-down'"></i>
                </button>
                <div x-show="orphansOpen && sessionOrphans.length" x-cloak class="flex flex-col gap-1 mt-2">
                  <template x-for="b in sessionOrphans" :key="b.repo + '/' + b.name">
                    <div class="flex items-center gap-2 min-w-0 text-base">
                      <span class="font-mono text-base-content/40 shrink-0 tabular-nums" x-text="b.date.slice(0, 10)"></span>
                      <span class="font-mono text-base-content/40 shrink-0" x-text="repoShort(b.repo)"></span>
                      <a :href="branchPageFor(b.repo, b.name)" target="_blank" rel="noopener"
                         class="font-mono truncate min-w-0 hover:text-primary transition-colors" x-text="b.name"></a>
                    </div>
                  </template>
                  <!-- The hand-off. Pruning happens in the Branches pane, which
                       has the scopes and the per-branch controls for it; this
                       block only says the tree could not place these. -->
                  <button type="button" @click="goSub('branches')"
                          class="self-start mt-1 text-base text-base-content/50 hover:text-primary transition-colors">
                    Work these in Branches
                  </button>
                </div>
              </div>
            </div>

            <!-- ── Strip: one session open beside the list ──────────────────
                 The Branches strip's counterpart: opening a session from List
                 or Table shows a compact list of the rows it was opened from,
                 beside the session at 980px of pane and over it narrower
                 (kits/linked-swiper.js, html-style rule 11). The slide is the
                 takeover's own sessionBrief, mounted by the same render; the
                 head's door opens the takeover as a full view, and the row's
                 cards button still opens the transcript. All sessions, Escape
                 and Back return to the list where it was left. History: a
                 takeover at every width until 2026-12-17. -->
            <div x-show="authed && sessionStrip && sessionLayoutTab" x-cloak class="flex flex-col gap-2 min-w-0"
                 data-at="session-strip" @keydown.escape.window.capture="escapeStrip('sessions')">
              <div class="flex items-center gap-2">
                <button type="button" @click="closeStrip('sessions')" class="btn btn-ghost btn-sm gap-1.5 text-base"
                        data-at="session-strip-close" data-title-tip="Back to all sessions (Esc)">
                  <i class="ph ph-caret-left"></i><span>All sessions</span></button>
                <span class="font-mono text-sm text-base-content/50 tabular-nums"
                      x-text="window.plural(sessionStripRows.length, 'session')"></span>
              </div>
              <div x-ref="sStrip" class="h-[calc(100dvh-13rem)] min-h-[28rem] max-sm:-mx-4" data-pattern="linked-swiper">
                <div x-ref="sStripList" role="listbox" aria-label="Sessions" class="max-sm:px-4">
                  <template x-for="r in sessionStripRows" :key="r.id">
                    <div :data-srow="r.id" role="option" tabindex="-1" aria-selected="false"
                         class="cursor-pointer border-l-4 px-2.5 py-1.5 aria-selected:ring-2 aria-selected:ring-inset aria-selected:ring-primary"
                         :class="sessionStripAccent[r.id] || 'border-base-300 bg-base-100'" :data-title-tip="sessionLabel(r) || r.id">
                      <div class="flex items-center gap-1.5 min-w-0">
                        <span class="text-sm font-semibold truncate" x-text="sessionLabel(r) || r.id"></span>
                        <span class="ml-auto flex-none font-mono text-xs text-base-content/60 tabular-nums" x-text="window.GH.agoShort(sessionLastAt(r))"></span>
                      </div>
                      <div class="flex items-center gap-1 min-w-0 font-mono text-xs text-base-content/50">
                        <span x-show="sessionStripRepo(r)" class="inline-flex shrink-0" x-html="repoMarkHtml(sessionStripRepo(r))"></span>
                        <span class="truncate" x-text="repoShort(sessionStripRepo(r)) || r.day"></span>
                      </div>
                    </div>
                  </template>
                </div>
                <div x-ref="sStripCard"></div>
              </div>
            </div>

            ${partPane('table', 'tableOpen', 'sessionTable')}

            <!-- ── Repos: the repos the sessions worked in ──────────────────
                 A list of repos over (or beside) a card per repo, each card
                 one drawing of the repo's company: the repos it shared
                 sessions with, nearer the more of its sessions they were in
                 (lib/alpineComponents/session-repos.js). It replaced the Stars
                 tab and the repo graph on 2026-11-18. The pane fills the view
                 while it is open (sessionsFill), so the list and the card each
                 scroll inside themselves. Mounted only while open, since it
                 folds every row. -->
            <!-- ── Compactions tab ─────────────────────────────────────────
                 The compaction summaries in the session store, a list over a
                 strip (lib/alpineComponents/compactions.js, also the standalone
                 pages/compactions.html). An Activity pane until 2026-12-09.
                 Mounted on the first visit and kept, as Tending is, so
                 returning does not list the store again; the tab fills the
                 view (sessionsFill), since list and strip each scroll inside
                 themselves. compactionsCfg (init) hands it the shell's address
                 and the session titles this component already holds. -->
            <div x-show="authed && sessionTab === 'compactions'" class="flex min-h-0 flex-1 flex-col" data-pattern="linked-swiper">
              <template x-if="compactionsSeen">
                <div x-data="compactions(compactionsCfg)" class="flex-1 min-h-0 flex flex-col"></div>
              </template>
            </div>
            <!-- ── Local tab ────────────────────────────────────────────────
                 The Codex and Gemini conversations the Lenovo companion
                 captured (lib/alpineComponents/local-work.js, its
                 conversations pane). The Local work pane's second half until
                 2026-12-09; its checkouts are the Map's Checkouts tab. Mounted
                 only while open. -->
            <div x-show="authed && sessionTab === 'local'" data-sessions-local>
              <template x-if="authed && sessionTab === 'local'"><div x-data="localWork('conversations')"></div></template>
            </div>
            <div x-show="authed && sessionTab === 'repos'" class="flex min-h-0 flex-1 flex-col" data-pattern="linked-swiper">
              <template x-if="authed && sessionTab === 'repos'">
                <div x-data="sessionRepos(sessionReposCfg)" class="flex min-h-0 flex-1 flex-col"></div>
              </template>
            </div>

            ${partPane('gemini', "tab === 'sessions' && sessionTab === 'gemini' && authed")}

            ${partPane('counts', "tab === 'sessions' && sessionTab === 'counts' && authed")}

            <!-- ── Attention: the cross-session rollup ────────────────────────
                 Which files the estate is actually working, counted by DISTINCT
                 sessions rather than by accesses: one session editing a file
                 forty times says the session was busy, ten sessions opening it
                 says the file is load-bearing. Folded into the cache, so it
                 costs this pane nothing to show.

                 The honesty note is not decoration. The files field counts the four
                 file tools and nothing else, so a file read through a shell
                 command, or a doc injected at session start rather than opened,
                 reads as zero here. The numbers say what was OPENED BY A FILE
                 TOOL, and a reader who takes them for "what gets read" will
                 have them exactly backwards on the most-read docs. -->
            <div x-show="authed && sessionAttention.length && !sessionStrip && !['repos', 'gemini', 'compactions', 'local'].includes(sessionTab)" class="mt-6">
              <button @click="showAttention = !showAttention"
                      class="flex items-center gap-1.5 text-base text-base-content/60 hover:text-base-content mb-2">
                <i class="ph text-sm" :class="showAttention ? 'ph-caret-down' : 'ph-caret-right'"></i>
                <i class="ph ph-chart-bar text-lg opacity-60"></i>
                <span x-text="'File attention across ' + window.plural(allSessionRows.length, 'session')"></span>
              </button>
              <template x-if="showAttention">
                <div>
                  <p class="text-sm text-base-content/40 mb-2">
                    Distinct sessions that opened each file, busiest first, among the files each
                    session opened most<span x-show="sessionAttention.length > 40" x-text="': 40 of ' + sessionAttention.length"></span>. Counts Read, Edit,
                    Write and NotebookEdit only: a file opened through a shell command, or a doc
                    injected at session start, does not appear here at all.
                  </p>
                  <div class="flex flex-col gap-0.5">
                    <template x-for="a in sessionAttention.slice(0, 40)" :key="a.path">
                      <div class="flex items-center gap-2 text-base font-mono">
                        <span class="text-base-content/70 truncate flex-1" x-text="a.path"></span>
                        <span class="text-base-content/40 shrink-0 tabular-nums"
                              :data-title-tip="a.count + ' accesses, last ' + (a.last || '').slice(0, 10)"
                              x-text="a.sessions + ' × '"></span>
                      </div>
                    </template>
                  </div>
                </div>
              </template>
            </div>`,
    };
  },
};
