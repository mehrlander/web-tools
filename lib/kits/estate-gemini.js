// kits/estate-gemini.js: Sessions' Gemini tab (window.EstateGemini): the summaries Gemini
// wrote last, the same topics by area and by topic, and how far it is behind.
//
// A part of the estate (alpineComponents/estate.js, ESTATE_PARTS, which says when it
// opens): its members become the estate's own, so `this` is the estate.
window.EstateGemini = {
  members({ GEMINI_ORDERS, IN_JOB, SITE, WHERE, panelTip, viewJob }) {
    // The Gemini tab's health badge, which its panel-tip is anchored to; kept
    // out of Alpine's reactive state for the reason branchTipEl is.
    let geminiTipEl = null;
    let topicWebMemo = null;
    return {
      // The Topics tab's selection: an area or a draft Budget DRS sub-area,
      // a kind, the list on the right, and how much of that list shows.
      topicWebArea: '', topicWebKind: '', topicWebMode: 'topics', topicWebShown: 40,
      // ── The Gemini tab ───────────────────────────────────────────────────
      // Its ordering, held by the shell as &order= (Latest is silent).
      setGeminiOrder(k){
        this.geminiOrder = GEMINI_ORDERS.includes(k) ? k : 'latest';
        window.__app?.goSessionOrder?.(this.geminiOrder);
      },
      // Latest and the health badge, from the registry's background branch,
      // where the Gemini daemon commits each session's companion as
      // "topics: <day>-<short> [(+N more)] via Gemini daemon"
      // (kits/watch-feed.js topicNames). The newest GEMINI_ROWS companions,
      // each as WatchFeed.session shapes it, newest summary first. Three
      // commit lists give the health (WatchFeed.geminiHealth): the topic
      // writes, the daemon's commits of any kind, and the session records
      // committed to main since the last topic write. At most once a minute.
      GEMINI_ROWS: 20,
      gemini: { rows: [], left: null, loading: false, error: '', at: 0, health: null },
      async loadGemini(force, job){
        const g = this.gemini;
        if (g.loading || (!force && g.at && Date.now() - g.at < 60000)) return;
        if (job !== IN_JOB) return viewJob(undefined, 'topic summaries', force ? 'tap' : 'arrival', () => this.loadGemini(force, IN_JOB));
        g.loading = true;
        try {
          if (!window.WatchFeed) await window.gh.load('kits/watch-feed.js');
          const W = window.WatchFeed, GH = window.GH, opts = force ? GH.FRESH : {};
          const bg = this.regGH('background'), main = this.regGH('main');
          const [topicCommits, daemon] = await Promise.all([
            bg.req('commits?sha=background&path=sessions/topics&per_page=50', opts),
            GH.readEach(['daemon commits'], () => bg.req('commits?sha=background&per_page=30', opts), { where: WHERE, what: 'list of' }),
          ]);
          const { names, partial } = W.topicNames(topicCommits, { cap: this.GEMINI_ROWS });
          // A "+N more" commit names one companion; its file list names the rest.
          const floor = names[names.length - 1]?.at || '';
          const more = await GH.readEach(partial.filter(p => p.at >= floor).slice(0, 3), async p => {
            for (const path of W.pathsIn((await bg.req('commits/' + p.sha))?.files)) {
              const name = path.split('/').pop().replace(/\.json$/, '');
              if (!names.some(n => n.name === name)) names.push({ name, short: W.shortOf(name), path, at: p.at });
            }
          }, { where: WHERE, what: 'topic commit', id: p => p.sha.slice(0, 7) });
          names.sort((a, b) => (b.at || '').localeCompare(a.at || ''));
          const docs = await GH.readEach(names.slice(0, this.GEMINI_ROWS), async n =>
            W.session(JSON.parse((await bg.get(n.path)).text), { at: n.at }), { where: WHERE, what: 'topic summary', id: n => n.name });
          // By the last turn each summary read, not by when it was written: one
          // batch of writes gives every row the same age.
          g.rows = docs.got.sort((a, b) => this.geminiAt(b).localeCompare(this.geminiAt(a)));
          g.left = GH.leftOut([...more.unread, ...docs.unread], 'topic file');
          const topics = W.lastTopicWrite(topicCommits);
          const now = Date.now(), years = [...new Set([now, now - 2 * 864e5].map(t => new Date(t).getUTCFullYear()))];
          const since = topics ? '&since=' + encodeURIComponent(topics) : '&since=' + new Date(now - 2 * 864e5).toISOString();
          const records = await GH.readEach(years, y =>
            main.req('commits?sha=main&path=sessions/' + y + '&per_page=100' + since, opts), { where: WHERE, what: 'list of session commits of' });
          // Grey, not green, where a list it is worked out from did not read.
          g.health = daemon.unread.length || records.unread.length ? null
            : W.geminiHealth({ topics, records: records.got.flat().map(c => c?.commit?.committer?.date || '').filter(Boolean),
                               alive: W.daemonCommit(daemon.got[0]), now });
          g.error = '';
        } catch (e) {
          g.why = 'Could not read the topic summaries: ' + window.GH.why(e);
          return { error: g.error = 'Topic summaries not read' + (e?.status ? ' (' + e.status + ')' : '') };
        } finally { g.at = Date.now(); g.loading = false; }   // a failure waits out the minute too
      },
      // The badge's label: how long ago Gemini last wrote session topics.
      get geminiBadge(){
        const h = this.gemini.health;
        if (!h) return this.gemini.loading ? '…' : '–';
        return window.GH.ago(h.last) || 'none';
      },
      // ── The health panel-tip ─────────────────────────────────────────────
      // The house contract, as the branch panel-tip keeps it: hover opens
      // where the pointer is fine, a click pins or unpins, and PanelTip.wire
      // closes it on Escape, a scroll and a press outside, the badge excepted.
      async openGeminiTip(el, pinned){
        const P = await panelTip(), tip = this.$refs.geminiTip;
        if (!P || !tip) return;
        this._geminiWire ||= P.wire(tip, { onClose: () => this.closeGeminiTip(), stale: 'geometry',
          except: ['[data-at="gemini-health"]'], label: 'Gemini health' });
        geminiTipEl = el;
        this.geminiTip = { pinned, x: -9999, y: -9999, w: 0, mh: 0 };
        this.$nextTick(() => {
          if (!this.geminiTip || !geminiTipEl?.isConnected) return;
          const p = P.place(geminiTipEl, tip, { width: 340, gutter: 8, edge: 10, gap: 4 });
          Object.assign(this.geminiTip, { x: p.left, y: p.top, w: p.width, mh: p.maxHeight });
        });
      },
      toggleGeminiTip(el){
        clearTimeout(this._geminiTipT);
        if (this.geminiTip?.pinned) return this.closeGeminiTip();
        this.openGeminiTip(el, true);
      },
      hoverGeminiTip(el){
        const shell = window.__app;
        if (!shell?.finePointer || this.geminiTip) return;
        clearTimeout(this._geminiTipT);
        this._geminiTipT = setTimeout(() => this.openGeminiTip(el, false), shell.HOVER_OPEN_MS);
      },
      leaveGeminiTip(ev){
        clearTimeout(this._geminiTipT);
        if (!this.geminiTip || this.geminiTip.pinned) return;
        if (ev?.relatedTarget?.closest?.('[data-gemini-tip], [data-at="gemini-health"]')) return;
        this._geminiTipT = setTimeout(() => this.closeGeminiTip(), window.__app.HOVER_CLOSE_MS);
      },
      closeGeminiTip(){ clearTimeout(this._geminiTipT); this.geminiTip = null; geminiTipEl = null; },
      geminiAt(s){ return s.headlines[0]?.at || s.at || ''; },
      // The session's index row, for its own title and its repos; a session
      // past the index's reach keeps Gemini's title and draws no mark.
      geminiRow(s){ return this.allSessionRows.find(r => r.id === s.short) || null; },
      geminiTitle(s){ return this.sessionLabel(this.geminiRow(s)) || s.title || 'Untitled session'; },
      geminiRepos(s){
        return [...new Set((this.geminiRow(s)?.repos || []).map(x => this.sessionRepoName(x)).filter(Boolean))].slice(0, 4);
      },
      // What an open topic waits on the owner for, '' where nothing does. An
      // ask to merge or review a pull request is dropped once every pull
      // request the summary names is merged or closed in the PR index: the
      // summary keeps the ask as it stood when it was written.
      geminiOwnerWait(s){
        const settled = s.prs.length > 0 && s.prs.every(k => this.prSettled(k));
        const mine = s.waiting.filter(x => x.waitsOn === 'owner'
          && !(settled && /\b(merge|pull request|PR)\b/i.test(x.waiting)));
        if (!mine.length) return '';
        const w = mine.find(x => x.waiting);
        return w ? (w.topic ? w.topic + ': ' : '') + w.waiting : 'Waits on you';
      },
      // Whether the PR index holds a pull request, named as web-tools#997, as
      // merged or closed. One it does not hold is not settled.
      prSettled(key){
        const [short, n] = String(key).split('#');
        const full = Object.keys(this.activity || {}).find(k => this.repoShort(k) === short), e = full && this.activity[full];
        if (!e || (e.openPRs || []).some(p => p.number === +n)) return false;
        return ['merged', 'closed'].includes((e.branchPRs || []).find(p => p.number === +n)?.state);
      },
      // A row opens its session at the latest headline's turn
      // (WatchFeed.turnPage), in the app's page area where the app routes it.
      geminiHref(s){
        const rel = window.WatchFeed?.turnPage(s.short, s.headlines[0]?.turn) || '';
        return rel ? SITE + rel : '';
      },
      geminiGo(ev, s){
        if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey || ev.button) return;
        const app = window.__app, href = this.geminiHref(s);
        let route = null;
        try { route = app?.linkRoute?.(href, 'drop') || null; } catch {}
        if (!route || (route.kind === 'app' && !route.here) || typeof app.openLinkRoute !== 'function') return;
        ev.preventDefault();
        app.openLinkRoute(route);
      },
      // Open an area from the Areas tab: the list, narrowed to it. The
      // filter takes an area or a topic's name (RepoSessionsCache.carriesTopic).
      // A topic opens the Table narrowed to it, since the Cards list does not
      // narrow by topic.
      openSessionTopic(t){ this.setSessionTopic(t); this.setSessionTab('table'); },
      // An area's topics by kind, in the order the kinds are defined.
      areaKinds(a){
        const words = { new: 'new', improve: 'improved', fix: 'fixed', explore: 'explored' };
        const parts = ['new', 'improve', 'fix', 'explore']
          .filter(k => a.kinds[k]).map(k => a.kinds[k] + ' ' + words[k]);
        return window.plural(a.topics, 'topic') + (parts.length ? ': ' + parts.join(', ') : '');
      },
      // The Areas tab: every area in the current scope and query, ignoring
      // the topic filter itself, which would otherwise leave one row.
      get sessionTopicRows(){
        const count = window.RepoSessionsCache?.areaCounts;
        if (!count) return [];
        const scope = this.activeSessionScope;
        return count(this.textQueriedSessions.filter(r => this.inSessionScope(r, scope)));
      },
      // How far the follow-up reaches, stated on the tab because a topic list
      // over 6 of 500 sessions reads very differently from one over all of them.
      get sessionTopicCoverage(){
        const all = this.allSessionRows;
        return { have: all.filter(r => (r.topicAgenda || []).some(s => s.area)).length, of: all.length };
      },
      // ── The Topics tab ────────────────────────────────────────────────────
      // Every topic of every session in the scope and query (the topic filter
      // aside, as on Areas), one item per topic of a session, from the kit's
      // topicItems. Built once per row set and scope: the threads join runs
      // over every item, so the selection below filters it rather than
      // rebuilding it.
      get topicWeb(){
        const kit = window.RepoSessionsCache;
        if (!kit?.topicItems) return null;
        const scope = this.activeSessionScope, rows = this.textQueriedSessions;
        const key = scope + '|' + (scope === 'list' ? this.sessionListIds.join(',') : '');
        const raw = Alpine.raw(rows);
        if (topicWebMemo && topicWebMemo.rows === raw && topicWebMemo.key === key) return topicWebMemo.v;
        const items = kit.topicItems(rows.filter(r => this.inSessionScope(r, scope)));
        const v = { items, grid: kit.topicAreaMonths(items), threads: kit.topicThreads(items),
                    names: kit.recurringTopics(items), inquiries: kit.topicInquiries(items) };
        topicWebMemo = { rows: raw, key, v };
        return v;
      },
      // The grid's rows: each area, with Budget DRS followed by its draft
      // sub-areas. `parent` names an area's own row for a sub-area, and `kin`
      // the sub-areas of an area, so picking one leaves its family lit.
      get topicWebGridRows(){
        const out = [];
        for (const a of this.topicWeb?.grid.areas || []) {
          const kin = (a.subs || []).map(x => x.area);
          out.push({ ...a, sub: false, parent: a.area, kin });
          for (const x of a.subs || []) out.push({ ...x, sub: true, parent: a.area, kin: [a.area, ...kin] });
        }
        return out;
      },
      // Whether an item is in the picked area (or draft sub-area) and kind.
      topicWebPicked(i){
        const a = this.topicWebArea, k = this.topicWebKind;
        return (!a || i.area === a || i.sub === a || (a === 'No area' && !i.area)) && (!k || i.kind === k);
      },
      // The four kinds as pills, counted within the picked area.
      get topicWebKinds(){
        const w = this.topicWeb, a = this.topicWebArea, n = { '': 0 };
        for (const i of w?.items || []) {
          if (a && i.area !== a && i.sub !== a && !(a === 'No area' && !i.area)) continue;
          n[''] += 1;
          if (i.kind) n[i.kind] = (n[i.kind] || 0) + 1;
        }
        return this.TOPIC_KINDS.map(k => ({ ...k, n: n[k.key] || 0 }));
      },
      TOPIC_KINDS: [
        { key: '',        label: 'All',      icon: 'ph-hash' },
        { key: 'new',     label: 'New',      icon: 'ph-plus-circle' },
        { key: 'improve', label: 'Improved', icon: 'ph-arrow-circle-up' },
        { key: 'fix',     label: 'Fixed',    icon: 'ph-wrench' },
        { key: 'explore', label: 'Explored', icon: 'ph-binoculars' },
      ],
      topicKindIcon(k){ return (this.TOPIC_KINDS.find(x => x.key === k) || this.TOPIC_KINDS[0]).icon; },
      // The right-hand lists, each narrowed to groups that hold a picked
      // item. A thread, a recurring name or an inquiry keeps all its items,
      // so a thread that leaves the picked area still shows where it went.
      get topicWebLists(){
        const w = this.topicWeb;
        if (!w) return { topics: [], threads: [], names: [], inquiries: [] };
        const all = !this.topicWebArea && !this.topicWebKind;
        const keep = (g) => all || g.items.some(i => this.topicWebPicked(i));
        return { topics: all ? w.items : w.items.filter(i => this.topicWebPicked(i)),
                 threads: w.threads.filter(keep), names: w.names.filter(keep), inquiries: w.inquiries.filter(keep) };
      },
      get topicWebModes(){
        const l = this.topicWebLists;
        return [
          { key: 'topics',    label: 'Topics',    icon: 'ph-list-bullets', n: l.topics.length,
            note: 'Each topic of each session, newest first' },
          { key: 'threads',   label: 'Threads',   icon: 'ph-git-pull-request', n: l.threads.length,
            note: 'Topics of different sessions joined by a pull request they share, directly or through another topic' },
          { key: 'names',     label: 'Recurring', icon: 'ph-repeat', n: l.names.length,
            note: 'One topic name, the same but for case, in two or more sessions' },
          { key: 'inquiries', label: 'Inquiries', icon: 'ph-seal-question', n: l.inquiries.length,
            note: 'Each inquiry record and the topics of the sessions that addressed it' },
        ];
      },
      pickTopicWebArea(a){ this.topicWebArea = this.topicWebArea === a ? '' : a; this.topicWebShown = 40; },
      pickTopicWebKind(k){ this.topicWebKind = k; this.topicWebShown = 40; },
      pickTopicWebMode(m){ this.topicWebMode = m; this.topicWebShown = 40; },
      // A heat cell: the share of the largest cell, on a square-root scale so
      // a month of 3 still shows beside a month of 200.
      // A row outside the picked area's family is drawn faint, by its color
      // and not by opacity, which Chromium misdraws over these mixed colors.
      topicCellStyle(n, max, dim){
        if (!n || !max) return '';
        const pct = Math.round((dim ? 6 : 12) + (dim ? 18 : 70) * Math.sqrt(n / max));
        return 'background: color-mix(in oklab, var(--color-primary) ' + pct + '%, transparent)';
      },
      topicCellInk(n, max, dim){ return !dim && max && n / max > 0.3 ? 'text-primary-content' : (dim ? 'text-base-content/40' : 'text-base-content/70'); },
      topicRowDim(r){
        const a = this.topicWebArea;
        return !!a && a !== r.area && a !== r.parent && !r.kin.includes(a);
      },
      topicMonthLabel(m){
        const [y, mm] = String(m).split('-');
        return ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+mm - 1] || m;
      },
      // An item opens its session at the topic, as a topic on a list card does.
      openTopicItem(i){
        const row = this.allSessionRows.find(r => r.id === i.sid);
        if (row) this.openSessionAtTopic(row, i.topic);
      },
      topicPrHref(p){
        const [repo, n] = String(p).split('#');
        const full = repo.includes('/') ? repo : 'mehrlander/' + repo;
        return window.RepoAddress?.github.pull(full, n) || '';
      },
      topicInquiryHref(id){ return SITE + 'pages/inquiry.html#id=' + encodeURIComponent(id); },
      // An area heading: the closed list's author is not recorded; the
      // daemon assigns each topic one of its rows.
      areaTip(){
        const t = window.AuthoredTip.tip('topic-area', { what: 'area', source: 'sessions/tools/topic-areas.csv' });
        return { ...t, text: t.text + ' · assigned to each topic by the Gemini daemon' };
      },
    };
  },
  seats({ estatePill }) {
    // One topic of one session on the Topics tab's lists, where `i` is an
    // item of RepoSessionsCache.topicItems: its kind, its name (opening the
    // session at it), its day, and its area and pull requests as labels.
    const topicItemRow = `
      <div class="flex items-baseline gap-2 min-w-0 py-1">
        <i class="ph text-base-content/50 shrink-0 self-center" :class="topicKindIcon(i.kind)"
           :data-title-tip="(TOPIC_KINDS.find(k => k.key === i.kind) || {}).label || 'No kind'"></i>
        <button @click="openTopicItem(i)" class="min-w-0 truncate text-left cursor-pointer hover:text-primary"
                :data-title-tip="i.title" data-title-tip-lead="Session" x-text="i.topic"></button>
        <span class="ml-auto flex items-baseline gap-2 shrink-0">
          <template x-for="p in i.prs.slice(0, 3)" :key="p">
            <a :href="topicPrHref(p)" target="_blank" rel="noopener" class="font-mono text-xs text-base-content/50 hover:text-primary cursor-pointer" x-text="p"></a>
          </template>
          <span x-show="i.prs.length > 3" class="font-mono text-xs text-base-content/40" x-text="'+' + (i.prs.length - 3)"></span>
          <span class="text-xs text-base-content/40 max-sm:hidden" x-text="i.sub || i.area || ''"></span>
          <span class="font-mono text-xs text-base-content/40 tabular-nums" x-text="i.day"></span>
        </span>
      </div>`;
    return {
      geminiControls: `
              <!-- The Gemini tab's ordering switch (&order=): Latest, By area
                   (the Areas list) and By topic (the Topics map), over the
                   same summaries. An address naming Areas or Topics as a tab of
                   its own opens these orderings (app/index.html
                   sessionTopicsRedirect). -->
              <div x-show="sessionTab === 'gemini'" class="relative flex flex-nowrap min-w-0 max-w-full overflow-x-auto [scrollbar-width:thin] items-center gap-0.5 rounded-lg bg-base-200/40 p-0.5 w-fit" role="radiogroup" aria-label="Order" data-at="gemini-order">
                <template x-for="v in [
                    { key: 'latest', label: 'Latest', icon: 'ph-clock', note: 'The sessions Gemini summarized most recently, each with its latest turn headline' },
                    { key: 'area',   label: 'By area', icon: 'ph-squares-four', note: 'The sessions and topics in each area' },
                    { key: 'topic',  label: 'By topic', icon: 'ph-hash', note: 'Every topic by area and month, with the threads, recurring names and inquiries that join them' },
                  ]" :key="v.key">
                  <button role="radio" @click="setGeminiOrder(v.key)" :data-at="'gemini-order-' + v.key" :data-title-tip="v.note" :data-title-tip-lead="v.label"
                          :aria-checked="geminiOrder === v.key" :aria-label="v.label"
                          class="shrink-0 whitespace-nowrap flex items-center gap-1.5 px-2.5 py-1 rounded-md text-sm font-medium transition-colors"
                          :class="geminiOrder === v.key ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/50 hover:text-base-content'">
                    <i class="ph text-base" :class="v.icon"></i><span :class="geminiOrder !== v.key && 'max-sm:hidden'" x-text="v.label"></span></button>
                </template>
              </div>
              <!-- The Gemini tab's health badge: how long ago Gemini last
                   wrote session topics, green while current and amber once
                   session records have waited past the hour the session-start
                   hook allows (WatchFeed.geminiHealth). Its panel-tip holds
                   the times and counts. -->
              <button x-show="sessionTab === 'gemini' && !(geminiOrder === 'latest' && gemini.error && !gemini.health && !gemini.loading)" type="button" data-at="gemini-health"
                      @click="toggleGeminiTip($el)" @mouseenter="hoverGeminiTip($el)" @mouseleave="leaveGeminiTip($event)"
                      :aria-label="'Gemini topic writes: ' + geminiBadge" :aria-expanded="geminiTip ? 'true' : 'false'"
                      class="ml-auto flex flex-none items-center gap-1.5 rounded-full bg-base-200/60 px-2.5 py-1 text-sm font-medium text-base-content/70 cursor-pointer hover:text-primary">
                <span class="size-2 shrink-0 rounded-full" :class="gemini.health ? (gemini.health.behind ? 'bg-warning' : 'bg-success') : 'bg-base-content/30'"></span>
                <i class="ph ph-sparkle text-base"></i>
                <span class="font-mono tabular-nums" x-text="geminiBadge"></span>
                <span x-show="gemini.health?.waiting" class="tabular-nums text-base-content/50" data-at="gemini-unread" x-text="gemini.health?.waiting + ' newer'"></span>
              </button>
              <button x-show="sessionTab === 'gemini' && geminiOrder === 'latest'" type="button" data-at="gemini-reread"
                      @click="loadGemini(true)" :disabled="!!gemini.loading" aria-label="Read the summaries again" data-title-tip="Read the summaries again"
                      class="btn btn-sm btn-ghost btn-square"><i class="ph ph-arrow-clockwise text-lg" :class="gemini.loading && 'animate-spin'"></i></button>`,
      gemini: `
            <!-- ── Gemini ───────────────────────────────────────────────────
                 Gemini's session-topic summaries in one place, in one of
                 three orderings (geminiOrder): Latest is drawn here, from the newest
                 companions on the registry's background branch (loadGemini);
                 By area and By topic are the Areas and Topics blocks below,
                 shown through sessionPane rather than copied. -->
            <div x-show="authed && sessionTab === 'gemini'" class="flex flex-col gap-3 min-w-0 mb-3" data-pattern="list" data-at="gemini"
                 x-effect="tab === 'sessions' && sessionTab === 'gemini' && authed && loadGemini()">
              <div x-show="geminiOrder === 'latest'" class="flex flex-col min-w-0" data-at="gemini-latest">
                <p x-show="gemini.error" class="text-base text-error"><span x-text="gemini.error" :data-title-tip="gemini.why || null"></span></p>
                <p x-show="gemini.left" class="text-sm text-error" x-text="gemini.left?.text" :data-title-tip="gemini.left?.tip || null"></p>
                <p x-show="!gemini.error && gemini.loading && !gemini.rows.length" class="text-base text-base-content/50">Reading the topic summaries…</p>
                <ul class="flex flex-col divide-y divide-[var(--color-base-200)]" role="list" aria-label="Latest summaries">
                  <template x-for="s in gemini.rows" :key="s.short">
                    <li class="min-w-0" data-at="gemini-summary">
                      <a :href="geminiHref(s)" @click="geminiGo($event, s)"
                         class="flex items-start gap-3 py-2 min-w-0 hover:text-primary transition-colors">
                        <span class="flex-1 min-w-0 flex flex-col gap-0.5">
                          <span class="text-base font-semibold line-clamp-1" x-text="geminiTitle(s)"></span>
                          <span x-show="s.headlines.length" class="text-base text-base-content/70 line-clamp-2" x-text="s.headlines[0] ? s.headlines[0].headline : ''"></span>
                          <span x-show="geminiOwnerWait(s)" class="flex items-start gap-1.5 text-sm min-w-0">
                            <i class="ph ph-hand-pointing text-base text-warning shrink-0" aria-label="Waits on the owner"></i>
                            <span class="min-w-0 line-clamp-1" x-text="geminiOwnerWait(s)"></span>
                          </span>
                        </span>
                        <span class="flex shrink-0 items-center gap-2">
                          <span class="hidden sm:flex items-center gap-1" data-at="gemini-repos">
                            <template x-for="r in geminiRepos(s)" :key="r"><span class="inline-flex text-base leading-none" :data-title-tip="r" x-html="repoMarkHtml(r)"></span></template></span>
                          <span class="w-10 text-right font-mono text-sm text-base-content/50 tabular-nums" x-text="window.GH.agoShort(geminiAt(s))" :data-title-tip="'Last turn read ' + whenAgo(geminiAt(s)) + '. Summarized ' + whenAgo(s.at)"></span>
                        </span>
                      </a>
                    </li>
                  </template>
                </ul>
              </div>
            </div>

            <!-- ── Areas (the Gemini tab's By area) ─────────────────────────
                 What the sessions worked on, grouped: each topic carries an
                 area from a closed list (web-tools-private
                 sessions/tools/topic-areas.csv), so topics with unique names
                 still group. Under the scope and query above. A row opens the
                 list narrowed to that area. -->
            <div x-show="authed && sessionPane === 'topics'" class="flex flex-col gap-2" data-pattern="figure">
              <p class="text-base text-base-content/50"
                 x-text="sessionTopicCoverage.have + ' of ' + sessionTopicCoverage.of + ' sessions have areas'"></p>
              <p x-show="sessionTopicsErr" class="text-sm text-error" x-text="sessionTopicsErr"></p>
              <p x-show="!sessionTopicsErr && !sessionTopicRows.length" class="text-base text-base-content/50">No areas in this scope.</p>
              <div class="flex flex-col divide-y divide-[var(--color-base-200)]">
                <template x-for="a in sessionTopicRows" :key="a.area">
                  <button @click="openSessionTopic(a.area)"
                          class="flex flex-col gap-0.5 py-2 text-left hover:text-primary transition-colors">
                    <span class="flex items-baseline gap-3 min-w-0">
                      <span class="text-base font-semibold truncate" x-text="a.area"
                            :data-title-tip="a.area + ' · ' + areaTip().text" :data-title-tip-lead="areaTip().lead" :data-title-tip-lead-icon="areaTip().icon"></span>
                      <span class="font-mono text-base text-base-content/50 tabular-nums shrink-0"
                            x-text="window.plural(a.sessions, 'session')"></span>
                      <span class="ml-auto font-mono text-sm text-base-content/40 tabular-nums shrink-0" x-text="a.last"></span>
                    </span>
                    <span class="text-sm text-base-content/50" x-text="areaKinds(a)"></span>
                  </button>
                </template>
              </div>
            </div>

            <!-- ── Topics (the Gemini tab's By topic) ───────────────────────
                 Every session's topics laid out to compare (inquiry
                 topics-view-b7jhda, question 5). Left: areas by month, the
                 pattern; Budget DRS opens into the split of user call
                 8873f981-topics-drs-split, accepted and applied here alone
                 until the records carry it. Right: the picked topics, the threads
                 that join them to other sessions' topics through a shared pull
                 request, the names that recur, and the inquiries their
                 sessions addressed. A row of the grid picks an area; a pill
                 picks a kind. Under the scope and query above, not the topic
                 filter, as Areas is. -->
            <div x-show="authed && sessionPane === 'topic-map'" class="grid gap-6 lg:grid-cols-[minmax(0,38rem)_minmax(0,1fr)]" data-pattern="figure" data-at="topic-map">
              <p x-show="sessionTopicsErr" class="lg:col-span-2 text-sm text-error" x-text="sessionTopicsErr"></p>
              <p x-show="!sessionTopicsErr && !topicWeb?.items.length" class="text-base text-base-content/50">No topics in this scope.</p>
              <div x-show="topicWeb?.items.length" class="min-w-0 flex flex-col gap-3">
                <div class="flex items-center gap-1.5 overflow-x-auto" role="radiogroup" aria-label="Kind" data-at="topic-kinds">
                  <template x-for="k in topicWebKinds" :key="k.key">
                    <button @click="pickTopicWebKind(k.key)" role="radio" :aria-checked="topicWebKind === k.key"
                            class="${estatePill} cursor-pointer transition-colors"
                            :class="topicWebKind === k.key ? 'bg-primary text-primary-content' : 'bg-base-200/60 text-base-content/70 hover:text-base-content'">
                      <i class="ph" :class="k.icon"></i><span x-text="k.label"></span>
                      <span class="tabular-nums opacity-70" x-text="k.n"></span></button>
                  </template>
                </div>
                <div class="overflow-x-auto" data-at="topic-grid" data-diagram="sessions-topic-grid">
                  <table class="w-full text-sm">
                    <thead>
                      <tr class="text-xs text-base-content/50">
                        <th class="text-left font-normal pb-1">Area</th>
                        <template x-for="m in topicWeb?.grid.months || []" :key="m">
                          <th class="font-normal pb-1 px-0.5 w-10 text-center" x-text="topicMonthLabel(m)"></th>
                        </template>
                        <th class="text-right font-normal pb-1 pl-2 w-12">All</th>
                      </tr>
                    </thead>
                    <tbody>
                      <template x-for="r in topicWebGridRows" :key="r.area">
                          <tr @click="pickTopicWebArea(r.area)" class="cursor-pointer group"
                              :class="topicWebArea === r.area ? 'text-primary' : (topicRowDim(r) ? 'text-base-content/40' : '')">
                            <td class="py-0.5 pr-2 truncate max-w-0 w-full group-hover:text-primary" :class="r.sub ? 'pl-4 text-base-content/70' : 'font-medium'">
                              <span x-text="r.sub ? r.area.replace(/^DRS /, '') : r.area"
                                    :data-title-tip="r.sub ? 'A sub-area of Budget DRS, from user call 8873f981-topics-drs-split: accepted, and not yet applied to the records' : (r.area + ' · ' + areaTip().text)"
                                    :data-title-tip-lead="r.sub ? 'Sub-area' : areaTip().lead"></span>
                              <a x-show="r.kin.length && !r.sub" href="https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/8873f981-topics-drs-split.json"
                                 target="_blank" rel="noopener" @click.stop
                                 class="ml-1 text-xs text-warning hover:text-primary cursor-pointer"
                                 data-title-tip="The sub-areas below are accepted, and not yet applied to the records; this opens the call" data-title-tip-lead="Accepted split">split</a>
                            </td>
                            <template x-for="(n, k) in r.cells" :key="k">
                              <td class="p-0.5"><div class="h-6 rounded-sm text-center text-xs leading-6 tabular-nums"
                                   :style="topicCellStyle(n, topicWeb.grid.max, topicRowDim(r))" :class="topicCellInk(n, topicWeb.grid.max, topicRowDim(r))" x-text="n || ''"></div></td>
                            </template>
                            <td class="py-0.5 pl-2 text-right font-mono text-xs tabular-nums text-base-content/60" x-text="r.total"></td>
                          </tr>
                      </template>
                    </tbody>
                  </table>
                </div>
              </div>
              <div x-show="topicWeb?.items.length" class="min-w-0 flex flex-col gap-3" data-at="topic-lists">
                <div class="flex items-center gap-1.5 overflow-x-auto" role="tablist" aria-label="List">
                  <template x-for="m in topicWebModes" :key="m.key">
                    <button @click="pickTopicWebMode(m.key)" role="tab" :aria-selected="topicWebMode === m.key"
                            :data-at="'topic-mode-' + m.key" :data-title-tip="m.note" :data-title-tip-lead="m.label"
                            class="${estatePill} cursor-pointer transition-colors"
                            :class="topicWebMode === m.key ? 'bg-primary text-primary-content' : 'bg-base-200/60 text-base-content/70 hover:text-base-content'">
                      <i class="ph" :class="m.icon"></i><span x-text="m.label"></span>
                      <span class="tabular-nums opacity-70" x-text="m.n"></span></button>
                  </template>
                  <button x-show="topicWebArea" @click="pickTopicWebArea(topicWebArea)"
                          class="${estatePill} cursor-pointer bg-base-200/60 text-base-content/70 hover:text-primary" aria-label="Clear the area">
                    <span x-text="topicWebArea"></span><i class="ph ph-x"></i></button>
                </div>
                <div x-show="topicWebMode === 'topics'" class="flex flex-col divide-y divide-[var(--color-base-200)] text-base">
                  <template x-for="i in topicWebLists.topics.slice(0, topicWebShown)" :key="i.key">${topicItemRow}</template>
                </div>
                <template x-for="(g, gi) in topicWebMode === 'topics' ? [] : topicWebLists[topicWebMode].slice(0, topicWebShown)" :key="topicWebMode + ':' + g.key">
                  <div class="rounded-box border border-base-300 px-3 py-2 text-base">
                    <div class="flex items-baseline gap-2 min-w-0 pb-1 border-b border-base-200">
                      <template x-if="topicWebMode === 'threads'">
                        <span class="flex items-baseline gap-2 min-w-0 flex-wrap">
                          <span class="font-medium" x-text="g.sessions + ' sessions'"></span>
                          <span class="font-mono text-xs text-base-content/50 tabular-nums" x-text="g.first === g.last ? g.first : g.first + ' → ' + g.last"></span>
                          <template x-for="p in g.prs.slice(0, 8)" :key="p">
                            <a :href="topicPrHref(p)" target="_blank" rel="noopener" class="font-mono text-xs text-base-content/50 hover:text-primary cursor-pointer" x-text="p"></a>
                          </template>
                          <span x-show="g.prs.length > 8" class="text-xs text-base-content/40" x-text="'+' + (g.prs.length - 8)"></span>
                        </span>
                      </template>
                      <template x-if="topicWebMode === 'names'">
                        <span class="flex items-baseline gap-2 min-w-0">
                          <span class="font-medium truncate" x-text="g.topic"></span>
                          <span class="font-mono text-xs text-base-content/50 tabular-nums shrink-0" x-text="g.sessions + ' sessions'"></span>
                        </span>
                      </template>
                      <template x-if="topicWebMode === 'inquiries'">
                        <span class="flex items-baseline gap-2 min-w-0">
                          <a :href="topicInquiryHref(g.id)" target="_blank" rel="noopener" class="font-medium truncate hover:text-primary cursor-pointer">
                            <i class="ph ph-seal-question"></i> <span x-text="g.id"></span></a>
                          <span class="font-mono text-xs text-base-content/50 tabular-nums shrink-0" x-text="window.plural(g.sessions, 'session')"></span>
                        </span>
                      </template>
                    </div>
                    <div class="flex flex-col">
                      <template x-for="i in g.items.slice(0, 12)" :key="i.key">
                        <div :class="(topicWebArea || topicWebKind) && !topicWebPicked(i) ? 'opacity-50' : ''">${topicItemRow}</div>
                      </template>
                      <span x-show="g.items.length > 12" class="text-xs text-base-content/40 pt-1" x-text="'+' + (g.items.length - 12) + ' more'"></span>
                    </div>
                  </div>
                </template>
                <button x-show="topicWebLists[topicWebMode].length > topicWebShown" @click="topicWebShown += 80"
                        class="self-start text-base text-base-content/60 hover:text-primary cursor-pointer"
                        x-text="'Show more of ' + topicWebLists[topicWebMode].length"></button>
              </div>
            </div>`,
      geminiTip: `
          <!-- ── The Gemini health panel-tip ───────────────────────────────
               Off the Gemini tab's badge: hover opens it where the pointer
               can hover, a click or tap pins it, and kits/panel-tip.js owns
               the way out (wireGeminiTip). -->
          <div x-ref="geminiTip" x-show="geminiTip" x-cloak data-gemini-tip role="dialog" aria-label="Gemini topic writes"
               @mouseenter="clearTimeout(_geminiTipT)" @mouseleave="leaveGeminiTip($event)"
               class="fixed z-[54] overflow-y-auto rounded-xl border border-base-300 bg-base-100 shadow-lg"
               :style="geminiTip ? 'left:' + geminiTip.x + 'px;top:' + geminiTip.y + 'px;width:' + geminiTip.w + 'px;max-height:' + geminiTip.mh + 'px' : 'left:-9999px;top:-9999px'">
            <template x-if="gemini.health">
              <div class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 px-3 py-2.5 text-sm">
                <span class="text-base-content/60">Last topic write</span>
                <span class="tabular-nums" x-text="whenAgo(gemini.health.last)"></span>
                <span class="text-base-content/60">Record commits since</span>
                <span class="tabular-nums" x-text="gemini.health.waiting"></span>
                <template x-if="gemini.health.waiting">
                  <span class="contents">
                    <span class="text-base-content/60">Oldest waiting</span>
                    <span class="tabular-nums" x-text="whenAgo(gemini.health.waitingSince)"></span>
                  </span>
                </template>
                <span class="text-base-content/60">Daemon's last commit</span>
                <span class="min-w-0" x-text="gemini.health.alive ? whenAgo(gemini.health.alive.at) + ' · ' + gemini.health.alive.what : 'none in the commits read'"></span>
                <template x-if="gemini.health.behind">
                  <span class="contents">
                    <span class="flex items-center gap-1.5 text-base-content/60"><span class="size-2 shrink-0 rounded-full bg-warning"></span>Behind</span>
                    <span x-text="gemini.health.stuck ? 'topic reader stuck: the daemon did other work' : 'daemon stopped or the Lenovo asleep'"></span>
                  </span>
                </template>
              </div>
            </template>
            <p x-show="!gemini.health" class="px-3 py-2.5 text-sm text-base-content/60" x-text="gemini.error && gemini.why || (gemini.loading || !gemini.at ? 'Reading the topic writes…' : 'Could not read the commits this is worked out from')"></p>
          </div>`,
    };
  },
};
