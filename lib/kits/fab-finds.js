// kits/fab-finds.js: what the floor panel's Prompts, Finds, Questions and Standing tabs share (window.FabFinds).
// The topic feed's files, the sessions a find or a question was asked in, and the
// tip that opens from its row.
//
// A part of the launcher (alpineComponents/fab.js, FAB_KITS, which says when it
// loads): these members become the launcher's own, so `this` is the launcher.
// Its markup runs on a page that booted the hub (lib/entry.js), whose theme
// registration makes daisyUI's colours resolve in any utility family.

// FIND_TIP: the Finds and Questions rows' shared panel-tip (findTipToggle),
// teleported to the body; drawn by the panel, since both tabs open it.
const FIND_TIP = `
                <!-- FIND_TIP, the find's panel-tip (findTipToggle). Opened
                     from "+N more", it lists every hit, each pull request and
                     inquiry with its state. Opened from the cue, it holds the
                     find's index, date and whether it was logged live or
                     backfilled, over the owner's words as they asked them. -->
                <template x-teleport="body">
                  <div x-show="findTip &amp;&amp; findTipRow" x-cloak role="dialog" data-fab-find-tip
                       :aria-label="findTipRow ? 'Find: ' + findTipRow.cuePlain : 'Find'"
                       @mouseenter="clearTimeout(_findTimer)" @mouseleave="findTipLeave()"
                       class="fixed z-[2147482950] rounded-xl border border-base-300 bg-base-100 text-base-content shadow-lg overflow-y-auto"
                       :style="findTip ? 'left:' + findTip.x + 'px;top:' + findTip.y + 'px;width:' + findTip.w + 'px;max-height:' + findTip.mh + 'px' : ''">
                    <div x-html="findTipClose"></div>
                    <template x-if="findTipRow &amp;&amp; findTip.list === 'finds' &amp;&amp; findTip.kind === 'all'">
                      <div class="flex flex-col gap-1 p-3 text-sm" data-part="all">
                        <div class="text-xs font-medium text-base-content/60" x-text="(findTipRow.n ? 'F' + findTipRow.n + ': ' : '') + findTipRow.all.length + ' hits'" data-part="all-head"></div>
                        <template x-for="(h, i) in findTipHits" :key="i">
                          <a :href="h.href" @click="floorLink($event, h.href)" :data-kind="h.kind" data-part="hit-row"
                             class="flex items-baseline gap-1.5 min-w-0 -mx-1 rounded px-1 py-0.5 cursor-pointer hover:bg-base-200 hover:text-primary">
                            <span class="shrink-0 w-5 text-center" aria-hidden="true"><span x-show="h.glyph" x-text="h.glyph"></span><i x-show="!h.glyph" class="ph text-base-content/50" :class="h.icon"></i></span>
                            <span class="min-w-0 flex-1 break-words"><span :class="h.code ? 'font-mono text-xs' : ''" x-text="h.label"></span><span x-show="h.after" class="text-base-content/60" x-text="' ' + h.after"></span></span>
                            <span x-show="h.kind === 'pr' || h.kind === 'inquiry'" class="shrink-0 self-center text-xs font-medium" data-part="state"
                                  :class="findHitState[h.href] ? findHitState[h.href].tone : ''"
                                  x-text="findHitState[h.href] ? findHitState[h.href].label : (h.href in findHitState ? '…' : '')"></span>
                            <i x-show="!floorStays(h.href)" class="ph ph-arrow-up-right shrink-0 self-center text-xs text-base-content/40"></i>
                          </a>
                        </template>
                      </div>
                    </template>
                    <template x-if="findTipRow &amp;&amp; findTip.list === 'finds' &amp;&amp; !findTip.kind">
                      <div class="flex flex-col gap-2 p-3 text-sm">
                        <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-base-content/60" data-part="meta">
                          <span x-show="findTipRow.n" class="font-mono tabular-nums" x-text="'F' + findTipRow.n" data-part="n"></span>
                          <span class="font-mono tabular-nums" x-text="findTipRow.when" data-part="when"></span>
                          <span class="flex items-center gap-1" data-part="origin"><i class="ph text-sm" :class="findTipRow.backfill ? 'ph-clock-counter-clockwise' : 'ph-lightning'"></i><span x-text="findTipRow.backfill ? 'Backfilled' : 'Logged live'"></span></span>
                        </div>
                        <p x-show="findTipRow.ask" class="leading-snug break-words pl-2.5 border-l-2 border-base-300 text-base-content/80" x-text="'“' + findTipRow.ask + '”'" data-part="ask"></p>
                      </div>
                    </template>
                    <!-- On a Questions row: from a session's mark, that
                         session's askings; from the cue, every asking, each
                         over its session's emoji and title, which link the
                         session. An asking is the owner's words as quoted and
                         its date, linking to its turn. -->
                    <template x-if="findTipRow &amp;&amp; findTip.list === 'questions'">
                      <div class="flex flex-col gap-1 p-3 text-sm" data-part="asks" :data-kind="findTip.kind">
                        <a x-show="findTipMark" :href="findTipMark ? findTipMark.href : ''" @click="floorLink($event, findTipMark &amp;&amp; findTipMark.href)" data-part="asks-head"
                           class="flex items-center gap-1.5 min-w-0 text-xs font-medium text-base-content/60 rounded cursor-pointer hover:text-primary">
                          <span x-show="findTipMark &amp;&amp; findTipMark.emoji" class="text-[13px] leading-none" x-text="findTipMark ? findTipMark.emoji : ''"></span>
                          <i x-show="findTipMark &amp;&amp; !findTipMark.emoji" class="ph text-[17px]" :class="findTipMark ? findTipMark.icon : ''"></i>
                          <span class="min-w-0 truncate" x-text="findTipMark ? findTipMark.word : ''"></span>
                        </a>
                        <div x-show="!findTipMark" class="text-xs font-medium text-base-content/60" data-part="asks-head"
                             x-text="findTipRow.times > 1 ? 'Asked ' + findTipRow.times + ' times in ' + findTipRow.marks.length + (findTipRow.marks.length === 1 ? ' session' : ' sessions') : 'Asked once'"></div>
                        <template x-for="q in (findTipMark ? findTipMark.asks : findTipRow.asks)" :key="q.id">
                          <div class="flex flex-col min-w-0">
                            <a :href="q.href" @click="floorLink($event, q.href)" data-part="ask"
                               class="flex items-baseline gap-1.5 min-w-0 -mx-1 rounded px-1 py-0.5 cursor-pointer hover:bg-base-200">
                              <span class="min-w-0 flex-1 break-words leading-snug text-base-content/80" x-text="'“' + q.text + '”'"></span>
                              <span class="shrink-0 font-mono text-xs tabular-nums text-base-content/50" x-text="q.age" :data-title-tip="q.when"></span>
                            </a>
                            <a x-show="!findTipMark &amp;&amp; q.asked" :href="q.asked ? q.asked.href : ''" @click="floorLink($event, q.asked &amp;&amp; q.asked.href)" data-part="ask-session"
                               class="flex items-center gap-1 min-w-0 -mx-1 rounded px-1 pb-0.5 text-xs text-base-content/60 cursor-pointer hover:text-primary">
                              <span x-show="q.asked &amp;&amp; q.asked.emoji" class="shrink-0" aria-hidden="true" x-text="q.asked ? q.asked.emoji : ''"></span>
                              <i x-show="!(q.asked &amp;&amp; q.asked.emoji)" class="ph shrink-0" :class="q.asked ? q.asked.icon : 'ph-question'" aria-hidden="true"></i>
                              <span class="min-w-0 truncate" x-text="q.asked ? q.asked.name : ''"></span>
                            </a>
                          </div>
                        </template>
                      </div>
                    </template>
                  </div>
                </template>`;

