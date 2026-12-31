document.addEventListener('alpine:init', () => {
  const STATES = [
    { key: 'unreadable', label: 'Unreadable', icon: 'ph-warning text-error', note: 'Checkouts the observer could not read' },
    { key: 'changes', label: 'Changes', icon: 'ph-pencil-simple text-warning', note: 'Checkouts with changed or untracked working files' },
    { key: 'ahead', label: 'Ahead', icon: 'ph-arrow-up text-info', note: 'Checkouts with commits not on the checked branch on GitHub' },
    { key: 'behind', label: 'Behind', icon: 'ph-arrow-down', note: 'Checkouts missing commits the default branch has, or diverged from it' },
    { key: 'unconfirmed', label: 'Unconfirmed', icon: 'ph-question', note: 'Checkouts whose publication could not be established: no upstream, a fetch needed, or incomplete history' },
    { key: 'current', label: 'Current', icon: 'ph-check text-success', note: 'Checkouts pushed and level with the default branch, with no working-file changes' },
  ];
  // The kinds a conversation's record carries (`kind`).
  const KINDS = [
    { key: 'user', label: 'Yours', icon: 'ph-user', note: 'Conversations you started' },
    { key: 'subagent', label: 'Subagents', icon: 'ph-robot', note: 'Conversations another one started' },
    { key: 'guardian_review', label: 'Guardian reviews', icon: 'ph-shield-check', note: 'Commands Codex checked before running them' },
    { key: 'unknown', label: 'Unknown', icon: 'ph-question', note: 'Records that do not say what started them' },
  ];
  // The marks and facts of one checkout, for a repository row and a worktree
  // row alike. What is as it should be is left out: only an exception is said.
  const marks = v => `
    <i x-show="stateOf(${v}).key !== 'behind' || !behindBy(${v})" class="ph text-lg flex-none" :class="stateOf(${v}).icon" :data-title-tip="stateOf(${v}).note" :aria-label="stateOf(${v}).label" role="img"></i>
    <span x-show="behindBy(${v})" class="flex-none inline-flex items-center text-sm tabular-nums" data-part="behind" :data-title-tip="window.plural(behindBy(${v}), 'commit') + ' behind the default branch' + (${v}.main?.state === 'diverged' ? ', and diverged from it' : '')"><i class="ph ph-arrow-down"></i><span x-text="behindBy(${v})"></span></span>
    <i x-show="rowSync(${v})" class="ph text-lg flex-none" data-part="update-held" role="img" :class="rowSync(${v})?.state === 'failed' ? 'ph-warning text-error' : 'ph-pause text-base-content/70'" :data-title-tip="rowSync(${v})?.text" :aria-label="rowSync(${v})?.text"></i>`;
  const ends = v => `
    <button type="button" x-show="(${v}.sessions || []).length" @click="openSessions(${v}, $el)" data-checkout-sessions class="btn btn-xs btn-ghost gap-1 px-1.5 text-sm flex-none"
            :aria-label="(${v}.sessions || []).length + ' local conversations in ' + ${v}.path"><i class="ph ph-chat-circle-text"></i><span class="tabular-nums" x-text="(${v}.sessions || []).length"></span></button>
    <span x-show="lateCheck(${v})" class="ml-auto flex-none text-sm text-base-content/60" x-text="lateCheck(${v})"></span>`;
  const facts = v => `
    <p class="font-mono text-xs text-base-content/60 truncate" :data-title-tip="${v}.path + ' · ' + (${v}.branch || 'Branch unavailable')" x-text="${v}.path + ' · ' + (${v}.branch || 'Branch unavailable')"></p>
    <div class="flex flex-wrap items-center gap-x-4 gap-y-0.5 text-base">
      <span x-show="changes(${v})" class="font-semibold" data-part="changes" x-text="changes(${v})"></span>
      <template x-for="note in exceptions(${v})" :key="note"><span class="font-medium" x-text="note"></span></template>
      <a x-show="rowBranch(${v})?.url" class="link text-sm inline-flex items-center gap-1" :href="rowBranch(${v})?.url" target="_blank" rel="noopener noreferrer" :data-title-tip="${v}.branchStatus?.title || rowBranch(${v})?.label"><i class="ph ph-git-pull-request"></i><span x-text="rowBranch(${v})?.label"></span></a>
      <span x-show="rowBranch(${v}) && !rowBranch(${v})?.url" class="text-sm text-base-content/70 inline-flex items-center gap-1" :data-title-tip="${v}.branchStatus?.title || rowBranch(${v})?.label"><i class="ph ph-git-branch"></i><span x-text="rowBranch(${v})?.label"></span></span>
    </div>`;
  // One observation, drawn as one of two panes, named by the host: the
  // checkouts in the gh folder (the Map's Checkouts tab) or the captured
  // Codex and Gemini conversations (the Sessions view's Local tab). They were
  // two tabs of one Activity pane, Local work, until 2026-12-09 (owner).
  const FILE = 'state/local-work.json';
  Alpine.data('localWork', (pane = 'checkouts') => {
  // Not on `this`: a name Alpine does not know lands on the app, where the two
  // panes would share it.
  let declaredOn = '', talkWire = null, titlesOf = null, titles = null;
  return {
    snapshot: null, busy: false, error: '', errorTip: '', missing: '', signedOut: false, pane: pane === 'conversations' ? 'conversations' : 'checkouts', stateFilter: '', kindFilter: 'user', expanded: {}, talk: null,
    async init() {
      // Count chips that filter, and caveats in title tips rather than
      // standing prose (local-work-layout-egsu2t). The host's tab row names
      // the pane, so the section carries no heading of its own.
      window.mountTemplate(this, `
        <section class="min-w-0 py-3" :aria-label="paneLabel">
          <div class="flex flex-wrap items-center gap-x-3 gap-y-2">
            <div class="ml-auto flex items-center gap-1">
              <span x-show="age" class="rounded-full bg-warning/20 px-2 text-sm whitespace-nowrap" data-part="age" x-text="age" :data-title-tip="observed"></span>
              <button class="btn btn-sm btn-ghost btn-square" @click="load()" :disabled="busy" aria-label="Read latest" :data-title-tip="'Read the latest observation' + (observed ? '. ' + observed : '')"><i class="ph ph-arrow-clockwise text-lg" :class="busy && 'animate-spin'"></i></button>
              <a class="btn btn-sm btn-ghost btn-square" :href="sourceUrl" target="_blank" aria-label="GitHub observation" data-title-tip="The observation file on GitHub"><i class="ph ph-github-logo text-lg"></i></a>
              <a class="btn btn-sm btn-ghost btn-square" href="?view=tending" aria-label="Tending findings" data-title-tip="Tending findings"><i class="ph ph-first-aid-kit text-lg"></i></a>
            </div>
          </div>
          <button type="button" x-show="signedOut" @click="window.__app?.goHere?.()" class="btn btn-sm btn-primary btn-outline my-3"><i class="ph ph-key" aria-hidden="true"></i>Connect GitHub</button>
          <p class="my-3 text-base" role="status" x-show="missing" data-shown="empty"><span x-text="missing" :data-title-tip="errorTip || null"></span></p>
          <p class="my-3 text-sm text-error" role="status" x-show="error"><span x-text="error" :data-title-tip="errorTip || null"></span></p>
          <p class="my-3 text-sm" x-show="busy && !snapshot">Reading the private observation…</p>
          <template x-if="snapshot">
            <div>
              <p class="mt-3 text-sm font-medium" x-show="!snapshot.coverage?.complete">Directory coverage is incomplete. Unseen folders have not been cleared.</p>
              <template x-if="pane === 'checkouts'"><div>
                <p class="mt-2 text-xs text-base-content/60" data-slot="checkout-coverage" x-show="scopeNotice" x-text="scopeNotice"></p>
                <div class="mt-3 mb-1 flex items-center gap-1.5 -mx-1 px-1 pb-0.5 overflow-x-auto" data-slot="frame:count-chips">
                  <button @click="stateFilter = ''" class="shrink-0 flex items-center gap-1.5 rounded-full px-2.5 py-1.5 max-sm:px-2 max-sm:py-0.5 text-sm font-medium transition-colors" data-title-tip="Every observed checkout"
                          :class="!stateFilter ? 'bg-primary/10 text-primary' : 'bg-base-200/60 text-base-content/60 hover:text-base-content'">All<span class="font-mono opacity-60" x-text="matched.length"></span></button>
                  <template x-for="s in states" :key="s.key">
                    <button @click="stateFilter = (stateFilter === s.key ? '' : s.key)" class="shrink-0 flex items-center gap-1.5 rounded-full px-2.5 py-1.5 max-sm:px-2 max-sm:py-0.5 text-sm font-medium transition-colors" :data-title-tip="s.note"
                            :class="stateFilter === s.key ? 'bg-primary/10 text-primary' : 'bg-base-200/60 text-base-content/60 hover:text-base-content'">
                      <i class="ph" :class="s.icon"></i><span x-text="s.label"></span><span class="font-mono opacity-60" x-text="s.count"></span></button>
                  </template>
                  <span class="ml-auto shrink-0 text-xs text-base-content/60" x-show="stashes" x-text="stashes + ' stashes'" data-title-tip="Stashes observed across the shared Git stores"></span>
                </div>
                <!-- data-pattern and data-part declare the checkouts a List, the
                     count chips above it staying in the frame. -->
                <div data-pattern="list" data-part="list">
                <template x-for="group in groups" :key="group.key">
                  <section class="border-t border-base-200" data-part="item">
                    <article class="py-2.5 min-w-0">
                      <div class="flex items-center gap-2 min-w-0">
                        ${marks("group.primary")}
                        <a x-show="group.primary.repo" class="link font-medium truncate" :href="repoUrl(group.primary)" :aria-label="group.name" target="_blank"><span class="max-sm:hidden" x-text="group.name.slice(0, group.name.lastIndexOf('/') + 1)"></span><span x-text="group.name.slice(group.name.lastIndexOf('/') + 1)"></span></a>
                        <span x-show="!group.primary.repo" class="font-medium truncate"><span class="max-sm:hidden" x-text="group.name.slice(0, group.name.lastIndexOf('/') + 1)"></span><span x-text="group.name.slice(group.name.lastIndexOf('/') + 1)"></span></span>
                        <button x-show="group.others.length && !filtered" @click="toggleGroup(group.key)" :aria-expanded="isExpanded(group)"
                                :data-title-tip="window.plural(group.others.length, 'secondary worktree') + (groupAttention(group) ? ' (' + groupAttention(group) + ' needing attention)' : '')"
                                class="btn btn-xs btn-ghost gap-1 px-1.5 font-mono text-xs"
                                :class="groupAttention(group) ? 'text-warning' : 'text-base-content/70'">
                          <i class="ph ph-git-fork"></i><span x-text="group.others.length"></span>
                        </button>
                        ${ends("group.primary")}
                      </div>
                      ${facts("group.primary")}
                    </article>
                    <div class="ml-4 pl-3 border-l border-base-200" x-show="shownOthers(group).length" data-slot="worktrees">
                      <template x-for="row in shownOthers(group)" :key="row.id">
                        <article class="border-t border-base-200/70 py-2 min-w-0">
                          <div class="flex items-center gap-2 min-w-0">
                            ${marks("row")}
                            <span class="font-medium truncate" x-text="row.displayName || row.path"></span>
                            ${ends("row")}
                          </div>
                          ${facts("row")}
                        </article>
                      </template>
                    </div>
                  </section>
                </template>
                </div>
                <div x-show="talk" x-ref="talkTip" :style="talk?.style" class="fixed z-50 w-96 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-box border border-base-300 bg-base-100 p-3 shadow-lg" data-slot="checkout-sessions">
                  <template x-for="session in talk?.rows || []" :key="session.id">
                    <a class="block rounded px-2 py-1.5 hover:bg-base-200" :href="sessionHref(session)">
                      <span class="block text-base" x-text="sessionName(session)"></span>
                      <span class="block text-sm text-base-content/60" x-text="session.provider + (session.ended ? ', ended ' + when(session.ended) : '')"></span></a>
                  </template>
                </div>
              </div></template>
              <template x-if="pane === 'conversations'"><div>
                <!-- The pills are the kinds the records carry, counted under
                     the query, opening on the sessions the owner ran. -->
                <div class="mt-3 mb-1 flex items-center gap-1.5 -mx-1 px-1 pb-0.5 overflow-x-auto" data-slot="frame:count-chips">
                  <button @click="kindFilter = ''" class="shrink-0 flex items-center gap-1.5 rounded-full px-2.5 py-1.5 max-sm:px-2 max-sm:py-0.5 text-sm font-medium transition-colors" data-title-tip="Every captured conversation"
                          :class="!activeKind ? 'bg-primary/10 text-primary' : 'bg-base-200/60 text-base-content/60 hover:text-base-content'">All<span class="font-mono opacity-60" x-text="talks.length"></span></button>
                  <template x-for="k in kinds" :key="k.key">
                    <button @click="kindFilter = (activeKind === k.key ? '' : k.key)" :data-kind="k.key" :aria-label="k.label + ', ' + k.count" class="shrink-0 flex items-center gap-1.5 rounded-full px-2.5 py-1.5 max-sm:px-2 max-sm:py-0.5 text-sm font-medium transition-colors" :data-title-tip="k.note" :data-title-tip-lead="k.label"
                            :class="activeKind === k.key ? 'bg-primary/10 text-primary' : 'bg-base-200/60 text-base-content/60 hover:text-base-content'">
                      <i class="ph" :class="k.icon"></i><span :class="activeKind === k.key ? '' : 'max-sm:hidden'" x-text="k.label"></span><span class="font-mono opacity-60" x-text="k.count"></span></button>
                  </template>
                </div>
                <div data-pattern="list" data-part="list">
                <template x-for="session in shownTalks" :key="session.id">
                  <a class="flex items-start gap-2.5 border-t border-base-200 py-2 min-w-0 hover:text-primary transition-colors" data-part="item" :href="sessionHref(session)">
                    <span class="mt-0.5 inline-flex shrink-0" role="img" :aria-label="session.provider" x-html="providerMark(session.provider)"></span>
                    <span class="min-w-0 flex-1">
                      <span class="block truncate text-base" :class="!session.title && 'text-base-content/50'" x-text="session.title || 'Untitled'"></span>
                      <span x-show="talkNote(session)" class="block truncate text-sm text-base-content/60" x-text="talkNote(session)"></span>
                    </span>
                    <span class="mt-0.5 shrink-0 font-mono text-sm tabular-nums text-base-content/60" x-text="when(session.ended)"></span>
                  </a>
                </template>
                <p x-show="!shownTalks.length" class="border-t border-base-200 py-3 text-base text-base-content/60">No conversation matches.</p>
                </div>
              </div></template>
            </div>
          </template>
        </section>`);
      // Its re-read, declared for the view hosting this pane (Sessions' Local
      // tab or Map's Checkouts) while it is mounted, and forgotten when it
      // goes (kits/view-declarations.js). It lists after the host's own.
      declaredOn = window.__app?.view || 'page';
      window.ViewDeclarations?.declare?.(declaredOn, { refresh: [{
        label: 'Read the latest observation', kind: 're-read', run: () => this.load() }] });
      await this.load('arrival');
    },
    destroy() { this.closeSessions(); window.ViewDeclarations?.forget(declaredOn, 'Read the latest observation'); },
    get store() { return window.__app?.REGISTRY_REPO || 'mehrlander/web-tools-private'; },
    get sourceUrl() { return window.RepoAddress.github.blob(this.store, 'background', FILE); },
    get age() { return this.snapshot && window.LocalWork ? window.LocalWork.stale(this.snapshot) : ''; },
    // When the Lenovo was read, and what that reading covers.
    get observed() {
      return this.snapshot ? 'Observed ' + this.when(this.snapshot.observedAt) + '. '
        + (this.pane === 'conversations' ? this.coverageNote : 'File counts describe the Lenovo at that time; a pushed branch may still need incorporation.') : '';
    },
    get scopeNotice() { return window.LocalWork ? window.LocalWork.scopeNotice(this.snapshot) : ''; },
    // The markup mounts before the kit loads, so the row reader waits for it.
    get matched() { return window.LocalWork ? window.LocalWork.rows(this.snapshot, this.activityQuery || '') : []; },
    get visible() { return this.stateFilter ? this.matched.filter(r => this.stateOf(r).key === this.stateFilter) : this.matched; },
    // A repository with uncommitted, unpushed or unreadable work leads, and those worktrees stay in view.
    get groups() {
      const lead = g => Number([g.primary, ...g.others].some(r => this.attends(r)));
      return window.LocalWork ? window.LocalWork.groups(this.visible).sort((a, b) => lead(b) - lead(a)) : [];
    },
    attends(row) { return ['unreadable', 'changes', 'ahead'].includes(this.stateOf(row).key); },
    isExpanded(group) {
      return this.filtered || Boolean(this.expanded[group.key]);
    },
    // Folded, a repository still shows the worktrees that hold such work.
    shownOthers(group) { return this.isExpanded(group) ? group.others : group.others.filter(r => this.attends(r)); },
    // A filter holds every group open, so the button that folds one is left out.
    get filtered() { return Boolean(this.stateFilter) || Boolean((this.activityQuery || '').trim()); },
    toggleGroup(key) {
      this.expanded = { ...this.expanded, [key]: !this.expanded[key] };
    },
    groupAttention(group) {
      return (group.others || []).filter(r => this.attends(r)).length;
    },
    rowBranch(row) { return window.LocalWork ? window.LocalWork.branchStatus(row) : null; },
    rowSync(row) { return window.LocalWork ? window.LocalWork.syncStatus(row) : null; },
    behindBy(row) { return Number.isInteger(row.main?.behind) ? row.main.behind : 0; },
    changes(row) {
      return [[row.changed, 'uncommitted change'], [row.untracked, 'untracked file']].filter(([n]) => n !== 0)
        .map(([n, word]) => Number.isInteger(n) ? window.plural(n, word) : '? ' + word + 's').join(' · ');
    },
    exceptions(row) {
      const kit = window.LocalWork;
      if (!kit) return [];
      if (row.state !== 'ready' || row.notice) return [/some Git data could not be fetched/.test(row.notice) ? 'Some Git data not fetched' : row.notice || 'Checkout could not be read'];
      return [row.publication !== 'pushed' && kit.preservation(row),
        row.integration !== 'incorporated' && !this.rowBranch(row) && kit.integration(row)].filter(Boolean);
    },
    // GitHub is checked within minutes of each observation. The time is said
    // only for a checkout whose last check is over an hour older.
    lateCheck(row) {
      if (!row.checkedAt) return 'GitHub not checked';
      return Date.parse(this.snapshot?.observedAt) - Date.parse(row.checkedAt) > 3600000 ? 'GitHub checked ' + this.when(row.checkedAt) : '';
    },
    // Codex and Gemini give an unnamed conversation one stock title.
    sessionName(session) { return /^(codex|gemini) session$/i.test(session.title || '') ? 'Untitled' : session.title || 'Untitled'; },
    async openSessions(row, anchor) {
      const again = this.talk?.id === row.id;
      this.closeSessions();
      if (again) return;
      if (!window.PanelTip) await window.gh.load('kits/panel-tip.js');
      this.talk = { id: row.id, rows: row.sessions, style: 'visibility:hidden' };
      await this.$nextTick();
      const tip = this.$root.querySelector('[data-slot="checkout-sessions"]');
      if (!tip || !this.talk) return;
      this.talk.style = window.PanelTip.place(anchor, tip, { maxHeight: 420 }).style;
      talkWire = window.PanelTip.wire(tip, { onClose: () => this.closeSessions(), except: ['[data-checkout-sessions]'], label: 'checkout-sessions' });
    },
    closeSessions() { talkWire?.detach(); talkWire = null; this.talk = null; },
    // One state per checkout, most pressing first: a checkout that could not
    // be read, working-file changes, commits not yet pushed, then commits the
    // default branch has that the checkout lacks.
    stateOf(row) {
      const main = row.main?.state;
      const key = row.state !== 'ready' ? 'unreadable' : (row.changed || row.untracked) ? 'changes'
        : row.publication === 'local-commits' ? 'ahead' : (main === 'behind' || main === 'diverged') ? 'behind'
        : row.publication === 'pushed' && !['fetch-needed', 'incomplete-history'].includes(main) ? 'current' : 'unconfirmed';
      return STATES.find(s => s.key === key);
    },
    get states() {
      return STATES.map(s => ({ ...s, count: this.matched.filter(r => this.stateOf(r).key === s.key).length })).filter(s => s.count);
    },
    // ── The conversations ──────────────────────────────────────────────
    // Newest first, under the view's query, by title, assistant and id. The
    // file lists them in the order they were captured.
    get talks() {
      const hit = window.hasWords(this.activityQuery);
      return (this.snapshot?.sessions || []).filter(s => hit(s.title, s.provider, s.id))
        .sort((a, b) => String(b.ended || '').localeCompare(String(a.ended || '')));
    },
    kindOf(s) { return s.kind || 'unknown'; },
    get kinds() {
      const by = new Map();
      for (const s of this.talks) by.set(this.kindOf(s), (by.get(this.kindOf(s)) || 0) + 1);
      return KINDS.filter(k => by.has(k.key)).map(k => ({ ...k, count: by.get(k.key) }));
    },
    // A kind the rows lack narrows nothing, so its pill is never the one lit.
    get activeKind() { return this.kinds.some(k => k.key === this.kindFilter) ? this.kindFilter : ''; },
    get shownTalks() { const k = this.activeKind; return k ? this.talks.filter(s => this.kindOf(s) === k) : this.talks; },
    providerMark(p) { return window.assistantMark?.svg?.(String(p || '').toLowerCase(), { cls: 'w-4 h-4 shrink-0' }) || ''; },
    // What sets a row apart: the session that started it, and a record
    // that holds no transcript to read.
    talkNote(s) {
      const from = s.parent?.short && this.titles.get(s.parent.short);
      return [from ? 'from ' + from : '', s.capture?.source === 'catalog' ? 'transcript unavailable' : ''].filter(Boolean).join(' · ');
    },
    get titles() {
      const list = this.snapshot?.sessions;
      if (titlesOf !== list) { titlesOf = list; titles = new Map((list || []).map(s => [s.id, s.title])); }
      return titles;
    },
    // The last capture pass, per assistant. A file written before each entry
    // held its providers names one assistant per entry.
    get coverageNote() {
      const n = (v) => v ?? '?';
      return (this.snapshot?.coverage?.sessions || []).flatMap(c => c.providers || [c])
        .map(c => c.provider + ': ' + n(c.captured) + ' captured of ' + n(c.examined) + ' examined in the last pass, '
          + n(c.catalog) + ' in its catalog, ' + n(c.unavailable) + ' unavailable').join('; ');
    },
    get paneLabel() { return this.pane === 'conversations' ? 'Local conversations' : 'Checkouts'; },
    get stashes() {
      const stores = new Set(window.LocalWork ? window.LocalWork.rows(this.snapshot).map(row => row.store) : []);
      return (this.snapshot?.stores || []).filter(store => store.id && stores.has(store.id)).reduce((n, store) => n + (store.stashes || 0), 0);
    },
    sessionHref(session) {
      const captured = this.snapshot?.sessions?.find(s => s.id === session.id);
      return window.LocalWork.sessionUrl(session.id, captured?.path);
    },
    when(value) { return Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString([], { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'time unavailable'; },
    repoUrl(row) { return /^[\w.-]+\/[\w.-]+$/.test(row.repo || '') ? window.RepoAddress.github.repo(row.repo) : ''; },
    // An observation that did not read leaves the one before it on the page. A
    // file that is not there is one the Lenovo has not published yet.
    async load(cause = 'tap') {
      if (this.busy) return;
      this.busy = true; this.error = this.errorTip = this.missing = ''; this.signedOut = false;
      const read = async () => {
        if (!window.LocalWork) await window.gh.load('kits/local-work.js');
        return new window.GH({ token: window.TOKEN, repo: this.store, ref: 'background' }).get(FILE, window.GH.FRESH);
      };
      try {
        const value = JSON.parse((await window.GH.job('Local work: latest observation', cause, read)).text);
        if (value.schema !== 1 || !Array.isArray(value.checkouts)) throw new Error('its format is one this page does not know');
        this.snapshot = value;
      } catch (e) {
        window.__note?.(e, { where: 'alpineComponents/local-work.js', why: 'the latest observation of the Lenovo is not shown' });
        // GitHub answers 404 for a private repository a token cannot reach, as for a file not there.
        const what = this.pane === 'conversations' ? 'Local conversations' : 'Checkouts', none = e?.status === 404 && !this.snapshot;
        if (none && !window.TOKEN) this.signedOut = true;
        else if (none) this.missing = 'No ' + what.toLowerCase() + ' from the Lenovo found in ' + this.store.split('/').pop();
        else this.error = what + ' not read' + (e?.status ? ' (' + e.status + ')' : '') + (this.snapshot ? ', showing those of ' + this.when(this.snapshot.observedAt) : '');
        this.errorTip = window.GH.why(e) + '. The Lenovo writes ' + FILE + (window.TOKEN ? '' : ', which needs a GitHub token to read');
      } finally { this.busy = false; }
    },
  };
  });
});
