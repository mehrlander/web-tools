// chats-view.js: the Chats view (?view=chats), an Activity sub-tab. The chat
// archive as the fourth venue, read one month at a time off
// mehrlander/chat-histories. 14,844 conversations across three providers, and
// this loads none of them until asked: the archive is already sharded by
// month, so the pane opens on the newest month and walks back on demand
// (kits/chat-archive.js).
//
// The banner is not decoration and not an apology. This is the one pane whose
// subject advances by hand, through an export requested on a website and
// downloaded from an email, so how far behind it is IS the state of the venue.
// It reads the frontier the archive generates for itself, which the repo's
// declared staleness check reads too, so the pane and the estate card cannot
// disagree.
//
// No refresh control. There is nothing here to refresh: the shards are
// immutable once committed and the frontier only moves when an export lands,
// which is a commit to that repo rather than a crawl this page could run.
//
// Its own component since 2026-12-14, under the inquiry one-view-per-file-exc9kl
// in web-tools-private: until then it was one of the routes estate.js rendered
// from a single shared `this`. estate.js mounts it inside the Activity panes.
//
// What it shares with the estate is read through `host`, the estate's scope:
// the open tab, whether a token is set, and the one Activity query box, which
// narrows every pane. The estate reaches back only through attachChats, for the
// pill count (queriedChatRows) and Show all (clearChatChips).
document.addEventListener('alpine:init', function() {

  // The archive is a venue, not a projection of the repos, so it names its
  // own repo rather than being discovered through estate membership: no other
  // repo can supply a chat corpus, and a pane that scanned for one would be
  // pretending the source is pluggable. Overridable from the shell for a fork.
  const CHATS_REPO = 'mehrlander/chat-histories';
  // The archive's opening read runs as a job (gh-boot.js, the job ledger), so
  // the Traffic page can say which calls it made and why. loadChats checks its
  // guard first and then re-enters itself inside the job with IN_JOB, so the
  // effect that calls it opens no job for an attempt it declines.
  const asJob = (name, cause, fn) => window.__job ? window.__job(name, { cause }, fn) : fn();
  const IN_JOB = Symbol('in a job');
  // The Activity view's pill classes, as estate.js's estatePill has them, so
  // the chip rows here match the pane switch above them. Change both together.
  const estatePill = 'shrink-0 flex items-center gap-1.5 rounded-full px-2.5 py-1.5 max-sm:px-2 max-sm:py-0.5 text-sm font-medium';

  Alpine.data('chatsView', function() {
    // The estate's scope (the component this one is mounted in). Held in the
    // closure, not on the reactive object, so this state never holds the
    // estate's; reads through it are still tracked.
    let host = null;

    return {
      description: 'The Chats view: the chat archive read one month at a time, with a frontier banner, provider and hand chips, and a hop to the Files view\'s Chats lane for the whole archive',

      template: `
        <div x-effect="tab === 'chats' && authed && loadChats()">
          <p x-show="!authed" class="text-base text-base-content/60">
            The chat archive is private. Add a token on Repos to read it.
          </p>

          <!-- The failure state, and it carries a Retry because the loader
               deliberately will not retry itself: an effect-driven loader
               that relaunches on failure spins forever (see chatsTried). -->
          <div x-show="authed && chatsErr" class="rounded-xl border border-warning/40 bg-warning/10 p-4">
            <div class="flex items-start gap-2">
              <i class="ph ph-warning-circle text-lg text-warning shrink-0 mt-0.5"></i>
              <div class="min-w-0">
                <p class="text-base">Could not read the archive.</p>
                <p class="text-sm text-base-content/60 font-mono mt-1 break-words" x-text="chatsErr"></p>
              </div>
            </div>
            <button @click="retryChats()" :disabled="chatsBusy"
                    class="btn btn-ghost btn-sm gap-1.5 text-base mt-2">
              <i class="ph" :class="chatsBusy ? 'ph-circle-notch animate-spin' : 'ph-arrow-clockwise'"></i>
              <span x-text="chatsBusy ? 'Reading…' : 'Retry'"></span>
            </button>
          </div>

          <!-- ── The frontier banner ────────────────────────────────────────
               Per provider: how current it is, how big it is, and the export
               cadence the gap should be read against. A number of days means
               nothing on its own, which is why the interval sits beside it:
               34 days is due where exports have run every 18 to 35 days and
               alarming where they have run weekly. The due mark fires only
               when a provider is past its OWN longest observed gap.
               No backticks in this block: the markup is a JS template
               literal and one would end it mid-component. -->
          <template x-if="authed && chatBanner">
            <div class="rounded-xl border p-3 mb-4"
                 :class="chatBanner.due ? 'border-warning/40 bg-warning/10' : 'border-base-300 bg-base-200/30'">
              <div class="flex items-center flex-wrap gap-x-3 gap-y-1 text-base">
                <i class="ph text-lg" :class="chatBanner.due ? 'ph-warning-circle text-warning' : 'ph-archive opacity-60'"></i>
                <span>Every provider archived through
                  <span class="font-mono font-semibold" x-text="chatBanner.archivedThrough"></span></span>
                <span class="text-base-content/50" x-text="'· ' + chatBanner.behind + ' days back'"></span>
                <span class="ml-auto font-mono text-base-content/40 tabular-nums"
                      x-text="chatBanner.chats.toLocaleString() + ' chats'"></span>
              </div>
              <div class="mt-2 flex flex-col gap-1">
                <template x-for="p in chatBanner.rows" :key="p.key">
                  <div class="flex items-center gap-2 text-sm">
                    <span class="w-20 shrink-0" :class="p.due ? 'text-warning font-medium' : 'text-base-content/70'"
                          x-text="p.label"></span>
                    <span class="font-mono tabular-nums text-base-content/60" x-text="p.frontier || '---'"></span>
                    <span class="font-mono tabular-nums"
                          :class="p.due ? 'text-warning' : 'text-base-content/40'"
                          x-text="p.behind == null ? '' : p.behind + 'd'"></span>
                    <span class="text-base-content/30 truncate min-w-0"
                          :data-title-tip="p.snapshots.join(', ')"
                          x-text="p.cadence.longest == null
                                    ? 'one export, no cadence yet'
                                    : p.cadence.count + ' exports, longest gap ' + p.cadence.longest + 'd'"></span>
                    <span class="ml-auto font-mono text-base-content/30 tabular-nums shrink-0"
                          x-text="p.chats.toLocaleString()"></span>
                  </div>
                </template>
              </div>
              <!-- The limit, stated where the number is read. Every consumer
                   of the frontier repeats this because the number invites
                   exactly the wrong inference. -->
              <p class="mt-2 text-sm text-base-content/40">
                The archive can say when it last heard, never how much it is missing: a
                windowed export filters by creation date only, so revivals and deletions
                are invisible to one.
              </p>
            </div>
          </template>

          <!-- ── The query's reach here ────────────────────────────────────
               The Activity query, above the pills, FILTERS THE LOADED MONTHS
               AND NOTHING ELSE on this pane, which is the same bargain the
               tag chips already make one block down and the reason the button
               below exists. This pane pages one month at a time on purpose
               (two small requests a tap), so a query that quietly read all 41
               shards would undo the pane's whole economy the first time
               anyone typed. Searching the archive is the Files view's Chats
               lane, which reads every month and says how far along it is;
               the query here is the cheap narrowing of what is in hand.

               The count line under the paging control says which of the two
               a reader is looking at, since "3 shown" over 5 loaded months is
               a different claim from "3 found" across 41. -->
          <div x-show="authed && chatRows.length" class="flex items-center gap-2 mb-2 flex-wrap">
            <button @click="openChatSearch()"
                    data-title-tip="Search every month the archive names, about 10 MB of catalog shards, on the Files view's Chats lane. It matches each chat's title, tags and summary, which is what a summary SAYS ABOUT a chat rather than what was said in it."
                    class="btn btn-ghost btn-sm gap-1.5 text-base text-base-content/60 shrink-0">
              <i class="ph ph-magnifying-glass-plus"></i>Search the archive</button>
          </div>

          <!-- Provider chips, the same contract as the session scopes: counts
               off the loaded set, so the row doubles as the census of what is
               on screen rather than of the corpus. -->
          <div x-show="authed && chatRows.length" data-slot="frame:count-chips"
               class="flex items-center gap-1.5 mb-3 -mx-1 px-1 pb-0.5 overflow-x-auto">
            <button @click="chatProvider = ''"
                    class="${estatePill} transition-colors"
                    :class="!chatProvider ? 'bg-primary/10 text-primary' : 'bg-base-200/60 text-base-content/60 hover:text-base-content'">
              All<span class="font-mono opacity-60" x-text="queriedChatRows.length"></span></button>
            <template x-for="p in chatProviders" :key="p.key">
              <button @click="chatProvider = (chatProvider === p.key ? '' : p.key)"
                      class="${estatePill} transition-colors"
                      :class="chatProvider === p.key ? 'bg-primary/10 text-primary' : 'bg-base-200/60 text-base-content/60 hover:text-base-content'">
                <span x-text="p.label"></span>
                <span class="font-mono opacity-60" x-text="p.count"></span></button>
            </template>
            <!-- The hand catalog is the archive's precious layer, so it gets
                 a filter of its own rather than only a per-row mark: "show me
                 what I summarized myself" is a different question from "show
                 me June". -->
            <button @click="chatHandOnly = !chatHandOnly"
                    :data-title-tip="'Only chats carrying a hand-written catalog entry'"
                    class="${estatePill} transition-colors"
                    :class="chatHandOnly ? 'bg-primary/10 text-primary' : 'bg-base-200/60 text-base-content/60 hover:text-base-content'">
              <i class="ph ph-hand-pointing text-base"></i>Hand
              <span class="font-mono opacity-60" x-text="chatHandCount"></span></button>
          </div>

          <div x-show="authed && chatsBusy && !chatRows.length" class="flex justify-center py-16">
            <span class="loading loading-dots loading-md opacity-30"></span>
          </div>

          <!-- One row per chat. Left rail marks the hand catalog, which is the
               only per-row distinction worth a colour here: everything else
               about a chat is in its title and its tags. -->
          <!-- data-pattern and data-part declare this a List and name its
               parts (data/ui-units/codebook.md, "Declaring a pattern in
               markup"); nothing at runtime reads them. -->
          <div x-show="authed && chatRows.length" class="flex flex-col gap-2"
               data-pattern="list" data-part="list">
            <template x-for="row in visibleChatRows" :key="row.url">
              <div class="rounded-lg border-l-4 pl-3 pr-3 py-2 transition-colors hover:brightness-[1.02]"
                   :class="row.hand ? 'border-primary/50 bg-primary/10' : 'border-base-300 bg-base-100'" data-part="item">
                <div class="flex items-center gap-2 min-w-0">
                  <span class="font-mono text-base text-base-content/50 shrink-0 tabular-nums" data-part="meta"
                        x-text="row.date"></span>
                  <!-- The title opens the chat on the provider's own site.
                       A Gemini row has no address to open, so it renders as
                       plain text rather than as an anchor that goes nowhere;
                       the tooltip says which case it is. -->
                  <a x-show="row.open" :href="row.open" target="_blank" rel="noopener"
                     class="font-medium hover:text-primary transition-colors truncate min-w-0" data-part="title"
                     :data-title-tip="row.title" x-text="row.title"></a>
                  <span x-show="!row.open" class="font-medium text-base-content/70 truncate min-w-0" data-part="title"
                        :data-title-tip="row.title + ' (Gemini sessions have no per-chat address)'"
                        x-text="row.title"></span>
                  <span x-show="row.hand" class="badge badge-primary badge-sm shrink-0" data-part="meta"
                        data-title-tip="Hand-written catalog entry, the archive's precious layer">hand</span>
                </div>
                <p x-show="row.summary" class="text-base text-base-content/60 line-clamp-2 mt-0.5" data-part="summary"
                   :data-title-tip="row.summary" x-text="row.summary"></p>
                <div x-show="row.tags.length" class="flex items-center flex-wrap gap-1.5 mt-1.5" data-part="links">
                  <template x-for="t in row.tags.slice(0, 6)" :key="t">
                    <!-- A tag filters the loaded months rather than searching
                         the corpus. Searching every chat is the search-chats
                         skill's job and needs the snapshots; this is the
                         cheap chat-to-chat link the pane can honestly make. -->
                    <button @click="chatTag = (chatTag === t ? '' : t)"
                            class="rounded px-1.5 py-0.5 text-sm font-mono transition-colors"
                            :class="chatTag === t ? 'bg-primary/10 text-primary' : 'bg-base-200/70 text-base-content/50 hover:text-base-content'"
                            x-text="t"></button>
                  </template>
                </div>
              </div>
            </template>
          </div>

          <!-- The paging control, and the pane's whole economy in one button.
               Each tap is two small requests for one more month. The count
               says what is loaded against what exists, so "5 of 40 months" is
               an honest statement that most of the archive is not on screen
               rather than an empty list pretending to be complete. -->
          <div x-show="authed && chatMonths.length" class="mt-4 flex items-center gap-3">
            <button @click="loadMoreChats()" :disabled="chatsBusy || !chatMoreAvailable"
                    class="btn btn-ghost btn-sm gap-1.5 text-base">
              <i class="ph" :class="chatsBusy ? 'ph-circle-notch animate-spin' : 'ph-arrow-down'"></i>
              <span x-text="chatsBusy ? 'Reading…' : (chatMoreAvailable ? 'Earlier month' : 'Nothing earlier')"></span>
            </button>
            <span class="text-sm text-base-content/40"
                  x-text="chatLoadedMonths.length + ' of ' + chatMonths.length + ' months loaded'
                          + (chatFiltered ? ' · ' + visibleChatRows.length + ' of ' + chatRows.length + ' shown' : '')"></span>
            <button x-show="chatChipFiltered" @click="chatProvider = ''; chatTag = ''; chatHandOnly = false"
                    class="text-sm text-base-content/50 hover:text-primary">clear filters</button>
          </div>
        </div>`,

      // What the pane reads from the estate. The query is every Activity
      // pane's, so it is not this pane's to write.
      get tab(){ return host?.tab || ''; },
      get authed(){ return !!host?.authed; },
      get activityQuery(){ return host?.activityQuery || ''; },

      init(){
        host = Alpine.$data(this.$el.parentElement);
        host?.attachChats?.(this);
        this.$el.innerHTML = this.template;
        this.$nextTick(() => { if (this.$el.isConnected) Alpine.initTree(this.$el); });
        // Its re-read, declared (kits/view-declarations.js): what the error
        // card's Retry runs, reachable from the FAB and Ctrl or Cmd+R always.
        // THE VIEW'S DATA MODEL (kits/view-declarations.js): what one row is and
        // what the rows are built from, for the About tab's Data section and
        // docs/view-models.csv. node/test/view-models.test.mjs holds it to this code.
        window.__shell?.declareView?.('chats', { model: /* view-model */ {
          row: 'One archived conversation with Claude, ChatGPT or Gemini.',
          key: 'the conversation\'s url (gemini-session/<id> for Gemini)',
          sources: [
            { source: 'mehrlander/chat-histories:annotations/summaries/by-month/{yyyy-mm}.json', kind: 'file', role: 'base', note: 'model-written summaries, a month at a time' },
            { source: 'mehrlander/chat-histories:annotations/catalog/by-month/{yyyy-mm}.json', kind: 'file', role: 'base', note: 'hand-written entries; one replaces the summary with the same url' },
            { source: 'mehrlander/chat-histories:annotations/catalog/frontier.json', kind: 'file', role: 'also', note: 'the months there are to load, and how far behind each provider\'s archive is' },
            { source: 'mehrlander/web-tools-private:state/sessions.json', kind: 'file', role: 'also', note: 'named by the shared search kit; this view reads only the chat archive' },
            { source: 'mehrlander/web-tools-private:state/session-topics.json', kind: 'file', role: 'also', note: 'named by the shared search kit; this view reads only the chat archive' },
            { source: 'mehrlander/web-tools-private:state/files.json', kind: 'file', role: 'also', note: 'named by the shared search kit; this view reads only the chat archive' },
            { source: 'mehrlander/web-tools:docs/house-policies.md', kind: 'file', role: 'also', note: 'named by the shared search kit; this view reads only the chat archive' },
            { source: 'mehrlander/web-tools-private:state/configs.json', kind: 'file', role: 'also', note: 'loaded with the estate that hosts this view; no chat row uses it' },
          ],
        } /* /view-model */ });
        window.__shell?.declareView?.('chats', { refresh: [{
          label: 'Read the archive again', kind: 're-read', run: () => this.retryChats() }] });
      },
      destroy(){ window.ViewDeclarations?.forget('chats', 'Read the archive again'); },

      // Show all from a pill count (the estate's showQueryIn): the chips off,
      // the query left standing.
      clearChatChips(){ this.chatProvider = ''; this.chatTag = ''; this.chatHandOnly = false; },

      // The archive pane's state. It is local and the reads are on demand, unlike
      // the three crawl caches: the shards are immutable once
      // committed, so there is nothing to keep fresh and no crawl to schedule.
      // What moves is the frontier, and it moves when an export lands in that
      // repo, which is a commit rather than anything this page could trigger.
      chatFrontier: null,
      chatLoadedMonths: [],   // months fetched, newest first
      chatRowsByMonth: {},    // "YYYY-MM" -> rows
      chatProvider: '',
      chatTag: '',
      chatHandOnly: false,
      chatsBusy: false,
      chatsErr: '',
      // Whether the opening load has been ATTEMPTED, which is not the same as
      // whether it succeeded, and the difference is the whole reason this field
      // exists rather than guarding on chatFrontier.
      //
      // x-effect drives this loader, and the loader writes reactive state the
      // effect reads (chatsBusy). That is fine while the load succeeds: the
      // effect re-runs, sees a frontier, and stops. On FAILURE there is no
      // frontier, so the guard passes again and the effect relaunches the load
      // the instant its own finally sets chatsBusy back to false. Worse, the
      // kit's failure backoff then rejects without touching the network, so the
      // retry costs nothing and the loop spins at full speed: the main thread
      // pegs, the loading dots stop animating, and the tab appears frozen with
      // no request traffic to show for it. Measured on a phone against
      // chat-histories@main before the frontier landed there, and reproduced
      // headlessly (a Playwright click on the pill times out at 30s).
      //
      // The general trap, for anything else reaching for this pattern: an
      // x-effect calling an async loader must be idempotent per ATTEMPT, not
      // per success, or a failing load becomes an infinite loop rather than an
      // error message.
      chatsTried: false,

      chatsRepo(){ return window.__app?.CHATS_REPO || CHATS_REPO; },

      // Same lazy-read trap the route rows hit: touch the reactive field before
      // the guard, or the optional chain short-circuits on the first evaluation
      // while the kit is still loading, Alpine registers no dependency, and the
      // pane never re-renders once it lands.
      get chatBanner(){
        const f = this.chatFrontier;
        return f && window.chatArchive ? window.chatArchive.banner(f) : null;
      },
      get chatMonths(){
        const f = this.chatFrontier;
        return f && window.chatArchive ? window.chatArchive.monthsDesc(f) : [];
      },
      get chatMoreAvailable(){ return this.chatLoadedMonths.length < this.chatMonths.length; },

      // Every loaded month's rows, newest first. Concatenated in load order,
      // which is already newest-first, rather than re-sorting the whole set on
      // every render: a month is internally sorted by the kit and months never
      // interleave.
      get chatRows(){
        const by = this.chatRowsByMonth;
        return this.chatLoadedMonths.flatMap(m => by[m] || []);
      },
      get chatProviders(){
        const counts = {};
        for (const r of this.queriedChatRows) if (r.provider) counts[r.provider] = (counts[r.provider] || 0) + 1;
        const labels = Object.fromEntries((window.chatArchive?.PROVIDERS || []).map(p => [p.key, p.label]));
        return Object.entries(counts)
          .sort((a, b) => b[1] - a[1])
          .map(([key, count]) => ({ key, count, label: labels[key] || key }));
      },
      get chatHandCount(){ return this.queriedChatRows.filter(r => r.hand).length; },
      // The Activity query, over the LOADED months only.
      // The query is the OUTERMOST filter, as it is on the Sessions pane, so
      // every chip counts what it would leave rather than what the months hold.
      // That is the reading that makes the row useful under a query: "Claude 0,
      // ChatGPT 1" says which provider has the thing, where counts off the
      // whole loaded set would say nothing about the search at all.
      get queriedChatRows(){
        const q = this.activityQuery.trim();
        const match = window.chatArchive?.matches;
        if (!q || !match) return this.chatRows;
        return this.chatRows.filter(r => match(r, q));
      },
      get chatFiltered(){
        return !!(this.chatChipFiltered || this.activityQuery.trim());
      },
      // The chips alone, which is what "clear filters" clears. The query is
      // not this pane's to clear: it is every pane's, and clearing it from
      // here would empty the box a reader is still using on the other three.
      get chatChipFiltered(){
        return !!(this.chatProvider || this.chatTag || this.chatHandOnly);
      },
      // The chips, applied to what the query left. The kit owns the match, so
      // what the box reaches and what the archive treats as a searchable field
      // are one definition; a pane rendering before gh.load resolves leaves the
      // list whole rather than empty, which cannot happen in the app (rows only
      // exist once the kit has loaded a month) and is the safe way round if it
      // ever did.
      get visibleChatRows(){
        return this.queriedChatRows.filter(r =>
          (!this.chatProvider || r.provider === this.chatProvider) &&
          (!this.chatHandOnly || r.hand) &&
          (!this.chatTag || r.tags.includes(this.chatTag)));
      },
      // Hand the query to the whole archive, through the floor panel's Chats
      // group, which is a deliberate hop because it reads about
      // 10 MB of shards and this pane exists to avoid doing that by accident.
      openChatSearch(){
        window.__app?.goSearch?.({ q: this.activityQuery.trim(), mode: 'chats' });
      },

      // Open on the frontier plus the newest month. Two months would double the
      // opening cost to answer a question nobody asked yet; the Earlier month
      // button is one tap away and says how much is not loaded.
      async loadChats(job){
        if (!this.authed || this.chatsBusy || this.chatsTried) return;
        if (job !== IN_JOB) return asJob('Chats: archive', job || 'arrival', () => this.loadChats(IN_JOB));
        // Marked before the first await, not in the finally: the effect can
        // re-run during the await on the kit load, and a flag set at the end
        // would let a second attempt start in that window.
        this.chatsTried = true;
        this.chatsBusy = true;
        this.chatsErr = '';
        try {
          if (!window.chatArchive) await window.gh.load('kits/chat-archive.js');
          const repo = this.chatsRepo(), token = window.TOKEN;
          this.chatFrontier = await window.chatArchive.loadFrontier({ repo, token });
          await this._loadChatMonth(this.chatMonths[0]);
        } catch(e){
          this.chatsErr = e?.message || String(e);
        } finally { this.chatsBusy = false; }
      },
      // The explicit retry, which is what the attempt-once guard above owes the
      // reader: a failure that cannot retry itself has to be retryable by hand.
      // It clears the kit's failure backoff too, since the reader tapping Retry
      // is a better signal than a 30-second timer.
      async retryChats(){
        this.chatsTried = false;
        this.chatsErr = '';
        window.chatArchive?.forget?.();
        await this.loadChats('tap');
      },
      async loadMoreChats(){
        if (this.chatsBusy || !this.chatMoreAvailable) return;
        this.chatsBusy = true;
        try { await this._loadChatMonth(this.chatMonths[this.chatLoadedMonths.length]); }
        catch(e){ this.chatsErr = 'Could not read that month: ' + (e?.message || e); }
        finally { this.chatsBusy = false; }
      },
      // A month that resolves to nothing still counts as loaded, so paging can
      // walk past it. Only a month with no shard in EITHER layer throws, and
      // that is a gap in the archive rather than a failure of the read.
      async _loadChatMonth(month){
        if (!month || this.chatLoadedMonths.includes(month)) return;
        let rows = [];
        try {
          rows = await window.chatArchive.loadMonth({
            repo: this.chatsRepo(), token: window.TOKEN, month });
        } catch(e){
          if (!/no shard/.test(e?.message || '')) throw e;
        }
        this.chatRowsByMonth = { ...this.chatRowsByMonth, [month]: rows };
        this.chatLoadedMonths = [...this.chatLoadedMonths, month];
      },
    };
  });
});
