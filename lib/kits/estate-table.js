// kits/estate-table.js: the Table of Sessions and of Branches (window.EstateTable), one
// Tabulator over whichever is open: its rows by grain, its columns and their menu.
//
// A part of the estate (alpineComponents/estate.js, ESTATE_PARTS, which says when it
// opens): its members become the estate's own, so `this` is the estate.
window.EstateTable = {
  members() {
    return {
      // ── The Table tab: the same rows, queryable ──────────────────────────
      // The list answers "what happened" and reads top to bottom; Repos and
      // Counts answer "what shape is this". None of them answers "find me the
      // one where X", which on hundreds of rows is not a scrolling problem but
      // a query one: the pane's whole filter surface is three chip rows, and
      // nothing on it sorts.
      //
      // THE GRAIN IS THE CONTROL, and it is why this is one tab rather than a
      // table bolted onto each pane. Sessions and Branches are two grains over
      // one join sessionTree already builds, and the question that needs a
      // table most often crosses them ("which sessions on this repo left
      // branches that never landed"). The edge grain is that crossing made
      // addressable: one row per session-to-repo-branch pair, about two for
      // each session, which is also the trap it has to state, since a
      // row count under a filter counts EDGES and a reader will read sessions.
      // The header says which unit it is counting, on every grain.
      //
      // TABULATOR, not hand-rolled, for a filter PER COLUMN, which is the whole
      // ask on a table over rows this heterogeneous ("state is merged, repo is
      // web-tools, failures over ten"). It is this app's table elsewhere too:
      // the viewer, the stage's transform bench, the console and chat-render.

      // The mirror of the line above, and the fallback is reversed for the same
      // reason theirs is not: a record missing one end still has the other, and
      // showing that beats showing nothing. Defined here rather than in the
      // cache because nothing else asks for it yet; lastAt lives in the kit so
      // the view and the crawl cannot drift on what "newest" means, and there
      // is no second reader of "oldest" to drift with. Move it there when one
      // appears.
      sessionFirstAt(r){
        return String(r?.started || r?.ended || '');
      },
      // Empty for a row whose reply carried no marker, and empty is a claim
      // worth making carefully: it means the session did not close in the
      // convention's shape, which is true of every record before 2026-08 and
      // of a row an older summarizer built. So the note says WHY there is
      // nothing rather than leaving a blank slot to be read as a state.
      sessionStateNote(row){
        const s = this.SESSION_STATE[row?.state];
        if (s) return s[1] + '. The session’s own closing state, read from the last reply that carried one.';
        return this.sessionRowBehind(row)
          ? 'No closing state: this row was summarised before the field existed.'
          : 'No closing state: this session did not end a reply with one.';
      },
      tabulatorErr: '',
      // ── Loading ──────────────────────────────────────────────────────────
      // GUARDED ON THE GLOBAL, not on a per-component flag: five callers across
      // four components load this library, and the only question that survives
      // all five is whether the page already has it. ViewRegistry.loadAsset is
      // the app's shared asset cache and is preferred where the viewer has
      // booted; the injector below is the fallback for a gh.load page that has
      // not reached viewer.js yet, since this pane must not depend on which
      // OTHER pane a reader opened first.
      //
      // Pinned to the version vendored in node_modules, because the headless
      // shot resolves this CDN path to that copy (node/render/cdn.mjs): a
      // version here that npm does not have would render in production and draw
      // nothing in a screenshot, which is the review channel.
      TABULATOR_JS: 'https://cdn.jsdelivr.net/npm/tabulator-tables@6.5.2/dist/js/tabulator.min.js',
      TABULATOR_CSS: 'https://cdn.jsdelivr.net/npm/tabulator-tables@6.5.2/dist/css/tabulator_simple.min.css',
      async ensureTabulator(){
        if (window.Tabulator) return true;
        this.tabulatorErr = '';
        try {
          await Promise.all([this.TABULATOR_CSS, this.TABULATOR_JS].map(url => window.ViewRegistry.loadAsset(url)));
          return !!window.Tabulator;
        } catch (e) { this.tabulatorErr = e?.message || String(e); return false; }
      },
      setGrain(k){ this.sessionGrain = k; window.__app?.goSessionTab?.(undefined, k); },
      tableCols_: null,          // per-grain visible-column sets, lazily seeded
      // What a grain is called where the header counts it. Plural is the whole
      // job: "713 rows" is the word that stops 713 being read as sessions.
      GRAINS: [
        { key: 'session', label: 'Session', unit: 'session', units: 'sessions',
          note: 'One row per session record. The act: what was asked, how long it ran, what it cost.' },
        { key: 'branch',  label: 'Branches', unit: 'branch', units: 'branches',
          note: 'One row per repo-branch the crawl reached. The artifact: what the work left behind, and whether it landed.' },
        { key: 'edge',    label: 'Session and branch', unit: 'row', units: 'rows',
          note: 'One row per session and branch it worked on, so a session that touched three repos is three rows. Counts here count rows, never sessions.' },
      ],
      // The grains the Sessions Table offers. Branch stays in GRAINS for its
      // unit, which the Branches Table counts in.
      get SESSION_GRAINS(){ return this.GRAINS.filter(g => g.key !== 'branch'); },
      // ONE TABLE AT A TIME, WHICHEVER VIEW SHOWS IT. The Branches view's Table
      // is the branch grain, and the Sessions view's Table is the session or
      // pair grain; only one of the two views is ever on screen, so the two
      // share one Tabulator, its column store and its count, and the grain
      // names which one stands. Remounted when the view changes.
      get tableGrain(){ return this.tab === 'branches' ? 'branch' : this.sessionGrain === 'edge' ? 'edge' : 'session'; },
      tableHostEl(){ return this.tab === 'branches' ? this.$refs?.branchTableHost : this.$refs?.tableHost; },
      get grainMeta(){ return this.GRAINS.find(g => g.key === this.tableGrain) || this.GRAINS[0]; },
      // DURATION AT ONE UNIT, the way a file size is shown: minutes, then
      // hours, then days, with a decimal where the number is small enough for
      // one to mean anything. The unit IS the magnitude cue, which is why this
      // column carries no bar. `mins` runs 4 to 35,826 across the store, so a
      // bar had to be logarithmic to show anything at all, and a logarithmic
      // bar drew the median and the ninetieth percentile at nearly the same
      // length: it spent a column of ink to say less than the letter does.
      //
      // Not Traffic.fmtSpan. That one prints 2d 15h for a card that wants the
      // span; this one prints 2.6d for a column that wants the order of
      // magnitude, and a column of exact spans is what made the
      // reader parse four glyphs per row to compare two rows.
      durUnit(mins){
        const m = Math.max(0, Math.round(Number(mins) || 0));
        if (m < 60) return m + 'm';
        const h = m / 60;
        if (h < 24) return (h < 10 ? h.toFixed(1) : Math.round(h)) + 'h';
        const d = h / 24;
        return (d < 10 ? d.toFixed(1) : Math.round(d)) + 'd';
      },
      // Space-joined names as chips. The CELL is chips and the SORT AND FILTER
      // value is the plain string behind them, which is what lets "web-tools"
      // typed into the header filter match a row showing three repos.
      chipCell(text, cls){
        const parts = String(text || '').split(' ').filter(Boolean);
        if (!parts.length) return '<span class="text-base-content/30">–</span>';
        return '<span class="flex items-center gap-1 overflow-hidden">' + parts.map(p =>
          '<span class="badge badge-xs badge-info font-normal shrink-0 ' + (cls || '') + '">'
          + window.esc(p) + '</span>').join('') + '</span>';
      },
      // Month without a leading zero, day with: `9/08`, the shape the reader
      // asked for. Sliced rather than parsed, because the value is already an
      // ISO date string and `new Date('2026-09-08')` reads it as UTC midnight,
      // which renders as the 7th anywhere west of Greenwich.
      shortDate(iso){
        const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
        return m ? String(+m[2]) + '/' + m[3] : '';
      },
      // A LAST ACTIVITY INSIDE THE LAST DAY READS AS ITS AGE, as the cards print
      // it. The table sorts by Last, and under a one-day window every date was
      // the same one, so the order had nothing on screen to show it.
      lastText(iso){
        const t = Date.parse(iso || ''), age = Date.now() - t;
        return Number.isFinite(t) && age >= 0 && age < 864e5 ? window.GH.agoShort(iso) : this.shortDate(iso);
      },
      // ── Magnitude, quantized to five bands ───────────────────────────────
      //
      // A QUANTIZED BAR, and the quantizing is the whole point. Durations here
      // run 4 minutes to 25 days, four orders of magnitude, but 74% of 344
      // records fall in the single decade from one hour to one day. A linear
      // bar draws that 74% as a hairline; a logarithmic one drew the median
      // (527m) and the ninetieth percentile (2532m) at nearly the same length,
      // which is why the first bar was removed rather than rescaled.
      //
      // SIX BANDS, AND THE SIXTH EDGE IS WHY. Four schemes were measured
      // against the cache. The obvious set, durUnit's own boundaries of 1h, 6h,
      // 24h and 3d, puts 40% of records in one band and leaves the median and
      // the ninetieth percentile ADJACENT, which is the log bar's failure again
      // at coarser resolution. Adding 12h splits that band, moves those two
      // two steps apart, and caps the largest band at 34%. Data-derived
      // quintiles balance better still, at 20% each, and were rejected: their
      // edges move as the estate's rhythm moves, so the same duration would
      // draw a different bar next quarter and the column would stop being
      // comparable against its own past.
      //
      // Every edge is a human time boundary, and the four durUnit crosses are
      // among them, so the bar and the unit can never disagree about which end
      // of the column a row belongs at: nothing reading minutes outranks
      // anything reading days. Re-measure if a band empties out.
      DUR_BANDS: [60, 360, 720, 1440, 4320],
      durBand(mins){
        const m = Number(mins) || 0;
        let b = 1;
        for (const edge of this.DUR_BANDS) if (m >= edge) b++;
        return b;
      },
      // Neutral, not the accent: the accent means "this is a control" on every
      // other surface here, and a fill behind every row of a column would spend
      // it on decoration. The number stays exact and sits over the fill, so the
      // bar answers how this row compares down the column and the number
      // answers how long it ran.
      durCell(mins){
        return '<span class="relative block">'
          + '<span class="absolute inset-y-0 left-0 rounded-sm bg-base-content/20" style="width:'
          + Math.round(this.durBand(mins) * 100 / (this.DUR_BANDS.length + 1)) + '%"></span>'
          + '<span class="relative tabular-nums">' + this.durUnit(mins) + '</span></span>';
      },
      // ── What became of the work in that repo ─────────────────────────────
      //
      // DELEGATED, NOT REDERIVED. branchState already answers this for the
      // Branches pane, including the part that is easy to get wrong:
      // prIndexCovers decides whether the PR index can speak for a row at all,
      // so an unmatched head reads `nopr` only when the index actually looked,
      // and `unknown` when the branch is older than prReach. Writing a second
      // classifier here would have meant a second chance to conflate those two.
      // The adapter's whole job is to build the row shape branchState expects
      // from what a session record holds, which is a SHORT repo name and a
      // branch, where the branch pane holds a full name and a scan row.
      //
      // `onmain` is the one state this adds. A session that committed to the
      // default branch has no PR and never will, which branchState would read
      // as `nopr`: true about pull requests and wrong about the work, since
      // work on main has landed by definition. 9% of repo entries are this.
      //
      // Measured across 344 records and 713 repo entries: Day 98% of entries
      // get a determined state, Week 99%, Month 67%, All 62%. The cliff is at
      // each repo's prReach, and only web-tools and home are capped at all.
      repoEntryState(short, branch, at){
        // A record captured on the Lenovo names no branch, which is not the
        // same as a branch the PR index cannot reach.
        // Nor does a detached checkout, whose branch git reports as HEAD.
        if (!branch || branch === 'HEAD') return 'nobranch';
        const full = Object.keys(this.activity || {}).find(k => this.repoShort(k) === short);
        const e = full && this.activity[full];
        if (!e) return 'unknown';
        if (branch === (e.defaultBranch || 'main')) return 'onmain';
        return this.branchState({
          repo: full, date: at, prReach: e.prReach || '',
          pr: (e.openPRs || []).find(p => p.head === branch) || null,
          prLast: (e.branchPRs || []).find(p => p.head === branch) || null,
        });
      },
      // The estate's own vocabulary, borrowed rather than restated: violet for
      // merged because three vocabularies already agree on it (Claude Code's
      // session list, GitHub, and the conventions' 🟣), green for a PR ready,
      // amber for a draft, red for closed unmerged. branchAccent carries the
      // full argument beside the pill version.
      //
      // The last two are where a glyph cannot copy the pill. There a DASHED
      // rail separates `nopr` from `unknown`, and an icon has no rail, so the
      // channel here is weight: both are plain, and unknown is fainter. Keeping
      // them apart matters more than which channel does it, since one says the
      // index looked and found nothing and the other says the index cannot see
      // that far back.
      REPO_STATE_CLASS: {
        merged: 'text-secondary', onmain: 'text-secondary',
        ready: 'text-success', draft: 'text-warning', closed: 'text-error',
        // ON THE RAMP, and it is not a taste call. daisyUI ships theme-colour
        // opacities at 10..90 by tens; /45 and /25 compiled to nothing, so both
        // of these painted at full strength and the two states meant to recede
        // came out the darkest glyphs in the column, indistinguishable from
        // each other. Caught by reading the computed colour rather than the
        // class list. python/dead-opacity.py is the standing check.
        nopr: 'text-base-content/40', unknown: 'text-base-content/20', nobranch: 'text-base-content/20',
      },
      REPO_STATE_NOTE: {
        merged: 'its pull request merged', onmain: 'committed straight to the default branch',
        ready: 'open pull request, ready for review', draft: 'open pull request, still a draft',
        closed: 'its pull request closed without merging', nopr: 'no pull request was ever opened',
        unknown: 'older than the PR index reaches, so this is not known', nobranch: 'no branch recorded',
      },
      // One glyph per repo in place of its name, the mark the repo declares for
      // itself. The name is a tap away: the glyph carries a title-tip, which
      // opens on pointerdown, and the table's rowClick skips a tap that lands
      // on one. Six, then a counter, and two on a phone (reposShown).
      get reposShown(){ return (window.innerWidth || 1280) < 640 ? 2 : 6; },
      repoIconCell(text, row){
        const parts = String(text || '').split(' ').filter(Boolean);
        if (!parts.length) return '<span class="text-base-content/30">–</span>';
        const cap = this.reposShown, shown = parts.slice(0, cap), rest = parts.length - shown.length;
        // Where the state comes from differs by grain. The pair grain carries
        // `branch` outright. The session grain reads every branch the session
        // left in that repo, by the precedence its card's rail uses
        // (sessionOutcome), and counts them in the tip. With none joined it falls
        // back to the branch the record's checkout stood on.
        const stateOf = (r) => {
          const kids = (row?._node?.children || []).filter(b => this.repoShort(b.repo) === r);
          if (!kids.length) {
            const st = this.repoEntryState(r, row?.branch
              || ((row?._row?.repos || []).find(x => this.sessionRepoName(x) === r && x.branch) || {}).branch
              || '', row?.at || '');
            return [st, this.REPO_STATE_NOTE[st] || st];
          }
          const by = new Map();
          for (const b of kids) { const k = this.branchState(b); by.set(k, (by.get(k) || 0) + 1); }
          const order = ['ready', 'draft', 'merged', 'closed', 'nopr', 'unknown'].filter(k => by.has(k));
          return [order[0], window.plural(kids.length, 'branch', 'branches') + ': '
            + order.map(k => by.get(k) + ' ' + (k === 'unknown' ? 'not known' : this.PR_WORD[k])).join(', ')];
        };
        return '<span class="flex items-center gap-1 overflow-hidden">'
          + shown.map(r => {
              const [st, note] = stateOf(r);
              // The state is the colour here, so it replaces the repo's tone.
              return '<span class="inline-flex shrink-0" data-title-tip="' + window.esc(r) + ': '
                + window.esc(note) + '">'
                + this.repoMarkHtml(r, { tint: this.REPO_STATE_CLASS[st] || 'text-base-content/20', pending: 'glyph' }) + '</span>';
            }).join('')
          + (rest ? '<span class="shrink-0 font-mono text-xs text-base-content/40" data-title-tip="'
                  + window.esc(parts.slice(cap).join(', ')) + '">+' + rest + '</span>' : '')
          + '</span>';
      },
      // ── The rows, flattened per grain ────────────────────────────────────
      // Tabulator sorts, filters and formats one flat object per row, so the
      // fold happens once here rather than in every column definition. `_row`
      // carries the original through for the deck the row opens; every other
      // field is a scalar or a space-joined string, which is what makes a
      // header filter typed as "web-tools" match a row showing three repos.
      get grainRows(){
        const G = this.tableGrain;
        // THE CARDS' OWN NODES, SO THE TWO LAYOUTS SHOW ONE FILTERED SET.
        // sessionNodes carries the repo and state chips, the topic, launched and
        // standing rules and the query, so none is restated here. A session
        // known only from a branch's Claude-Session trailer (a stub) is a
        // marked row at the session grain, and a record's Branches count is
        // the node's joined children rather than the record's own list. The
        // pair grain stays one row per repo the RECORD names.
        const nodes = this.sessionNodes;
        const rows = nodes.filter(n => n.kind === 'record' && n.row).map(n => n.row);
        if (G === 'session') return nodes.map(n => n.kind === 'record' && n.row
          ? this.recordGrainRow(n) : this.stubGrainRow(n));

        // The branch grain is the Branches view's Table, so its rows are that
        // view's own: its scope, window, assistant and repo chips and the
        // query, the same set its cards draw.
        if (G === 'branch') {
          return this.openRows.map(b => {
            const pr = b.pr || b.prLast || null;
            const st2 = b.stats || {};
            return {
              _row: b,
              repo: this.repoShort(b.repo),
              name: b.name,
              group: b.group || '',
              at: b.date || '',
              first: b.first || '',
              // The branch's own lifespan, which is the branch-side answer to
              // the session grain's Ran and shares its bar.
              days: b.first && b.date
                ? Math.max(0, Math.round((Date.parse(b.date) - Date.parse(b.first)) / 864e5)) : null,
              pr: pr?.number || 0,
              prState: this.PR_WORD[this.branchState(b)] || '',
              // Null where the crawl has not compared the branch, which the
              // cell prints as "?" and a 0 would state as a measurement.
              ahead: b.ahead ?? null,
              behind: b.behind ?? null,
              adds: st2.additions ?? null,
              dels: st2.deletions ?? null,
              files: st2.n ?? b.nFiles ?? null,
              sessions: (b.sessions || []).length,
              subject: this.branchLine(b)?.text || '',
            };
          });
        }

        // The pair grain: the session's own account of what it committed where,
        // joined to the branch row for the classification the record cannot
        // know (whether the branch landed). A pair with no branch row is kept
        // and says so, because the record is evidence the work happened and a
        // crawl that has not reached the branch is not evidence it did not.
        const branchAt = new Map();
        for (const b of this.allBranchRows)
          branchAt.set(this.repoShort(b.repo) + ' ' + b.name, b);
        const out = [];
        for (const r of rows) {
          // One row per repo and branch: a Lenovo record lists a repo once per
          // working copy.
          const seen = new Set();
          for (const y of r.repos || []) {
            const x = { ...y, name: this.sessionRepoName(y) }, k = x.name + ' ' + (x.branch || '');
            if (seen.has(k)) continue;
            seen.add(k);
            const b = branchAt.get(k);
            out.push({
              _row: r, _branch: b || null,
              state: r.state || '',
              id: r.id || '',
              title: this.sessionLabel(r) || '',
              repo: x.name,
              branch: x.branch || '',
              group: b?.group || '',
              lines: x.lines || 0,
              at: this.sessionLastAt(r) || '',
              first: this.sessionFirstAt(r) || '',
              mins: r.mins || 0,
              ask: r.ask || '',
            });
          }
        }
        return out;
      },
      // One session node as a flat Table row. A record carries its own
      // fields; see grainRows.
      recordGrainRow(n){
        const r = n.row;
        return {
          _row: r, _node: n, stub: false,
          state: r.state || '',
          id: r.id || '',
          title: this.sessionLabel(r) || '',
          ask: r.ask || '',
          at: this.sessionLastAt(r) || '',
          first: this.sessionFirstAt(r) || '',
          mins: r.mins || 0,
          // The repos the chips above count it under (sessionRepos): the ones the
          // record names, and the ones its joined branches live in.
          repos: [...new Set([...(r.repos || []).map(x => this.sessionRepoName(x)),
            ...n.children.map(b => this.repoShort(b.repo))])].join(' '),
          // The node's joined branches: the ones the trailer and name keys
          // place under this session, which is what its card nests.
          // A Lenovo record names no branch, so none joined is unknown there.
          branches: n.children.length || (r.assistant ? null : 0),
          lines: (r.repos || []).reduce((n, x) => n + (x.lines || 0), 0),
          exchanges: r.exchanges || 0,
          calls: r.calls || 0,
          failures: r.failures || 0,
          files: r.filesTotal || 0,
          // OUTPUT tokens, not the total. cache_read dominates every session
          // here by two orders of magnitude (44M against 171k on a typical
          // row) and measures how much context was re-read, so a total sorts
          // the table by conversation length and calls it cost.
          out: (r.tokens || {}).output || 0,
          tools: (r.tools || []).map(t => t[0]).join(' '),
          skills: (r.skillCalls || []).map(t => t[0]).join(' '),
          agents: r.agents || 0,
          ...(r.light ? { ...Object.fromEntries(['mins', 'lines', 'exchanges', 'calls', 'failures', 'files', 'out', 'agents']
            .map(key => [key, null])), first: '', at: '' } : {}),
        };
      },
      // A stub: a session named by a branch's Claude-Session commit trailer,
      // with no record in the store. Its branches are all it has, so they give
      // its repos, its dates and its count; every other figure is null, which
      // reads as unknown rather than zero (see NUM_FILTER).
      stubGrainRow(n){
        const kids = n.children || [];
        const firsts = kids.map(b => b.first || b.date || '').filter(Boolean).sort();
        return {
          _row: null, _node: n, stub: true,
          state: 'stub', id: n.id || '', title: '', ask: '',
          at: n.at || '', first: firsts[0] || n.at || '',
          repos: [...new Set(kids.map(b => this.repoShort(b.repo)))].join(' '),
          branches: kids.length,
          ...Object.fromEntries(['mins', 'lines', 'exchanges', 'calls', 'failures', 'files', 'out', 'agents']
            .map(key => [key, null])),
          tools: '', skills: '',
        };
      },
      // The node's branches as a deck, from its Branches cell or a stub's row.
      openNodeBranches(d){
        const kids = d?._node?.children || [];
        if (kids.length) this.openBranchDetail(kids[0], kids);
      },
      // ── Columns ──────────────────────────────────────────────────────────
      // EVERY COLUMN CARRIES ITS OWN FILTER, which is the reason this tab is
      // Tabulator rather than a sortable table. A global search box answers
      // "where does this word appear"; a filter row answers "state is merged
      // AND repo is web-tools AND failures over ten".
      // The filter TYPE is chosen per column: a closed domain gets a select, a
      // count gets a >= so a threshold reads as one, and free text gets a
      // substring match.
      //
      // `dflt` is the opening set. Everything else is one tap away in the
      // column menu rather than off the right edge, which is the difference
      // between a column a reader can reach and one they have to know about.
      // 76, AND THE FILTER INPUT IS THE FLOOR, not the number.
      // Every value here is short (shortNum caps at four characters, `44M`,
      // `2.0k`), so what the column has to hold is the ≥ box wide enough to
      // tap and type a threshold into. Below about 70 that box stops being
      // usable before the numbers stop fitting.
      // A THRESHOLD HIDES A STUB, by choice. A stub has no record, so its
      // counts are null, and null passes no "≥": a filter is a claim about
      // what the rows are, and a row that cannot answer it does not belong in
      // the answer, the rule the cards' state chip applies to stubs. The count
      // beside the table says how many rows a filter hides. Branches is the
      // exception, being a count a stub does have.
      // The pull request's state in the words the cards use.
      PR_WORD: { ready: 'open', draft: 'draft', merged: 'merged', closed: 'closed', nopr: 'no PR', unknown: 'PR ?' },
      // What the crawl has not read. No title-tip: the row's tap skips a cell
      // that has one, and these fill most of a merged row.
      UNREAD_CELL: '<span class="text-base-content/40" role="img" aria-label="Not read yet">?</span>',
      STUB_CELL: '<span class="text-base-content/30" data-title-tip="No record: nothing to count">–</span>',
      NUM_FILTER: { headerFilter: 'number', headerFilterPlaceholder: '≥',
                    headerFilterFunc: (term, value) => !String(term ?? '').trim()
                      || value != null && value >= Number(term), hozAlign: 'right', width: 76 },
      get tableColumns(){
        const G = this.tableGrain;
        const num = (title, field, extra) => ({
          ...this.NUM_FILTER, title, field, sorter: 'number',
          ...(extra || {}),
          formatter: (c) => c.getRow().getData()._row?.light
            ? '<span class="text-base-content/40" data-title-tip="Session details unavailable">?</span>'
            : c.getRow().getData().stub && c.getValue() == null ? this.STUB_CELL
            : G === 'branch' && c.getValue() == null ? this.UNREAD_CELL
            : extra?.formatter ? extra.formatter(c)
              : '<span class="tabular-nums">' + this.shortNum(c.getValue()) + '</span>',
        });
        // The minWidths below all came down with the fixed widths: they are
        // floors on a phone, not preferred sizes, and fitDataFill still hands
        // a wide screen's slack to whichever text column can take it.
        const text = (title, field, minWidth) => ({
          title, field, minWidth, headerFilter: 'input', ...this.narrowCap(),
          formatter: (c) => '<span class="block truncate">' + window.esc(c.getValue() || '') + '</span>',
        });
        // m/dd, and the filter still reads the ISO underneath. Without the year
        // the column is 64px rather than 100, which is 36px of a 358px phone.
        // The cost is that two years look alike, and the cache does not span
        // one. Put the year back here, not in a formatter branch, if it ever does.
        //
        // TYPING WHAT YOU SEE HAS TO WORK. The field holds the full ISO string,
        // so a plain substring filter matches `2026-09` and silently fails on
        // `9/08` or `41m`, the forms on screen. The filter takes any of them.
        // TWO DATES, NOT A DURATION. A span stated as its endpoints says
        // everything an elapsed figure does and one thing it cannot: WHEN.
        // `Ran 2.6d` on a row dated the 8th leaves the reader subtracting to
        // learn the work began on the 5th.
        const dateCol = (title, field, shown = this.shortDate) => ({
          title, field, width: 80, headerFilter: 'input',
          headerFilterFunc: (term, value) => {
            const t = String(term || '').trim();
            if (!t) return true;
            const iso = String(value || '');
            return iso.includes(t) || this.shortDate(iso).includes(t) || shown.call(this, iso).includes(t);
          },
          formatter: (c) => '<span class="tabular-nums text-base-content/60">'
                          + window.esc(shown.call(this, c.getValue())) + '</span>',
        });

        if (G === 'branch') {
          const narrow = (window.innerWidth || 1280) < 640;
          // Recent's rows have figures only where a pull request is open, so
          // there First, + and − open shut and the PR cell carries the size
          // (prCellSize); the column menu still has all three.
          const recent = this.branchScope === 'active';
          // On a phone the branch stands first and stays while the figures slide,
          // and its subject is a line of its own under each row (subjectLine).
          const cols = [
            // The repository's own mark in its own colour. The pull request's
            // state has the PR column, and tinting this one made one
            // repository read as three.
            { title: 'Repo', field: 'repo', width: 72, headerFilter: 'list',
              headerFilterParams: { valuesLookup: true, clearable: true },
              formatter: (c) => '<span class="inline-flex" role="img" aria-label="' + window.esc(c.getValue()) + '" data-title-tip="' + window.esc(c.getValue()) + '">'
                + this.repoMarkHtml(c.getValue(), { pending: 'glyph' }) + '</span>', dflt: true },
            { ...text('Branch', 'name', narrow ? 130 : 180), ...(narrow ? { maxWidth: 140, frozen: true } : {}),
              formatter: (c) => '<span class="block truncate font-mono">' + window.esc(narrow ? this.branchShort(c.getValue()) : c.getValue() || '') + '</span>',
              dflt: true },
            // Number, mark and word, as the card prints them, and its filter
            // takes any part the cell prints, the size included.
            { title: 'PR', field: 'pr', width: this.prCellWidth, sorter: 'number', headerFilter: 'input',
              headerFilterFunc: (term, value, d) => ('#' + value + ' ' + d.prState
                + (value && this.prCellSize && d.adds != null ? ' +' + this.shortNum(d.adds) + ' -' + this.shortNum(d.dels) : '')).toLowerCase()
                .includes(String(term || '').trim().toLowerCase().replace(/−/g, '-')),
              formatter: (c) => {
                const v = c.getValue(), d = c.getRow().getData(), m = d._row && this.branchLineMark(d._row);
                if (!v) return '<span class="text-base-content/40">' + window.esc(d.prState) + '</span>';
                return '<span class="flex items-center gap-1.5"><span class="tabular-nums">#' + v + '</span>'
                  + (m ? '<i class="ph ' + m.icon + ' ' + m.cls + '" role="img" aria-label="' + window.esc(d.prState) + '"></i>' : '')
                  + (narrow ? '' : '<span>' + window.esc(d.prState) + '</span>')
                  + (this.prCellSize && d.adds != null
                    ? '<span class="tabular-nums text-success">+' + this.shortNum(d.adds) + '</span><span class="tabular-nums text-error/70">−' + this.shortNum(d.dels) + '</span>' : '')
                  + '</span>';
              }, dflt: true },
            { title: 'PR state', field: 'prState', width: 96, headerFilter: 'list',
              headerFilterParams: { valuesLookup: true, clearable: true },
              formatter: (c) => '<span>' + window.esc(c.getValue() || '') + '</span>', dflt: false },
            // The scan's verdict, which is `active` on every row of Recent.
            { title: 'State', field: 'group', width: 96, headerFilter: 'list',
              headerFilterParams: { valuesLookup: true, clearable: true },
              formatter: (c) => this.chipCell(c.getValue()), dflt: false },
            // The branch side of the same pair: its first commit and its last.
            // A phone keeps the last, which is the sort, in sight.
            { ...dateCol('First', 'first'),
              formatter: (c) => c.getValue() ? '<span class="tabular-nums text-base-content/60">'
                + window.esc(this.shortDate(c.getValue())) + '</span>' : this.UNREAD_CELL, dflt: !narrow && !recent },
            { ...dateCol('Last', 'at', this.lastText), dflt: true },
            { ...this.NUM_FILTER, title: 'Span', field: 'days', sorter: 'number',
              formatter: (c) => c.getValue() == null ? this.UNREAD_CELL
                : c.getValue() ? '<span class="tabular-nums">' + c.getValue() + 'd</span>'
                : '<span class="tabular-nums text-base-content/40">same day</span>', dflt: false },
            num('Ahead', 'ahead', { dflt: false }),
            num('Behind', 'behind', { dflt: false }),
            // Two columns, not one signed number: a branch that adds 400 lines
            // and one that removes 400 are opposite events, and a net of zero
            // is the shape a refactor and an empty branch share.
            num('+', 'adds', { dflt: !recent, width: 72,
              formatter: (c) => '<span class="tabular-nums text-success">+' + this.shortNum(c.getValue()) + '</span>' }),
            num('−', 'dels', { dflt: !recent, width: 72,
              formatter: (c) => '<span class="tabular-nums text-error/70">−' + this.shortNum(c.getValue()) + '</span>' }),
            num('Files', 'files', { dflt: false }),
            num('Sessions', 'sessions', { dflt: false }),
            // The cards' second line: the pull request's title, or the newest
            // commit's subject, set as a commit line, where there is none.
            { ...text('Subject', 'subject', 200),
              formatter: (c) => '<span class="block truncate' + (this.branchLine(c.getRow().getData()._row || {})?.pr ? '' : ' font-mono text-sm text-base-content/60')
                + '">' + window.esc(c.getValue() || '') + '</span>', dflt: !narrow },
          ];
          return narrow ? [cols[1], cols[0], ...cols.slice(2)] : cols;
        }

        // A phone puts the name first, held in place (nameColumn): a frozen
        // column has to open the order.
        const phone = (window.innerWidth || 1280) < 640;

        if (G === 'edge') {
          return [
            ...(phone ? [this.nameColumn()] : []),
            this.stateColumn(),
            { title: 'Repo', field: 'repo', width: 72, headerFilter: 'list',
              headerFilterParams: { valuesLookup: true, clearable: true },
              formatter: (c) => this.repoIconCell(c.getValue(), c.getRow().getData()), dflt: true },
            this.idColumn(),
            ...(phone ? [] : [this.nameColumn()]),
            { ...text('Branch', 'branch', 180),
              formatter: (c) => '<span class="block truncate font-mono">' + window.esc(c.getValue() || '') + '</span>',
              dflt: true },
            { title: 'Branch state', field: 'group', width: 104, headerFilter: 'list',
              headerFilterParams: { valuesLookup: true, clearable: true },
              formatter: (c) => this.chipCell(c.getValue()), dflt: false },
            num('Lines', 'lines', { dflt: true }),
            { ...dateCol('First', 'first'), dflt: true },
            { ...dateCol('Last', 'at', this.lastText), dflt: true },
            { ...text('Ask', 'ask', 220), dflt: false },
          ];
        }

        return [
          ...(phone ? [this.nameColumn()] : []),
          this.stateColumn(),
          // SECOND, ahead of the name, because which repos a session touched
          // narrows a row faster than its title does: four glyphs against a
          // sentence. The id sits behind them both in the column menu.
          this.reposColumn(),
          this.idColumn(),
          ...(phone ? [] : [this.nameColumn()]),
          // The span, read left to right. First then Last, so the pair runs the
          // way time does and the eye gets the order without a label saying so.
          // A phone keeps Last, which is the sort, and comes to Calls sooner.
          { ...dateCol('First', 'first'), dflt: !phone },
          { ...dateCol('Last', 'at', this.lastText), dflt: true },
          // OFF BY DEFAULT, and the bar goes with it rather than being deleted:
          // the six bands and their measurement still hold, and a reader who
          // wants the span as one figure gets it in one tap from the column
          // menu. Elapsed time is also the weakest of the three counts here,
          // since it counts the night a session was left open; Calls counts
          // what it did.
          { ...this.NUM_FILTER, title: 'Ran', field: 'mins', sorter: 'number', width: 80,
            formatter: (c) => c.getRow().getData()._row?.light
              ? '<span class="text-base-content/40" data-title-tip="Session details unavailable">?</span>'
              : c.getRow().getData().stub ? this.STUB_CELL
              : this.durCell(c.getValue()), dflt: false },
          // ON BY DEFAULT: the one count a stub has, and the node's joined
          // branches rather than the record's list. The cell opens those
          // branches as a deck (openNodeBranches); a row tap elsewhere opens
          // the session.
          num('Branches', 'branches', { dflt: true, width: 104,
            formatter: (c) => c.getValue()
              ? '<button type="button" data-branch-count class="tabular-nums hover:text-primary hover:underline"'
                + ' data-title-tip="Open these branches">' + c.getValue() + '</button>'
              : c.getValue() == null ? '<span class="text-base-content/30" data-title-tip="No branch recorded">–</span>'
              : '<span class="tabular-nums text-base-content/30">0</span>',
            cellClick: (e, cell) => {
              if (e.target?.closest?.('[data-branch-count]')) this.openNodeBranches(cell.getRow().getData());
            } }),
          num('Lines', 'lines', { dflt: false }),
          num('Turns', 'exchanges', { dflt: false }),
          // The session's own calls; the calls its agents made are in neither
          // figure, so the agents stand beside them.
          num('Calls', 'calls', { dflt: true }),
          // 78 for the same reason State is 72: "Failed" needed 65px against 63.
          num('Failed', 'failures', { dflt: true, width: 78,
            formatter: (c) => c.getValue()
              ? '<span class="tabular-nums text-warning">' + c.getValue() + '</span>'
              : '<span class="text-base-content/20 tabular-nums">0</span>' }),
          num('Agents', 'agents', { dflt: true, width: 92 }),
          num('Files', 'files', { dflt: false }),
          num('Out', 'out', { dflt: false }),
          { title: 'Tools', field: 'tools', minWidth: 200, headerFilter: 'input',
            formatter: (c) => this.chipCell(c.getValue()), dflt: false },
          { title: 'Skills', field: 'skills', minWidth: 150, headerFilter: 'input',
            formatter: (c) => this.chipCell(c.getValue()), dflt: false },
          { ...text('Ask', 'ask', 220), dflt: false },
        ];
      },
      // ── Session and Name, a pair ─────────────────────────────────────────
      //
      // THE ID IS NOT IN THE OPENING SET, which is what makes the Name column
      // carry it. `Session` costs 118px to show a value a reader almost never
      // reads: it identifies a row for a deep link, and the row itself is the
      // link. It is one tap away in the column menu, which is also where a
      // reader who wants to FILTER by id turns it on, since the header filters
      // and the global box both read visible columns only.
      //
      // Some records have neither a title nor a branch to derive one from
      // (9 of 344), so labelOf returns empty for them, and Name draws the id in
      // the muted mono the id column uses, so it reads as an identifier rather
      // than as a name.
      // A WIDTH, not a minWidth, and the difference is the whole layout.
      // fitDataFill pours the container's slack into whichever column can grow,
      // and the one flexible column here would push Failed off the right edge.
      //
      // A glyph boxes at 16px and the gap is 4, so six glyphs and the overflow
      // counter need 134px of content against 8px of Tabulator's own cell
      // padding, and a phone's two need 72 with the header's word. Anything
      // under that clips the counter, which is the one element that must not
      // go: it is what keeps the cell from silently under-reporting what a
      // session touched.
      reposColumn(){
        return { title: 'Repos', field: 'repos', width: this.reposShown > 2 ? 144 : 88, headerFilter: 'input',
          formatter: (c) => this.repoIconCell(c.getValue(), c.getRow().getData()), dflt: true };
      },
      idColumn(){
        return { title: 'Session', field: 'id', width: 104, headerFilter: 'input',
          formatter: (c) => '<span class="font-mono">' + window.esc(c.getValue() || '') + '</span>',
          dflt: false };
      },
      // ── A CEILING ON A PHONE, and the one measurement that reads the window ─
      //
      // fitDataFill sizes a text column to its CONTENT before it fills, and
      // content does not know how wide the screen is. Uncapped at 390px, where
      // the table body is 358, State and Name alone fill the screen and every
      // number is a horizontal scroll away.
      //
      // NARROW ONLY, so a desktop is untouched: capping there would truncate a
      // subject that has room to be read. Read at mount rather than watched,
      // since a phone does not rotate mid-read often and a grain change
      // re-reads this anyway; a rotation that outgrows the cap costs one
      // truncated column until the next switch, which is why the floor stays a
      // minWidth rather than becoming a second fixed width.
      narrowCap(){
        return (window.innerWidth || 1280) < 640 ? { maxWidth: 190 } : {};
      },
      // A launched session (one another Claude session started) carries the
      // robot after its name, the mark the List tab gives it, so the two tabs
      // label the same sessions the same way.
      //
      // Held at the left on a phone, at a width that leaves the figures two or
      // three columns: slid away, it left counts with nothing to say whose.
      nameColumn(){
        const phone = (window.innerWidth || 1280) < 640;
        return { title: 'Name', field: 'title', headerFilter: 'input',
          ...(phone ? { width: 136, frozen: true } : { minWidth: 260 }),
          formatter: (c) => {
            const v = c.getValue(), d = c.getRow().getData();
            const name = v ? '<span class="block truncate">' + window.esc(v) + '</span>'
              : '<span class="block truncate font-mono text-base-content/40">' + window.esc(d.id || '') + '</span>';
            if (d._row?.light) return '<span data-title-tip="Session details unavailable until opened">' + name + '</span>';
            // Whose session it is, drawn as the Branches view draws it. A
            // record names its assistant when it is not Claude Code.
            const who = d._row?.assistant || 'claude';
            const lead = '<span class="inline-flex shrink-0" role="img" aria-label="' + window.esc(window.assistantMark?.label?.(who) || who) + '">'
              + (window.assistantMark?.svg?.(who, { cls: 'w-4 h-4 shrink-0' }) || '') + '</span>';
            // A phone's name column has no room for the words, so there the
            // mark before the name has them as its tip. A tap
            // on the name still opens the row.
            const none = ' data-title-tip="Named by a branch\'s Claude-Session commit trailer; no record in the sessions store"';
            if (d.stub) return phone ? '<span class="flex min-w-0 items-center gap-1.5"><span class="inline-flex shrink-0"' + none + '>' + lead + '</span>' + name + '</span>'
              : '<span class="flex min-w-0 items-center gap-1.5">' + lead + name + '<span class="shrink-0 font-mono text-xs text-base-content/30"' + none + '>no record</span></span>';
            const reviews = d._node?.reviews?.length || 0;
            const tail = reviews ? '<button type="button" data-reviews class="inline-flex shrink-0 items-center gap-0.5 text-sm tabular-nums text-base-content/60 hover:text-primary"'
              + ' data-title-tip="' + this.reviewsTip(reviews) + '"><i class="ph ph-shield-check text-base" aria-hidden="true"></i>' + reviews + '</button>' : '';
            if (!d._row?.launched) return '<span class="flex min-w-0 items-center gap-1.5">' + lead + name + tail + '</span>';
            return '<span class="flex min-w-0 items-center gap-1.5">' + lead + name + tail
                 + '<span class="inline-flex shrink-0 text-base leading-none text-base-content/60" role="img"'
                 + ' aria-label="Launched by another session" data-session-launched-mark'
                 + ' data-title-tip="Started by another session"><i class="ph ph-robot" aria-hidden="true"></i></span></span>';
          },
          cellClick: (e, cell) => {
            const node = cell.getRow().getData()._node;
            if (e.target?.closest?.('[data-reviews]')) this.openReviews(node);
          }, dflt: true };
      },
      // The closing state, drawn as the glyph the reply itself ended with
      // rather than the key behind it, and filtered as a select because the
      // vocabulary is closed. Shared by two grains.
      stateColumn(){
        // 72, and the figure is measured rather than chosen: at 64 the header
        // read "St…" in every screenshot, its title needing 59px against the
        // 55 the cell left it. A truncated header on a one-glyph column is
        // pure loss, since the column has no other label.
        return { title: 'State', field: 'state', width: 72, headerFilter: 'list',
          // The list names each state in the chips' order, glyph and words,
          // and opens wider than its column.
          headerFilterParams: { clearable: true,
            valuesLookup: () => {
              const on = new Set(this.grainRows.map(r => r.state));
              return [...this.SESSION_STATE_ORDER.filter(k => on.has(k))
                .map(k => ({ value: k, label: (this.SESSION_STATE[k] || [''])[0] + ' ' + this.stateWords(k) })),
                ...(on.has('stub') ? [{ value: 'stub', label: 'No record' }] : [])];
            } },
          hozAlign: 'center',
          formatter: (c) => {
            const d = c.getRow().getData(), row = d._row;
            if (d.stub) return '<span class="inline-flex text-base leading-none text-base-content/40" role="img" aria-label="No record"'
              + ' data-title-tip="Named by a branch\'s Claude-Session commit trailer; no record in the sessions store">'
              + '<i class="ph ph-file-dashed" aria-hidden="true"></i></span>';
            if (row?.light) return '<span class="text-base-content/40" data-title-tip="Session details unavailable">?</span>';
            return '<span class="text-base leading-none" data-title-tip="' + window.esc(this.sessionStateNote(row)) + '">' + window.esc(this.sessionStateMark(row)) + '</span>';
          }, dflt: true };
      },
      // A phone's branch row says what the branch did in full width under its
      // cells, where a Subject column was a swipe away from the branch and cut
      // there. Sticky, so it stands still while the cells slide.
      subjectLine(row){
        const el = row.getElement(), d = row.getData();
        el.querySelector('[data-branch-subject]')?.remove();
        if (!d.subject || this.tableGrain !== 'branch' || (window.innerWidth || 1280) >= 640) return;
        const p = document.createElement('div');
        p.dataset.branchSubject = '';
        p.className = 'sticky left-0 w-[calc(100vw-2.5rem)] px-1 pb-1.5 -mt-0.5 line-clamp-2 whitespace-normal text-sm text-base-content/70';
        p.textContent = d.subject;
        el.append(p);
      },
      // The `dflt` set until the reader edits one, then theirs, remembered per
      // grain so switching away and back does not throw away a column set they
      // just built.
      //
      // PURE, and it has to be: this getter is read during render, and seeding
      // the store from inside it would be a write on a reactive field in the
      // middle of the effect that reads it.
      get tableCols(){
        const held = this.tableCols_ && this.tableCols_[this.tableGrain];
        return held || this.tableColumns.filter(c => c.dflt).map(c => c.field);
      },
      toggleCol(field){
        const on = this.tableCols;
        const i = on.indexOf(field);
        // Never down to nothing: a table with no columns is a row count with
        // chrome around it, and the reader has no way back except a reload.
        const next = i < 0 ? [...on, field] : on.length > 1 ? on.filter(k => k !== field) : on;
        this.tableCols_ = { ...(this.tableCols_ || {}), [this.tableGrain]: next };
        const t = this.tabulator;
        if (t) { try { i < 0 ? t.showColumn(field) : on.length > 1 && t.hideColumn(field); } catch {} }
      },
      // The PR cell carries the branch's size while the + column is shut, on a
      // screen with the room, and is as wide as what it carries.
      get prCellSize(){
        const held = this.tableCols_?.branch;
        return (window.innerWidth || 1280) >= 640 && !(held ? held.includes('adds') : this.branchScope !== 'active');
      },
      get prCellWidth(){ return (window.innerWidth || 1280) < 640 ? 84 : this.prCellSize ? 236 : 144; },
      // The opening columns follow the scope, so a scope chip shows and hides them
      // on the standing table. A set the reader chose stays as they left it.
      syncTableCols(){
        const grain = this.tableGrain, on = this.tableCols, width = this.prCellWidth, t = this.tabulator;
        if (grain !== 'branch' || !t || this._tableGrain !== grain) return;
        try {
          for (const c of t.getColumns()) {
            const f = c.getField();
            if (c.isVisible() !== on.includes(f)) on.includes(f) ? c.show() : c.hide();
            // A redraw sizes a column by its definition.
            if (f === 'pr') c.getDefinition().width = width;
          }
          t.redraw(true);
        } catch (e) { window.__note?.(e, { where: 'estate-table', why: 'The columns did not follow the scope' }); }
      },
      // ── Height ───────────────────────────────────────────────────────────
      // MEASURED, because the chrome above the table is not a constant: the
      // grain pills, the filter box and the scope chips wrap differently at
      // every width, and the backfill line appears only sometimes. A class
      // cannot say it either: Tabulator writes its height inline.
      //
      // Against the SCROLLER'S bottom rather than the viewport's, since this
      // pane sits inside `h-full overflow-y-auto` and that container, not the
      // window, is the edge a row must not cross. The floor is what a phone
      // gets when the chrome has already pushed the table below the fold: a
      // short table that scrolls itself beats a long one that cannot.
      tableHeight(){
        const host = this.tableHostEl();
        if (!host) return 420;
        // Walk to the scroll container, accumulating what sits BELOW the table
        // on the way: an ancestor's bottom padding is inside the scroller and
        // pushes the page just as a row does. Missing one pb-8 left 24px of
        // page scroll under a table that otherwise fitted.
        let bottom = window.innerHeight, below = 0;
        for (let e = host; e; e = e.parentElement) {
          const cs = getComputedStyle(e);
          if (e !== host) below += parseFloat(cs.paddingBottom) || 0;
          below += parseFloat(cs.marginBottom) || 0;
          const o = cs.overflowY;
          if (e !== host && (o === 'auto' || o === 'scroll')) {
            bottom = Math.min(bottom, e.getBoundingClientRect().bottom);
            break;
          }
        }
        return Math.max(260, Math.round(bottom - host.getBoundingClientRect().top - below));
      },
      // One watcher for the component's life, not one per mount: mountTable runs
      // on every grain change and destroys the table each time, so attaching
      // here would stack a watcher per switch.
      //
      // A RESIZE LISTENER IS NOT ENOUGH. The height is measured once at mount,
      // and the chrome above the table is not settled then: the crawl bar
      // arrives, the backfill note appears once the rows are read, a chip row
      // wraps as its counts land. Every one of those moves the host DOWN without
      // changing the window's size, and the table would keep a height that no
      // longer fits, scrolling the inner view while the page looks fine.
      //
      // Watching the ancestors cannot loop. tableHeight is a function of the
      // host's TOP and the scroller's bottom, and the host's own height moves
      // neither, so a refit cannot trigger the condition that caused it.
      // Per host: the Sessions and Branches tables sit under different
      // ancestors, so a move between them re-points the observer.
      watchTableHeight(){
        const host = this.tableHostEl();
        if (!host || this._tableFitHost === host) return;
        if (this._tableFit) window.removeEventListener('resize', this._tableFit);
        try { this._tableRO?.disconnect(); } catch {}
        this._tableFitHost = host;
        const fit = () => {
          if (!this.tabulator) return;
          const want = this.tableHeight();
          // An epsilon, so a sub-pixel settle does not write a height per frame.
          if (Math.abs(want - Math.round(host.getBoundingClientRect().height)) > 2) {
            try { this.tabulator.setHeight(want); } catch {}
          }
        };
        this._tableFit = fit;
        window.addEventListener('resize', fit);
        if (!window.ResizeObserver) return;
        this._tableRO = new ResizeObserver(fit);
        for (let e = host.parentElement, n = 0; e && n < 8; e = e.parentElement, n++) {
          this._tableRO.observe(e);
          const o = getComputedStyle(e).overflowY;
          if (o === 'auto' || o === 'scroll') break;
        }
      },
      _tableFit: null,
      _tableFitHost: null,
      _tableRO: null,
      // ── Mount ────────────────────────────────────────────────────────────
      // Rebuilt on a grain change rather than re-fed, because the column set is
      // the grain: three of the four columns differ, and Tabulator's setColumns
      // keeps sorts and filters pointed at fields the new grain does not have.
      // Rebuilding drops the filter row too, which is the honest behaviour when
      // the thing being filtered has changed shape.
      async mountTable(){
        if (!this.authed) return;
        const host = this.tableHostEl();
        if (!host) return;
        if (!(await this.ensureTabulator())) return;
        if (this.tabulator) { try { this.tabulator.destroy(); } catch {} this.tabulator = null; }
        // Shut the data gate for the duration of the build. syncTableData reads
        // this, so an empty value both stops it feeding the outgoing table its
        // successor's rows and makes the reopening below a signal in its own
        // right. See the comment on syncTableData.
        this._tableGrain = '';
        const cols = this.tableColumns;
        const on = this.tableCols;
        const table = new window.Tabulator(host, {
          data: this.grainRows,
          // fitDataFill, and the two neighbours are both wrong here.
          // fitColumns overrides every width chosen above; fitDataStretch keeps
          // them but pours all the slack into the LAST visible column, which is
          // a number whenever the reader's column set ends on one, so Failed
          // rendered five inches wide. Fill puts the slack in the row rather
          // than in a column.
          layout: 'fitDataFill',
          // 30, and it is the option that sets this rather than any cell: the
          // tallest thing in a row measures 21px (a line of text at the table's
          // own 14px, or a badge at 20px), and Tabulator's cell padding adds 4
          // top and bottom. 29 is what the content needs, so 44 and then 36
          // were both spending air. No cell's markup forces the row.
          rowHeight: 30,
          rowFormatter: (row) => this.subjectLine(row),
          // A MEASURED PIXEL HEIGHT, not a percentage: a percentage resolves
          // against a parent that has no height of its own here, so it read as
          // auto and the table grew to its content.
          height: this.tableHeight() + 'px',
          // Asked for as it is drawn, since the scope moves under one table.
          placeholder: () => this.tableGrain === 'branch' ? 'No branches here.'
            : 'Nothing at this grain in ' + this.sessionScopeMeta.label + '.',
          columnDefaults: { headerFilterLiveFilter: true, resizable: 'header' },
          initialSort: [{ column: 'at', dir: 'desc' }],
          columns: cols.map(({ dflt, ...c }) => ({ ...c, visible: on.includes(c.field) })),
        });
        // Kept out of Alpine's proxy (`__v_skip`, the mark its reactivity reads).
        // Proxied, the table's own rows and scroll state were dependencies of the
        // effects that feed it, so a scroll that drew new rows fed it again and
        // threw the reader back to the top.
        Object.defineProperty(table, '__v_skip', { value: true });
        this.tabulator = table;
        this.tabulator.on('rowClick', (e, row) => {
          // A tap inside the filter row is a filter, not a navigation.
          if (e.target?.closest?.('.tabulator-header-filter')) return;
          // And a tap on a repo glyph is a question about that glyph. title-tip.js
          // opens on pointerdown, so without this the tap would name the repo
          // and navigate away from the row in the same gesture, which is the
          // one thing that would make an icon column unusable on a phone.
          if (e.target?.closest?.('[data-title-tip]')) return;
          if (e.target?.closest?.('[data-branch-count]')) return;
          this.openTableRow(row.getData());
        });
        // BOTH events, because either alone is wrong at one end. dataFiltered
        // fires DURING the build, before rows exist, so an optimistic count set
        // after the constructor is overwritten with zero; tableBuilt fires once
        // and never again as filters narrow.
        // dataFiltered hands over the rows it left, and is read from those: the
        // table's own active count is still the last pass's while it fires. Written
        // a microtask later: new rows are fed from inside an Alpine effect, and
        // Alpine drops a second run of the count's own effect during one flush.
        const count = (_, rows) => { const n = Array.isArray(rows) ? rows.length : this.tabulator?.getDataCount('active') ?? 0;
          queueMicrotask(() => { this.tableShown = n; }); };
        // Re-measure once the table exists. The height above is read before the
        // build, so anything that settles during it (a chip row wrapping as the
        // count line fills, a font swapping) moves the host after the reading
        // that sized it.
        this.tabulator.on('tableBuilt', () => {
          count();
          try { this.tabulator.setHeight(this.tableHeight()); } catch {}
          // Reopening the gate is the signal, not a step before one: this
          // property is reactive and syncTableData reads it, so the write
          // re-runs that effect and any rows that landed during the build are
          // fed here. Rows arriving mid-build were otherwise lost twice over,
          // since the constructor's read of grainRows predates them and
          // replaceData on a table that has not finished building rejects.
          this._tableGrain = this.tableGrain;
        });
        this.tabulator.on('dataFiltered', count);
        this.watchTableHeight();
      },
      // ── Late rows reach a table that is already built ────────────────────
      //
      // THE MOUNT EFFECT TRACKS THE TAB, THE GRAIN AND THE SCOPE, AND NOT THE
      // ROWS, and it cannot track them: mountTable runs inside $nextTick, so
      // every read it makes happens after Alpine has stopped recording and none
      // of them is a dependency. In the app the address supplies the tab and
      // the grain at boot while the caches are still a fetch away, so the first
      // mount is regularly against an empty list, and the rows have to be given
      // to it when they land. node/render/scenarios/session-table.mjs seeds
      // them after the mount under LATE=1.
      //
      // REPLACE, DO NOT REBUILD. replaceData keeps the sort, the header filters
      // and the scroll position, so a crawl finishing mid-read does not throw
      // the reader back to the top of an unfiltered table. Rebuilding is the
      // right answer when the COLUMNS change, which is what a grain change is,
      // and the wrong one when only the rows do.
      // `where` names the host whose effect calls it, so the hidden view's
      // effect never feeds the standing table.
      syncTableData(where){
        // Under the cards no table stands, and its rows are not built.
        if (!this.tableOpen) return;
        // All three reads run unconditionally, and that is the point: they are
        // what make the rows, the table and the gate dependencies of the effect,
        // and they have to run on the pass where there is no table yet, since
        // that is the pass the fault happens on.
        const rows = this.grainRows;
        const built = this._tableGrain;
        const t = this.tabulator;
        // A grain change fires the mount effect and this one together. The
        // mount rebuilds in $nextTick, so feeding the outgoing table its
        // successor's rows first would paint a frame of blank cells against
        // columns the new rows have no fields for.
        if (!t || built !== this.tableGrain) return;
        if (where && where !== (this.tab === 'branches' ? 'branches' : 'sessions')) return;
        Promise.resolve(t.replaceData(rows))
          .then(() => { this.tableShown = this.tabulator?.getDataCount('active') ?? 0; })
          .catch(() => {});
      },
      // Empty while no table stands, and the grain the standing one was built
      // for otherwise.
      _tableGrain: '',
      tableShown: 0,
      // Open what the row is. Every grain lands on a real deck rather than a
      // detail of its own: the table is where you FIND the row, and the cards
      // are still where you read it.
      openTableRow(d){
        const G = this.tableGrain;
        // A stub has no session to read, so its row opens its branches.
        if (G === 'session') return d._row ? this.openSessionDetail(d._row, this.tableActiveRows()) : this.openNodeBranches(d);
        // The deck swipes the table's rows in the order the reader sorted and
        // filtered them, as the cards' deck swipes the cards.
        if (G === 'branch') return this.openBranchDetail(d._row, this.tableActiveRows());
        if (d._branch) return this.openBranchDetail(d._branch);
        return this.openSessionDetail(d._row);
      },
      // The rows the table shows, in the order the reader sorted them.
      tableActiveRows(){
        try { return (this.tabulator?.getData('active') || []).map(d => d._row).filter(Boolean); }
        catch { return []; }
      },
      // The one figure the header owes the reader, and the reason it names the
      // unit: under the pair grain these are pairs, and a filtered pair count
      // read as a session count is off by however many repos the sessions
      // touched.
      get tableCount(){
        if (!this.tableOpen) return '';
        if (this.sessionSearchPending && this.tableGrain !== 'branch') return 'Searching…';
        const total = this.grainRows.length;
        const n = this.tabulator ? this.tableShown : total;
        const g = this.grainMeta;
        if (n !== total) return n + ' of ' + total + ' ' + g.units;
        // The whole set is already counted on the lit chip. The one set no chip
        // counts is a branch list held to a repo and an assistant together.
        return g.key === 'edge' || g.key === 'branch' && this.activeRepoFilter && this.activeAssistantFilter
          ? window.plural(n, g.unit, g.units) : '';
      },
    };
  },
  seats() {
    // The two tables' column menu and row count, and their word where the
    // library fails.
    const columnMenu = `
                <div class="dropdown dropdown-end ml-auto">
                  <button tabindex="0" class="btn btn-ghost btn-sm gap-1.5 max-sm:px-1.5 max-sm:gap-1 text-base font-normal">
                    <i class="ph ph-columns"></i>Columns</button>
                  <ul tabindex="0" class="dropdown-content z-30 menu menu-sm bg-base-100 rounded-box shadow-lg border border-base-300 w-56 max-h-80 flex-nowrap overflow-y-auto">
                    <template x-for="c in tableOpen ? tableColumns : []" :key="c.field">
                      <li><button @click="toggleCol(c.field)" class="flex items-center gap-2 text-base">
                        <i class="ph shrink-0" :class="tableCols.includes(c.field) ? 'ph-check-square text-primary' : 'ph-square text-base-content/30'"></i>
                        <span x-text="c.title"></span></button></li>
                    </template>
                  </ul>
                </div>
                <span class="font-mono text-sm text-base-content/50 tabular-nums max-sm:order-2" x-text="tableCount"></span>`;
    const tableError = `
              <div x-show="tabulatorErr"
                   class="rounded-xl border border-warning/40 bg-warning/10 p-3 mb-2 text-base">
                <i class="ph ph-warning-circle text-warning"></i>
                <span>The table library did not load.</span>
                <span class="font-mono text-sm text-base-content/60" x-text="tabulatorErr"></span>
              </div>`;
    return {
      sessionTableControls: `
              <!-- The Table's own controls, beside the switch that opened it:
                   what a row is, which columns show, and the count that
                   answers both. Queries come from the header's find bar and
                   the filter under each column. -->
              <div x-show="sessionTab === 'table' && !strips.sessions" class="max-sm:contents flex flex-1 flex-wrap items-center gap-2 min-w-0" data-at="table-controls">
                <!-- On a phone what a row is takes the second line, and Filter
                     and Columns share the first with the layout switch. -->
                <div class="flex items-center gap-2 min-w-0 max-sm:order-1 max-sm:basis-full">
                <span class="text-sm text-base-content/50 whitespace-nowrap">One row per</span>
                <div class="flex items-center gap-0.5 rounded-lg bg-base-200/40 p-0.5 w-fit" role="tablist" aria-label="One row per">
                  <template x-for="g in SESSION_GRAINS" :key="g.key">
                    <button role="tab" @click="setGrain(g.key)" :data-title-tip="g.note" :aria-selected="tableGrain === g.key"
                            class="px-2.5 py-1 rounded-md text-sm font-medium transition-colors"
                            :class="tableGrain === g.key ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/50 hover:text-base-content'"
                            x-text="g.label"></button>
                  </template>
                </div>
                </div>
                <button type="button" @click="tableFiltersOpen = !tableFiltersOpen" :aria-expanded="String(tableFiltersOpen)" data-at="table-filters"
                        class="btn btn-ghost btn-sm gap-1 px-1.5 text-base font-normal sm:hidden" :class="(tableFiltersOpen || tableFiltersOn) && 'text-primary'">
                  <i class="ph ph-funnel"></i>Filter<span x-show="tableFiltersOn" class="font-mono text-sm tabular-nums" x-text="tableFiltersOn"></span></button>
                <!-- Columns in a dropdown, not a chip row: seventeen chips
                     would cost more viewport than the columns they turn on. -->
                ${columnMenu}
              </div>`,
      sessionTable: `
            <!-- ── Table: the same rows, queryable ────────────────────────────
                 The list reads top to bottom and the drawn tabs read as a
                 shape; neither sorts, and the pane's whole filter surface is
                 three chip rows. On 344 sessions that is a query problem
                 wearing a scrolling problem's clothes.

                 THE GRAIN CONTROL IS THE POINT, not the columns. Sessions and
                 branches are two readings of one join, and the questions that
                 need a table most often cross them. The second grain is that
                 crossing: one row per session-and-branch pair, which is also
                 the one that can mislead, so the count beside it names the
                 unit rather than showing a bare number. Branches alone have
                 their Table on the Branches view, under that view's own scopes;
                 this one shares its Tabulator (tableGrain).

                 The chips above narrow this exactly as they narrow the list.
                 Everything else rides the table itself: a filter under every
                 column header, and the column menu for what the opening set
                 leaves out. -->
            <div x-show="authed && sessionTab === 'table' && !strips.sessions" class="flex flex-col min-w-0" data-pattern="grid"
                 x-effect="tab === 'sessions' && sessionTab === 'table' && authed && sessionGrain
                           && $nextTick(() => mountTable())">

              ${tableError}

              <!-- NO HEIGHT CLASS, AND A CLASS COULD NOT WORK HERE. Tabulator
                   writes an inline height style on the element it mounts into, and
                   inline beats a class, so a height set in markup is overwritten
                   the moment the table builds. A percentage height is no way round
                   it: no parent has a definite height to resolve it against, so
                   Tabulator falls back to the content height, and the page scrolls
                   and the table does not.
                   The height is therefore the library's to be told, not the
                   stylesheet's: see tableHeight, which reads the scroller's own
                   bottom rather than assuming how much chrome sits above. -->
              <!-- A SECOND EFFECT, AND IT HAS TO BE A SECOND ONE. The
                   container's effect above mounts the table and deliberately
                   does not track the rows; this one tracks the rows and
                   deliberately does not mount. Folding them together would
                   rebuild the table on every cache refresh, dropping the
                   reader's sort and header filters. syncTableData carries the
                   full account. -->
              <div x-ref="tableHost" x-effect="syncTableData('sessions')"
                   x-show="!sessionDiscussionTab || !sessionSearchPending || grainRows.length" class="min-w-0"></div>
            </div>`,
      branchTable: `
            <!-- ── Table: the branches, queryable ───────────────────────────
                 The table's branch grain. Its rows are this view's own
                 (openRows), so the chips above narrow it as they narrow the
                 cards. One Tabulator serves this and the Sessions Table, since
                 only one view shows at a time (tableGrain); a tap on a row opens
                 the strip above, listing the rows in the table's order. -->
            <div x-show="authed && branchTab === 'table' && !strips.branches" class="flex flex-col min-w-0" data-at="branch-table"
                 x-effect="tab === 'branches' && branchTab === 'table' && authed && $nextTick(() => mountTable())">
              <div class="flex items-center gap-2 mb-2" x-effect="syncTableCols()">
                ${columnMenu}
              </div>
              ${tableError}
              <!-- Sized by tableHeight and fed by syncTableData, as the
                   Sessions Table's host is; see the notes there. -->
              <div x-ref="branchTableHost" x-effect="syncTableData('branches')" class="min-w-0"></div>
            </div>`,
    };
  },
};