window.FabFinds = {
  seats: () => ({ findTip: `
${FIND_TIP}` }),
  members() {
    let seatsKnown = null;
    // The scroller _listHold moved and where to, which no reader's scroll did.
    let held = null;
    return {
      // ── A list of the Prompts tab ──────────────────────────────────────
      // THE ROWS SHOW AT ONCE from this device's last copy of their files
      // (kits/kept-files.js), with their age beside the switch (floorNote),
      // and what GitHub holds since is drawn over them in one step. The age
      // stays when that read fails, with the reason. Read on showing the
      // list, at most once a minute, and only with a token, since the
      // registry is private. A timed read of rows read since the last one
      // leaves their age to the ring.
      //
      // `name` begins the component's state: floor<name>, its rows, and with
      // Loading, Error (what the last read could not do), At (when they were
      // last read whole) and AsOf (when they last were, while they are not
      // known to be current). `l` is the component's own: `paths` to read,
      // `take(files, how)` and `draw()`, `has(path)` whether that file is
      // drawn, `titles(token)`, run once the rows and the seats are in, and
      // here `feed` and `seats` (_findSeats).
      async _listRead(name, l, force, auto) {
        const k = (s) => 'floor' + name + s, what = name.toLowerCase(), named = (p) => p.slice('lists/'.length, -'.json'.length);
        if (this[k('Loading')]) return;
        if (!force && this[k('At')] && Date.now() - this[k('At')] < 60000) return;
        const token = this._savedToken();
        if (!token) { this[k('Error')] = 'Save a GitHub token to read the ' + what + ': they are in a private repository.'; return; }
        this[k('Loading')] = true; this[k('Error')] = '';
        if (l.feed && !(auto && Date.now() - l.feed.at < 2 * this.RECENT_EVERY)) this[k('AsOf')] = l.feed.at;
        try {
          await Promise.all([this._selfLoad('kits/lists.js', () => !!window.Lists), this._selfLoad('kits/kept-files.js', () => !!window.KeptFiles)]);
          const reg = new window.GH({ token, repo: this.noteRegistry(), ref: 'main' });
          l.seats ||= this._seatsKnown();
          l.feed ||= window.KeptFiles.feed(l.paths, (files, how) => {
            if (how.kept && files.size) this[k('AsOf')] = how.at;
            return l.take(files, how);
          }, { job: 'Floor: ' + what });
          const lists = l.feed.read(reg, { cause: auto ? 'timer' : force ? 'tap' : 'arrival' });
          // Unread, they leave a row without an emoji rather than with another's.
          const seats = this._findSeats(reg).then(v => { l.seats = v; l.draw(); })
            .catch(e => window.__note?.(e, { where: 'kits/fab-finds.js', why: 'The ' + what + ' show no session emoji or name' }));
          await lists;
          this[k('AsOf')] = 0;
          this[k('At')] = Date.now();
          await seats;
          if (l.seats) l.titles?.(token);
        } catch (e) {
          const missed = e?.failed || l.paths, stale = missed.some(l.has);
          const which = missed.length < l.paths.length ? ' the ' + missed.map(named).join(' and ') : stale ? '' : ' the ' + what;
          this[k('AsOf')] = stale ? l.feed.at : 0;
          this[k('Error')] = 'Could not ' + (stale ? 'refresh' : 'read') + which + ': ' + (e?.why || e?.message || e);
          l.draw();
        } finally { this[k('Loading')] = false; }
      },
      // What the switch's row says of the rows (floorNote).
      _listNote(name) {
        const at = this['floor' + name + 'AsOf'];
        return this['floor' + name].length ? [at && this.clockNow && 'as of ' + this._ago(at), this['floor' + name + 'Error']].filter(Boolean).join('. ') : '';
      },
      // `draw(last)` draws a list's rows again, each a `[data-fab-<row>]` that
      // holds its id. A reader who has scrolled, or has a row's panel-tip open
      // (`tipped`, its id), keeps that row where it is and every row that was
      // shown: `last` is the last one's id, '' for a reader at the top.
      _listHold(row, tipped, draw) {
        const box = this.$root.closest('[data-fab-floor-list]'), rows = [...this.$root.querySelectorAll('[data-fab-' + row + ']')];
        const id = (r) => r.dataset['fab' + row[0].toUpperCase() + row.slice(1)];
        const hold = !box ? null : tipped ? rows.find(r => id(r) === tipped)
          : box.scrollTop > 0 ? rows.find(r => r.getBoundingClientRect().bottom > box.getBoundingClientRect().top) : null;
        const top = hold?.getBoundingClientRect().top;
        draw(hold ? id(rows.at(-1)) : '');
        if (hold) this.$nextTick(() => {
          const by = hold.getBoundingClientRect().top - top;
          if (by) { box.scrollTop += by; held = { box, at: box.scrollTop }; }
        });
      },
      // ── The topic companions ───────────────────────────────────────────
      // Recent's closing-state lines (_recentStatuses) and the Standing
      // page's (floor-standing.js) read the Gemini daemon's companions on the
      // `background` branch, each held under its path and commit time
      // (_topicDoc).
      _topicDocs: {},
      async _watchKits() {
        if (!window.WatchFeed) await this._selfLoad('kits/watch-feed.js', () => !!window.WatchFeed);
        if (!window.WatchFeed) throw new Error('kits/watch-feed.js did not load');
      },
      // The companions the background branch's newest commits name, newest
      // first: [{ name, short, path, at }].
      async _topicIndex(token, force, cap) {
        const W = window.WatchFeed;
        const reg = new window.GH({ token, repo: this.noteRegistry(), ref: 'background' });
        const commits = await reg.req('commits?sha=background&path=sessions/topics&per_page=30', force ? window.GH.FRESH : {});
        const { names, partial } = W.topicNames(commits, { cap: 30 });
        const floor = names[Math.min(cap, names.length) - 1]?.at || '';
        const more = partial.filter(p => p.at >= floor).slice(0, 3);
        await Promise.all(more.map(async p => {
          try {
            const c = await reg.req('commits/' + p.sha);
            for (const path of W.pathsIn(c?.files)) {
              const name = path.split('/').pop().replace(/\.json$/, '');
              if (!names.some(n => n.name === name)) names.push({ name, short: W.shortOf(name), path, at: p.at });
            }
          } catch (e) { /* the message's own name stands */ }
        }));
        names.sort((a, b) => (b.at || '').localeCompare(a.at || ''));
        return { reg, names };
      },
      // One companion, held for the page under its path and commit time, so a
      // second read fetches only a companion the daemon has rewritten since.
      async _topicDoc(reg, n) {
        const key = n.path + '@' + n.at;
        if (this._topicDocs[key]) return this._topicDocs[key];
        const doc = JSON.parse((await reg.get(n.path)).text);
        this._topicDocs[key] = doc;
        return doc;
      },
      // The standing seats' emoji by seat name, lower-cased ({ search: '🔍' }),
      // and, as the map's unlisted `bySession`, by the seat session's
      // claude.ai key (session_…) and by its record short where a row's
      // `agent` names that key, so a standing session a find or a question
      // names only by its short still wears its seat's emoji;
      // from every session started as a standing seat in state/sessions.json's
      // rows (a `spawned` entry titled "<emoji> <name>" and tagged standing or
      // program-session), the latest start winning, then from the standing
      // sessions the registry's .web-tools.json declares (`programs` and
      // `standing`), which win over both: Bach and Hand were started by the
      // owner, so no `spawned` entry names them. Wider than the Standing
      // tab's list (WatchFeed.standing, program-session only), since a find
      // can name a seat that list no longer holds, such as Search or Domain.
      // `nameOf`, unlisted too, gives each session's seat name by the same keys,
      // and `titles` the title of any session another one started, by its short.
      async _findSeats(reg) {
        const est = this._estate();
        const [rows, declared] = await Promise.all([
          est && Array.isArray(est.sessionRows_) && est.sessionRows_.length ? est.sessionRows_
            : reg.get('state/sessions.json').then(r => JSON.parse(r.text).rows || []),
          reg.get('.web-tools.json').then(r => JSON.parse(r.text)).catch(() => ({}))]);
        const seats = {}, bySession = {}, nameOf = {}, titles = {}, started = {};
        (rows || []).flatMap(r => (r && r.spawned) || []).forEach(x => { if (Array.isArray(x) && x[0] && x[1]) started[x[0]] = String(x[1]).trim(); });
        (rows || []).flatMap(r => (r && r.spawned) || [])
          .filter(x => Array.isArray(x) && (x[2] || []).some(t => t === 'standing' || t === 'program-session'))
          .sort((x, y) => String(x[3]).localeCompare(String(y[3])))
          .forEach(([key, title]) => {
            const m = String(title || '').match(/^(\S+)\s+(.+)$/);
            if (m && !/\w/.test(m[1])) { seats[m[2].trim().toLowerCase()] = m[1]; if (key) { bySession[key] = m[1]; nameOf[key] = m[2].trim(); } }
          });
        [declared.programs, declared.standing].flatMap(l => (Array.isArray(l) ? l : [])).forEach(p => {
          if (!p || !p.emoji || !/^session_\w+$/.test(p.session || '')) return;
          const name = String(p.label || p.name || '').trim();
          if (name) { seats[name.toLowerCase()] = p.emoji; nameOf[p.session] = name; }
          bySession[p.session] = p.emoji;
        });
        (rows || []).forEach(r => {
          const key = (String((r && r.agent) || '').match(/(session_[A-Za-z0-9]+)/) || [])[1];
          if (!key || !r.id) return;
          const short = String(r.id).slice(0, 8);
          if (started[key]) titles[short] = started[key];
          if (!bySession[key]) return;
          bySession[short] = bySession[key];
          if (nameOf[key]) nameOf[short] = nameOf[key];
        });
        Object.defineProperty(seats, 'bySession', { value: bySession });
        Object.defineProperty(seats, 'nameOf', { value: nameOf });
        Object.defineProperty(seats, 'titles', { value: titles, writable: true });
        return (seatsKnown = seats);
      },
      // The seats last read, null before the first reading.
      _seatsKnown() { return seatsKnown; },
      // A SESSION'S EMOJI, one mark for a session wherever the floor names
      // it. A standing session takes its seat's emoji (`seats`, from
      // _findSeats). Any other session takes Lists.sessionEmoji's ⛺, which
      // the Inquiries view shares. A standing seat whose emoji no record
      // names keeps the armchair.
      _sessionEmoji(key) { return window.Lists.sessionEmoji(key); },
      // The asking session's mark (Lists.askedIn's row) with its emoji and
      // its name: a standing session's seat, as the entry or _findSeats names
      // it, else its title, the entry's own or the one `seats.titles`
      // holds, else its short, marked `untitled`. With `seats` null, the
      // session index not read yet, the emoji is `pending`: it holds the
      // place, drawn invisible, of the one that will stand there.
      _askedMark(a, index) {
        if (!a) return null;
        const seats = index || {}, pending = index === null;
        const bare = a.standing && !/\w/.test(a.standing);   // a find that names its seat by the emoji alone
        const seat = (seats.bySession || {})[a.short];
        const emoji = bare ? a.standing : a.standing ? seats[a.standing.toLowerCase()] || seat || '' : seat || this._sessionEmoji(a.short);
        const named = (seats.nameOf || {})[a.short];
        const name = bare ? named || 'a standing session' : a.standing || named || a.title || (seats.titles || {})[a.short] || '';
        return { ...a, emoji: pending ? emoji || this._sessionEmoji(a.short) : emoji, pending, name: name || 'session ' + a.short, tip: 'Asked in ' + (name || 'session ' + a.short), untitled: !name };
      },
      // The titles of the asking sessions an entry stores none for, since ⛺
      // says nothing of which session it is and questions.py writes no title:
      // from the follow-up's rollup (RepoSessionsCache.readSlimTopics, one
      // call once this browser keeps it), read only when a mark is `untitled`.
      // Resolves to true when it set `seats.titles`, for the caller to draw
      // its rows again.
      async _askedTitles(marks, seats, token) {
        const want = marks.filter(a => a && a.untitled).map(a => a.short);
        if (!want.length) return false;
        try {
          if (!window.RepoSessionsCache) await this._selfLoad('kits/repo-sessions-cache.js', () => !!window.RepoSessionsCache);
          const S = window.RepoSessionsCache;
          const { doc } = await S.readSlimTopics(new window.GH({ token, repo: this.noteRegistry(), ref: S.TOPICS_REF }));
          const titles = Object.fromEntries(want.map(k => [k, String(doc.sessions[k]?.title || '').replace(/\s+/g, ' ').trim()]).filter(([, t]) => t));
          if (!Object.keys(titles).length) return false;
          seats.titles = { ...seats.titles, ...titles };
          return true;
        } catch (e) {
          window.__note?.(e, { where: 'kits/fab-finds.js', why: 'A session with no title of its own is named by its id' });
          return false;
        }
      },
      // A hit row's leading glyph: a session found takes its seat's emoji in
      // place of Lists.hitRow's ⛺, where its title names a standing seat
      // ("Testing standing") or its address names a seat session, by its
      // record short, as pages/session.html#id= does, or its claude.ai key.
      // Every other row keeps its own glyph.
      _hitGlyph(r, seats = {}) {
        if (r.kind !== 'session' || r.glyph !== '⛺') return r.glyph;
        const m = String(r.href).match(/[#&]id=([0-9a-f]{8})\b|(session_[A-Za-z0-9]+)/), key = m ? m[1] || m[2] : '';
        const name = (String(r.label || '').match(/^(\w+) standing\b/) || [])[1];
        return (name && seats[name.toLowerCase()]) || (seats.bySession || {})[key] || r.glyph;
      },
      // A listed pull request's or inquiry's state, read once per URL: for
      // the hits of a row once it is on screen, and for every hit when
      // "+N more" opens the panel. A pull request's from the GitHub API
      // (merged, open, draft, closed), an inquiry's from its record's
      // `status:` front matter. Color goes to the states still open. One that
      // could not be read is blank, not left "…" for good.
      async _findHitStates(rows) {
        const token = this._savedToken();
        const todo = token ? rows.filter(h => (h.kind === 'pr' || h.kind === 'inquiry') && !(h.href in this.findHitState)) : [];
        if (!todo.length) return;
        this.findHitState = { ...this.findHitState, ...Object.fromEntries(todo.map(h => [h.href, null])) };
        const kit = this._selfLoad('kits/kept-files.js', () => !!window.KeptFiles);
        const run = () => Promise.all(todo.map(async (h) => {
          let st = null;
          try { st = h.kind === 'pr' ? await this._findPrState(h.href, token, kit) : await this._findInquiryState(h.href, token); }
          catch (e) { window.__note?.(e, { where: 'kits/fab-finds.js', why: 'No state is shown for ' + h.href }); }
          this.findHitState = { ...this.findHitState, [h.href]: st || { label: '', tone: '' } };
        }));
        await (window.__job ? window.__job('Floor: finds\' states', { cause: 'arrival' }, run) : run());
      },
      // A merge is final, so a pull request once read as merged is not asked
      // for again on this device.
      async _findPrState(url, token, kit) {
        const m = String(url).match(/github\.com\/([^/]+\/[^/]+)\/pull\/(\d+)/);
        if (!m) return null;
        const gh = new window.GH({ token, repo: m[1] }), name = 'merged:' + m[2], merged = { label: 'merged', tone: 'text-base-content/60' };
        await kit;
        if ((await window.KeptFiles?.recall(gh, [name]))?.size) return merged;
        const pr = await gh.req('pulls/' + m[2]);
        if (pr.merged_at) { window.KeptFiles?.remember(gh, [[name, pr.merged_at]]); return merged; }
        if (pr.state === 'open') return { label: pr.draft ? 'draft' : 'open', tone: 'text-amber-700' };
        return { label: 'closed', tone: 'text-base-content/60' };
      },
      async _findInquiryState(url, token) {
        const blob = String(url).match(/github\.com\/([^/]+\/[^/]+)\/blob\/([^/]+)\/(.+?)(?:[?#].*)?$/);
        const page = String(url).match(/pages\/inquiry\.html#(?:.*&)?id=([\w-]+)/);
        const at = blob ? { repo: blob[1], ref: blob[2], path: decodeURIComponent(blob[3]) }
          : page ? { repo: this.noteRegistry(), ref: 'main', path: 'inquiries/' + page[1] + '.md' } : null;
        if (!at) return null;
        const gh = new window.GH({ token, repo: at.repo, ref: at.ref });
        // A record named by its page is read from inquiries/, else from
        // tracker/inquiries/, where records lived until 2026-12-09.
        const text = (await gh.get(at.path).catch((e) => (page && e?.status === 404 ? gh.get('tracker/' + at.path) : Promise.reject(e)))).text;
        const head = (String(text).replace(/\r\n/g, '\n').match(/^---\n([\s\S]*?)\n---/) || [])[1] || '';
        const status = ((head.match(/^status:\s*(\S+)/m) || [])[1] || '').toLowerCase();
        return status ? { label: status, tone: status === 'open' || status === 'draft' ? 'text-amber-700' : 'text-base-content/60' } : null;
      },
      // ── The find panel-tip (FIND_TIP) ───────────────────────────────────
      // One panel-tip for the Finds and the Questions rows (findTip.list
      // says whose row it is open on). The house panel-tip contract on a row: a hover on the cue or a
      // mark opens it where the pointer is fine, a tap on a mark pins it
      // everywhere, and PanelTip.wire closes it on Escape
      // and a press outside. The pointer guard is off (stale: false), since a
      // pinned panel-tip stays while the pointer wanders; findTipLeave closes
      // an unpinned one, and a scroll anywhere but inside it closes either.
      get findTipRow() {
        const id = this.findTip && this.findTip.id;
        return id ? (this.findTip.list === 'questions' ? (this.floorParts.questions?.rows() || []) : (this.floorParts.finds?.rows() || [])).find(f => f.id === id) || null : null;
      },
      get findTipMark() {
        const f = this.findTipRow, k = this.findTip && this.findTip.kind;
        return f && k && f.marks ? f.marks.find(m => m.kind === k) || null : null;
      },
      // A find's "+N more" panel lists every hit.
      get findTipHits() {
        const f = this.findTipRow;
        return f && this.findTip.kind === 'all' && f.all ? f.all : [];
      },
      async _findTipWire() {
        if (this._findTipWired) return;
        this._findTipWired = true;
        try { await this._selfLoad('kits/panel-tip.js', () => !!window.PanelTip); } catch (e) {}
        this.$nextTick(() => {
          const t = document.querySelector('[data-fab-find-tip]');
          if (!t || !window.PanelTip) return;
          window.PanelTip.wire(t, { onClose: () => this.findTipShut(), except: ['[data-fab-find-tipper]'], stale: false, label: 'find panel-tip' });
          document.addEventListener('scroll', (ev) => {
            if (held && ev.target === held.box && ev.target.scrollTop === held.at) return;
            if (this.findTip && !t.contains(ev.target)) this.findTipShut();
          }, true);
          window.addEventListener('resize', () => { if (this.findTip) this.findTipShut(); });
        });
      },
      // Placed by the kit (PanelTip.place) against the element the reader
      // hovered or tapped: the cue link or the session mark, never the whole
      // row, since a row's left edge is far from a mark at its right end.
      // Under it where the tip fits, else on the roomier side, 420px wide at
      // most and inside the 16px gutter. Placed once to render, and again
      // once the tip has a height to decide the side by.
      _findTipShow(f, el, pinned, kind = '') {
        if (!f || !el || !window.PanelTip) return;
        if (kind === 'all' && f.all) this._findHitStates(f.all);
        const at = (t) => { const p = window.PanelTip.place(el, t, { width: 420 }); return { w: p.width, x: p.left, y: p.top, mh: p.maxHeight }; };
        this.findTipClose = window.PanelTip.closeHTML(pinned);
        this.findTip = { id: f.id, list: f.asks ? 'questions' : 'finds', kind, pinned, ...at(null) };
        this.$nextTick(() => {
          const t = document.querySelector('[data-fab-find-tip]');
          if (t && this.findTip && el.isConnected) Object.assign(this.findTip, at(t));
        });
      },
      async findTipToggle(f, el, kind = '') {
        clearTimeout(this._findTimer);
        await this._findTipWire();
        if (this.findTip && this.findTip.id === f.id && this.findTip.kind === kind && this.findTip.pinned) return this.findTipShut();
        this._findTipShow(f, el, true, kind);
      },
      findTipHover(f, el, kind = '') {
        if (!window.matchMedia || !matchMedia('(hover: hover) and (pointer: fine)').matches) return;
        if (this.findTip && this.findTip.pinned) return;
        clearTimeout(this._findTimer);
        this._findTimer = setTimeout(async () => { await this._findTipWire(); this._findTipShow(f, el, false, kind); }, 140);
      },
      findTipLeave() {
        clearTimeout(this._findTimer);
        if (!this.findTip || this.findTip.pinned) return;
        this._findTimer = setTimeout(() => this.findTipShut(), 220);
      },
      findTipShut() {
        clearTimeout(this._findTimer);
        if (this.findTip) this.findTip = null;
      },
    };
  },
};
