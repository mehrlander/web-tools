// kits/estate-standing.js: the standing sessions at the head of the Sessions list
// (window.EstateStanding): a row a program or role, with what it last closed on, its
// open threads and the sessions it started.
//
// A part of the estate (alpineComponents/estate.js, ESTATE_PARTS, which says when it
// opens): its members become the estate's own, so `this` is the estate.
window.EstateStanding = {
  members({ SITE, WHERE, memo, viewJob }) {
    // When each thing the standing rows show was last read (loadStanding).
    // Outside Alpine, so the read's own bookkeeping does not re-run the effect
    // that starts it.
    const standingRead = new Map(), STANDING_MS = 5 * 60000;
    return {
      topicMark(t){
        return window.RepoSessionsCache?.statusMark?.(t?.status) || null;
      },
      // One row per program: its session's node in the tree (record or stub),
      // the workthreads it took part in (standingThreads) or, where that list
      // could not be read or names the session in none, its open topics, each
      // counted by who it waits on, and the open PRs on the branches the tree
      // places under it. `threads` is null when the row falls back to topics,
      // and `unlisted` says the list was read but named this session in none.
      get standingRows(){
        const all = this.standingThreads, shell = window.__app;
        return memo('standingRows', [this.sessionTree, this.sessionGroups, Alpine.raw(all), Alpine.raw(shell?.sidebarPrograms), Alpine.raw(shell?.sidebarStanding),
          Alpine.raw(this.standingLast), this.standingKits, Math.floor(Date.now() / 60000)], () => this.buildStandingRows(all));
      },
      buildStandingRows(all){
        const nodes = new Map(), workers = this.sessionGroupCounts;
        for (const n of this.sessionTree.nodes) {
          const k = this.nodeSessionKey(n);
          if (k && (!nodes.has(k) || n.kind === 'record')) nodes.set(k, n);
        }
        return this.standingAll.map(p => {
          const n = nodes.get(window.RepoAddress.sessionId(p.session)) || null, row = n?.row || null;
          const open = (row?.topicStatus || []).filter(t => t.status === 'open');
          // A session the list names in no workthread keeps its topics, as
          // a row does when the list cannot be read.
          const mine = all && row?.id ? all.filter(t => this.threadHasSession(t, row.id)) : [];
          const threads = mine.length ? mine : null, unlisted = !!all && !mine.length;
          const by = threads ? threads.map(t => t.waitsOn) : open.map(t => t.waits_on);
          const waits = ['owner', 'session', 'external'].map(w => ({ w, n: by.filter(x => x === w).length,
            mark: window.RepoSessionsCache?.statusMark?.({ status: 'open', waits_on: w }) || null })).filter(x => x.n);
          const prs = (n?.children || []).filter(b => b.pr && (b.pr.state || 'open') === 'open');
          const status = this.standingStatus(row), seen = n?.at || row?.ended || '';
          // The index's title, less its leading emoji: the row draws one mark already.
          const title = row?.title?.replace(/^\p{Extended_Pictographic}[\p{Extended_Pictographic}\uFE0F\u200D]*\s+/u, '');
          return { p, n, row, at: status.at > seen ? status.at : seen, asked: status.owner && status.at || '', open, threads, unlisted, waits, prs,
                   onOwner: waits.find(x => x.w === 'owner')?.n || 0,
                   // The index's title where it carries one (the sidebar
                   // export), else the declaration's label: never the spawn
                   // title, and never the Gemini title or branch slug the
                   // cards fall back to, since neither names a standing session.
                   name: title || p.label || p.name, status,
                   workers: workers.get(window.RepoAddress.sessionId(p.session)) || 0,
                   url: window.RepoAddress.session(p.session) };
        });
      },
      // The standing rows in their two groups, Programs and Other standing
      // sessions, each only when it has a row the query leaves. In each, the
      // rows asking something of the owner come first, then the latest, the
      // order of the floor's Standing tab.
      get standingGroups(){
        const hits = this.sessionQueryHits, asks = window.WatchFeed?.ASKS;
        const rows = this.standingRows.filter(r => !hits || hits.has(r.n?.key));
        if (asks && this.standingKits) rows.sort((a, b) =>
          asks.indexOf(a.status.ask) - asks.indexOf(b.status.ask) || b.at.localeCompare(a.at));
        return [{ key: 'programs', label: 'Programs', rows: rows.filter(r => !r.p.other) },
                { key: 'standing', label: 'Other standing sessions', rows: rows.filter(r => r.p.other) }].filter(g => g.rows.length);
      },
      // A program's SVG mark; '' for a standing session declared with an
      // emoji only, which draws the emoji instead.
      standingIconSrc(p){ return p && !p.other ? window.Programs?.iconSrc(p) || '' : ''; },
      // A standing row's session count opens its group under Other and
      // scrolls to the group's head.
      openStandingGroup(p){
        const key = 'g:' + window.RepoAddress.sessionId(p.session);
        this.sessionGroupsOpen = { ...this.sessionGroupsOpen, [key]: true };
        this.$nextTick(() => {
          const g = document.querySelector('[data-session-group="' + p.name + '"]');
          g?.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
        });
      },
      // A standing session's status: its last closing state in that state's own
      // words, as the floor's Standing tab prints it. The session stopped on
      // that state, so none of them says it is running. `owner` is whether the
      // state asks something of the owner: an answer, a look or a merge
      // (WatchFeed.ask). Until kits/watch-feed.js is in (standingKits), the row
      // shows the index's state with no ask.
      standingStatus(row){
        const last = this.standingLast[row?.id] || null, W = this.standingKits ? window.WatchFeed : null;
        const cur = W ? W.current(row, last) : { key: row?.state || '', lead: '', line: '', at: '' };
        const s = this.SESSION_STATE[cur.key], ask = W ? W.ask(cur.key, cur.lead) : '';
        return { ask, label: cur.lead || (s ? s[1].split(':')[0] : ''), line: cur.line, at: cur.at,
                 owner: ['answer', 'look', 'merge'].includes(ask), mark: s ? s[0] : '',
                 note: s ? s[1] + (cur.at ? '. Said ' + window.GH.ago(cur.at) : '') : 'No closing state recorded' };
      },
      standingKits: !!window.WatchFeed,
      // What the standing rows show beside their records: each session's last
      // closing line and usage extract, and the workthreads. Asked for as the
      // rows draw, and each thing read at most every five minutes; one that
      // failed keeps what the rows had and is asked for again after a minute.
      loadStanding(){
        const now = Date.now(), due = (k) => now - (standingRead.get(k) || 0) >= STANDING_MS;
        const rows = this.standingRows.map(r => r.row).filter(r => r?.id && /^\d{4}-\d{2}-\d{2}$/.test(r.day || ''));
        const last = rows.filter(r => due('last:' + r.id)), use = rows.filter(r => due('use:' + r.id)), threads = due('threads');
        if (!last.length && !use.length && !threads) return;
        const keys = [...last.map(r => 'last:' + r.id), ...use.map(r => 'use:' + r.id), ...(threads ? ['threads'] : [])];
        for (const k of keys) standingRead.set(k, now);
        return viewJob(undefined, 'standing sessions', 'arrival', async () => {
          const unread = (await Promise.all([this.loadStandingLast(last), this.loadStandingUsage(use), threads && this.loadStandingThreads()]))
            .flatMap(u => u || []);
          for (const k of unread) standingRead.set(k, now - STANDING_MS + 60000);
          if (unread.length) return { error: unread.length + ' of ' + keys.length + ' reads failed' };
        });
      },
      // Each standing session's last closing line, from its topic companion on
      // the registry's background branch, by record id. Read with the usage
      // extracts and set at once, so the rows take their order in one move.
      standingLast: {},
      async loadStandingLast(due){
        // WatchFeed, which the floor's Standing tab also sorts by, where the
        // boot did not load it.
        if (!window.WatchFeed) await window.gh.load('kits/watch-feed.js');
        this.standingKits = !!window.WatchFeed;
        const W = window.WatchFeed;
        if (!W || !due.length) return;
        const read = {};
        // Without a companion yet, or one that read, the index's state stands.
        const { unread } = await window.GH.readEach(due, async (r) => {
          const path = W.topicPath(r.day + '-' + r.id), file = path && await window.GH.found(this.regGH('background').get(path));
          if (file) read[r.id] = W.lastState(JSON.parse(file.text));
        }, { where: WHERE, what: 'last line of session', id: (r) => r.id });
        this.standingLast = { ...this.standingLast, ...read };
        return unread.map(u => 'last:' + u.id);
      },
      // How many of the list's sessions each standing session started, for
      // its row's count.
      get sessionGroupCounts(){
        return new Map((this.sessionGroups || []).filter(g => g.p).map(g => [window.RepoAddress.sessionId(g.p.session), g.nodes.length]));
      },
      // The workthreads list (InquiryRecords.WORKTHREADS on the registry's
      // background branch, read by InquiryRecords.workthreads, as the floor
      // panel's Threads tab reads it), less the landed and the stale ones:
      // a landed workthread met its goal and a stale one has gone idle past
      // the list's window, so neither is work the session is carrying. Null
      // until read, and where there is no such file, which puts the rows on
      // topics.
      standingThreads: null,
      async loadStandingThreads(){
        try {
          if (!window.InquiryRecords) await window.gh.load('kits/inquiry-records.js');
          const R = window.InquiryRecords, file = await window.GH.found(this.regGH('background').get(R.WORKTHREADS));
          const doc = file && JSON.parse(file.text);
          this.standingThreads = Array.isArray(doc?.workthreads)
            ? R.workthreads(doc).filter(t => t.state !== 'landed' && t.state !== 'stale') : null;
        } catch (e) {
          window.__note?.(e, { where: WHERE, why: 'The standing rows show the workthreads they had' });
          return ['threads'];
        }
      },
      // A workthread's `sessions` are short ids of either length the session
      // store names records by (8 or 16 characters), so a match is a shared
      // prefix of at least eight.
      threadHasSession(t, id){
        return id.length >= 8 && t.sessions.some(s => s.length >= 8 && (s.startsWith(id) || id.startsWith(s)));
      },
      threadMark(t){
        return window.RepoSessionsCache?.statusMark?.({ status: 'open', waits_on: t.waitsOn }) || null;
      },
      threadHref(t){
        return !t.href ? '' : t.href.startsWith('pages/') ? SITE + t.href : t.href;
      },
      // Each standing session's usage extract in the registry
      // (sessions/usage/YYYY/MM/<day>-<short>.json, which the Stop hook
      // rewrites after every turn): context_now and the compactions list.
      standingUsage: {},
      standingUse(r){ return this.standingUsage[r.row?.id] || null; },
      async loadStandingUsage(due){
        const { unread } = await window.GH.readEach(due, async ({ id, day }) => {
          const path = 'sessions/usage/' + day.slice(0, 4) + '/' + day.slice(5, 7) + '/' + day + '-' + id + '.json';
          const file = await window.GH.found(this.regGH().get(path));
          if (!file) return;
          const u = JSON.parse(file.text), cs = Array.isArray(u.compactions) ? u.compactions : [], c = cs[cs.length - 1];
          // The summary's id is the store's name for it: the record name
          // and the compaction's UTC time, as compactions.js parses it.
          const stamp = c?.at ? c.at.replace(/\.\d+Z$/, 'Z').replace(/[-:]/g, '') : '';
          this.standingUsage = { ...this.standingUsage, [id]: {
            context: Number(u.context_now) || 0, at: u.last_step_at || '',
            count: cs.length,
            last: c ? { at: c.at, before: c.context_before || 0, id: day + '-' + id + '-' + stamp } : null } };
        }, { where: WHERE, what: 'usage extract of session', id: (r) => r.id });
        return unread.map(u => 'use:' + u.id);
      },
      prHref(b){ return window.RepoAddress?.github?.pull(b.repo, b.pr.number) || ''; },
    };
  },
  seats() {
    return {
      standing: `
            <!-- ── The standing sessions, at the head of the Sessions list ──
                 Two groups of rows (standingRows): the Programs, one row per
                 program declaring a session, and the Other standing sessions,
                 declared beside them under the key standing. Each row: the mark
                 and name, its last closing state in that state's own words, last
                 activity, and under them the sentence the session closed on, with
                 how many of its workthreads wait on the owner. The disclosure
                 holds context now, compactions, PRs, the workthreads' next steps
                 and the open topics. Everything else follows under Other, grouped
                 by the standing session that started it. Not under an address
                 list (&list=), where the address named the rows to draw. -->
            <div x-show="authed && sessionTab === 'list' && (!sessionsReadError || allSessionRows.length) && !strips.sessions && activeSessionScope !== 'list' && standingRows.length"
                 class="flex flex-col gap-4 mb-4" data-standing-sessions
                 x-effect="tab === 'sessions' && sessionTab === 'list' && authed && standingRows.length && loadStanding()">
              <template x-for="grp in standingGroups" :key="grp.key">
                <section class="flex flex-col min-w-0" data-pattern="list" data-part="list" :data-standing-group="grp.key">
                  <h3 class="px-2 pb-1 text-sm font-semibold uppercase tracking-wide text-base-content/50" x-text="grp.label"></h3>
                  <template x-for="r in grp.rows" :key="r.p.key">
                    <div x-data="{ open: false, topics: false }" class="flex flex-col gap-1 px-2 py-2 border-b border-base-200 min-w-0"
                         data-part="item" data-standing-row :data-standing-program="r.p.name" :data-status="r.status.ask">
                      <div class="flex items-center gap-2.5 min-w-0">
                        <template x-if="standingIconSrc(r.p)"><img :src="standingIconSrc(r.p)" alt="" class="size-7 shrink-0"></template>
                        <span x-show="!standingIconSrc(r.p)" class="w-7 shrink-0 text-center text-xl leading-none" x-text="r.p.emoji || '•'"></span>
                        <button type="button" @click="r.row ? openSessionDetail(r.row) : window.open(r.url, '_blank', 'noopener')"
                                class="min-w-0 sm:shrink-0 sm:w-60 truncate text-left text-base font-semibold hover:text-primary" data-part="title"
                                :data-title-tip="r.row ? 'Open the session' : 'No record of this session yet; opens it on claude.ai'" x-text="r.name"></button>
                        <span class="shrink-0 sm:w-44"><span x-show="r.status.mark || r.status.label" class="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-sm"
                              :class="r.status.owner ? 'bg-primary/10 text-primary font-medium' : r.status.ask === 'working' ? 'bg-base-200 text-base-content/70' : 'text-base-content/50'"
                              :data-title-tip="r.status.note" data-part="meta">
                          <span x-show="r.status.mark" class="leading-none" x-text="r.status.mark"></span><span x-show="r.status.label" x-text="r.status.label"></span></span></span>
                        <!-- A row that asks something is dated by the ask, any other by its last activity. -->
                        <span x-show="r.at" class="ml-auto sm:ml-0 shrink-0 font-mono text-sm" :class="r.asked ? 'text-primary' : 'text-base-content/70'" data-standing-age
                              :data-title-tip="(r.asked ? 'Asked ' + whenAgo(r.asked) + '. ' : '') + 'Last activity ' + whenAgo(r.at)" x-text="window.GH.agoShort(r.asked || r.at)"></span>
                        <a :href="r.url" target="_blank" rel="noopener" data-title-tip="Open on claude.ai" aria-label="Open on claude.ai"
                           class="shrink-0 inline-flex items-center text-base-content/50 hover:text-primary sm:ml-auto" :class="r.at ? '' : 'ml-auto'"><i class="ph ph-arrow-square-out text-base"></i></a>
                      </div>
                      <!-- The sentence the session closed on, then who its threads
                           wait on, the sessions it started and the disclosure. -->
                      <div class="pl-9.5 flex flex-wrap sm:flex-nowrap items-center justify-end gap-x-3 gap-y-1 text-sm text-base-content/55 min-w-0" data-part="meta">
                        <span x-show="r.status.line" class="min-w-0 basis-full sm:basis-0 sm:grow" data-standing-line
                              :class="[r.status.owner ? 'text-base-content/80' : '', open ? '' : 'line-clamp-2 sm:line-clamp-1']" :data-title-tip="r.status.line" x-text="r.status.line"></span>
                        <span x-show="!r.n && !sessionsLoading" class="min-w-0 flex-1 text-base-content/50">No record of this session yet</span>
                        <button x-show="r.workers" type="button" @click="openStandingGroup(r.p)" data-standing-workers
                                class="shrink-0 inline-flex items-center gap-1 hover:text-primary"
                                :data-title-tip="'Show the sessions ' + r.p.label + ' started, of the ' + allSessionRows.length + ' most recently active, under Other'">
                          <i class="ph ph-robot text-base text-base-content/40"></i><span x-text="r.workers"></span><span class="hidden sm:inline" x-text="r.workers === 1 ? 'session' : 'sessions'"></span></button>
                        <button x-show="r.n && (r.threads || r.open.length || r.prs.length || standingUse(r))" type="button" @click="open = !open" :aria-expanded="String(open)" :aria-label="'More on ' + r.name"
                                class="shrink-0 inline-flex items-center justify-end gap-1 cursor-pointer text-base-content/70 hover:text-primary pointer-coarse:min-h-10 pointer-coarse:min-w-10" data-standing-disclosure
                                :data-title-tip="r.unlisted ? 'The workthreads list names this session in no open workthread, so its open topics show instead' : (r.onOwner ? r.onOwner + ' of its ' + window.plural((r.threads || r.open).length, r.threads ? 'open thread' : 'open topic') + ' wait on you. ' : '') + 'Workthreads, PRs, context and compactions'">
                          <!-- One phrase, "3 of 4 threads", the owner's part in the owner's hue. -->
                          <template x-if="r.threads || r.open.length"><span class="inline-flex items-center gap-1 tabular-nums">
                            <i x-show="!r.onOwner" class="ph text-base text-base-content/40" :class="r.threads ? 'ph-list-checks' : 'ph-tag'"></i>
                            <span x-show="r.onOwner" class="inline-flex items-center gap-1 font-medium text-primary" data-standing-on-owner>
                              <i class="ph text-base" :class="r.waits.find(w => w.w === 'owner')?.mark?.icon || 'ph-user-circle'" aria-label="Waiting on you"></i><span x-text="r.onOwner"></span></span>
                            <span x-text="(r.onOwner ? 'of ' : '') + (r.threads || r.open).length"></span><span class="hidden sm:inline" x-text="(r.threads ? 'thread' : 'topic') + ((r.threads || r.open).length === 1 ? '' : 's')"></span></span></template>
                          <template x-if="r.prs.length"><span class="inline-flex items-center gap-1 ml-1.5"><i class="ph ph-git-pull-request text-base text-base-content/40"></i><span x-text="r.prs.length + ' open'"></span></span></template>
                          <span x-show="!(r.threads || r.open.length || r.prs.length)">More</span>
                          <i class="ph text-sm" :class="open ? 'ph-caret-up' : 'ph-caret-down'"></i></button>
                      </div>
                      <template x-if="open">
                        <div class="pl-9.5 min-w-0 flex flex-col gap-1 text-sm" data-part="links">
                          <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-base-content/70">
                            <button x-show="r.row" type="button" @click="openSessionDetail(r.row)" class="font-mono hover:text-primary"
                                    data-title-tip="Open the session" x-text="r.row?.id || ''"></button>
                            <span x-show="r.p.scope" class="text-base-content/50" x-text="r.p.scope"></span>
                            <button x-show="!r.p.other" type="button" @click="window.__app?.goProgram?.(r.p.name)" class="hover:text-primary">Program</button>
                            <template x-if="standingUse(r)">
                              <span class="contents">
                                <span class="inline-flex items-center gap-1" data-standing-context
                                      :data-title-tip="'Context now: ' + standingUse(r).context.toLocaleString() + ' tokens, at the last step ' + window.GH.ago(standingUse(r).at)">
                                  <i class="ph ph-stack text-base text-base-content/40"></i><span x-text="Math.round(standingUse(r).context / 1000) + 'k'"></span></span>
                                <a x-show="standingUse(r).last" :href="'?view=sessions&tab=compactions&item=' + encodeURIComponent(standingUse(r).last?.id || '')" data-standing-compactions
                                   @click="if (!$event.metaKey && !$event.ctrlKey && !$event.shiftKey) { $event.preventDefault(); window.__app?.goCompactions?.({ item: standingUse(r).last.id }) }"
                                   :data-title-tip="'Open the last compaction summary, ' + Math.round((standingUse(r).last?.before || 0) / 1000) + 'k before'"
                                   class="inline-flex items-center gap-1 hover:text-primary">
                                  <i class="ph ph-arrows-in-line-vertical text-base text-base-content/40"></i>
                                  <span x-text="window.plural(standingUse(r).count, 'compaction') + ', last ' + window.GH.agoShort(standingUse(r).last?.at)"></span></a>
                              </span>
                            </template>
                            <template x-for="w in r.waits.filter(w => w.w !== 'owner')" :key="w.w">
                              <span class="inline-flex items-center gap-1" :data-title-tip="w.mark?.tip">
                                <i class="ph text-base" :class="[w.mark?.icon, 'text-base-content/40']"></i><span x-text="w.n"></span></span>
                            </template>
                          </div>
                          <template x-for="b in r.prs" :key="b.repo + '#' + b.pr.number">
                            <a :href="prHref(b)" target="_blank" rel="noopener" class="flex items-baseline gap-2 min-w-0 hover:text-primary">
                              <i class="ph ph-git-pull-request shrink-0 self-center text-base text-base-content/40"></i>
                              <span class="shrink-0 font-mono text-base-content/50" x-text="b.repo.split('/').pop() + ' #' + b.pr.number"></span>
                              <span class="min-w-0 truncate" x-text="b.pr.title || b.name"></span>
                              <span x-show="b.pr.draft" class="badge badge-sm badge-ghost">draft</span></a>
                          </template>
                          <template x-for="t in (r.threads || [])" :key="t.id">
                            <div class="flex flex-col gap-0.5 min-w-0" data-standing-thread :data-state="t.state || null">
                              <div class="flex items-baseline gap-2 min-w-0">
                                <i class="ph shrink-0 self-center text-base" :class="[threadMark(t)?.icon, t.waitsOn === 'owner' ? 'text-primary' : 'text-base-content/40']"
                                   :aria-label="threadMark(t)?.tip" :data-title-tip="threadMark(t)?.tip + (t.waiting ? ': ' + t.waiting : '')"></i>
                                <a x-show="threadHref(t)" :href="threadHref(t)" target="_blank" rel="noopener" class="min-w-0 font-medium hover:text-primary" x-text="t.title"></a>
                                <span x-show="!threadHref(t)" class="min-w-0 font-medium" x-text="t.title"></span>
                                <span class="badge badge-sm badge-ghost shrink-0" x-text="t.state"></span>
                              </div>
                              <div x-show="t.next" class="flex items-start gap-1.5 pl-6 text-base-content/60 min-w-0">
                                <i class="ph ph-arrow-bend-down-right shrink-0 self-center text-sm" aria-label="Next"></i>
                                <span class="min-w-0 line-clamp-2" x-text="t.next"></span>
                              </div>
                            </div>
                          </template>
                          <button x-show="r.threads && r.open.length" type="button" @click="topics = !topics" :aria-expanded="String(topics)"
                                  class="self-start inline-flex items-center gap-1 text-base-content/60 hover:text-primary" data-standing-topics>
                            <span x-text="window.plural(r.open.length, 'open topic')"></span>
                            <i class="ph text-xs text-base-content/40" :class="topics ? 'ph-caret-up' : 'ph-caret-down'"></i></button>
                          <template x-for="t in ((!r.threads || topics) ? r.open : [])" :key="t.topic">
                            <div class="flex items-baseline gap-2 min-w-0">
                              <i class="ph shrink-0 self-center text-base" :class="[topicMark({ status: t })?.icon, t.waits_on === 'owner' ? 'text-primary' : 'text-base-content/40']"
                                 :aria-label="topicMark({ status: t })?.tip"></i>
                              <span class="min-w-0" x-text="t.topic"
                                    :data-title-tip="topicTip(r.row?.id, t.topic).text" :data-title-tip-lead="topicTip(r.row?.id, t.topic).lead" :data-title-tip-lead-icon="topicTip(r.row?.id, t.topic).icon"></span>
                              <span x-show="t.waiting" class="min-w-0 truncate text-base-content/50" x-text="t.waiting"></span>
                            </div>
                          </template>
                        </div>
                      </template>
                    </div>
                  </template>
                </section>
              </template>
            </div>`,
    };
  },
};
