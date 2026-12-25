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
  // One observation, drawn as one of two panes, named by the host: the
  // checkouts in the gh folder (the Map's Checkouts tab) or the captured
  // Codex and Gemini conversations (the Sessions view's Local tab). They were
  // two tabs of one Activity pane, Local work, until 2026-12-09 (owner).
  Alpine.data('localWork', (pane = 'checkouts') => ({
    snapshot: null, busy: false, error: '', pane: pane === 'conversations' ? 'conversations' : 'checkouts', stateFilter: '', kindFilter: 'user', expanded: {},
    async init() {
      // Count chips that filter, and caveats in title tips rather than
      // standing prose (local-work-layout-egsu2t). The host's tab row names
      // the pane, so the section carries no heading of its own.
      this.$el.innerHTML = `
        <section class="min-w-0 py-3" :aria-label="paneLabel">
          <div class="flex flex-wrap items-center gap-x-3 gap-y-2">
            <span class="text-sm text-base-content/60 max-sm:order-last max-sm:basis-full" x-text="observation"
                  :data-title-tip="pane === 'conversations' ? coverageNote : 'File counts describe the Lenovo at the observation time. The inventory keeps no working-file contents, and a pushed branch may still need incorporation.'"></span>
            <div class="ml-auto flex items-center gap-1">
              <button class="btn btn-sm btn-ghost btn-square" @click="load()" :disabled="busy" aria-label="Read latest" data-title-tip="Read the latest observation"><i class="ph ph-arrow-clockwise text-lg" :class="busy && 'animate-spin'"></i></button>
              <a class="btn btn-sm btn-ghost btn-square" :href="sourceUrl" target="_blank" aria-label="GitHub observation" data-title-tip="The observation file on GitHub"><i class="ph ph-github-logo text-lg"></i></a>
              <a class="btn btn-sm btn-ghost btn-square" href="?view=tending" aria-label="Tending findings" data-title-tip="Tending findings"><i class="ph ph-first-aid-kit text-lg"></i></a>
            </div>
          </div>
          <p class="my-3 text-sm text-error" role="status" x-show="error" x-text="error"></p>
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
                      <i class="ph" :class="s.icon"></i><span class="max-sm:hidden" x-text="s.label"></span><span class="font-mono opacity-60" x-text="s.count"></span></button>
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
                        <i class="ph flex-none" :class="stateOf(group.primary).icon" :data-title-tip="stateOf(group.primary).note" :aria-label="stateOf(group.primary).label" role="img"></i>
                        <a x-show="group.primary.repo" class="link font-medium truncate" :href="repoUrl(group.primary)" x-text="group.name" target="_blank"></a>
                        <span x-show="!group.primary.repo" class="font-medium truncate" x-text="group.name"></span>
                        <button x-show="group.others.length" @click="toggleGroup(group.key)" :aria-expanded="isExpanded(group)"
                                :data-title-tip="group.others.length + (group.others.length === 1 ? ' secondary worktree' : ' secondary worktrees') + (groupAttention(group) ? ' (' + groupAttention(group) + ' needing attention)' : '')"
                                class="btn btn-xs btn-ghost gap-1 px-1.5 font-mono text-xs"
                                :class="groupAttention(group) ? 'text-warning' : 'text-base-content/70'">
                          <i class="ph ph-git-fork"></i><span x-text="group.others.length"></span>
                        </button>
                        <span class="ml-auto flex-none font-mono text-xs text-base-content/60" x-text="group.primary.checkedAt ? when(group.primary.checkedAt) : ''" :data-title-tip="group.primary.checkedAt ? 'GitHub checked' : 'GitHub comparison has not been recorded'"></span>
                      </div>
                      <p class="font-mono text-xs text-base-content/60 truncate" :data-title-tip="group.primary.path + ' · ' + (group.primary.branch || 'Branch unavailable')" x-text="group.primary.path + ' · ' + (group.primary.branch || 'Branch unavailable')"></p>
                      <div class="mt-1 flex flex-wrap items-center gap-x-4 gap-y-0.5 text-sm">
                        <span x-text="window.LocalWork.preservation(group.primary)"></span>
                        <span class="text-base-content/70" x-text="window.LocalWork.integration(group.primary)"></span>
                        <a x-show="rowBranch(group.primary)?.url" class="link text-xs font-medium inline-flex items-center gap-1" :href="rowBranch(group.primary)?.url" target="_blank" rel="noopener noreferrer" :data-title-tip="group.primary.branchStatus?.title || rowBranch(group.primary)?.label"><i class="ph ph-git-pull-request"></i><span x-text="rowBranch(group.primary)?.label"></span></a>
                        <span x-show="rowBranch(group.primary) && !rowBranch(group.primary)?.url" class="text-xs text-base-content/70 inline-flex items-center gap-1" :data-title-tip="group.primary.branchStatus?.title || rowBranch(group.primary)?.label"><i class="ph ph-git-branch"></i><span x-text="rowBranch(group.primary)?.label"></span></span>
                        <span class="font-mono text-xs self-center text-base-content/70" x-text="count(group.primary.changed) + ' changed · ' + count(group.primary.untracked) + ' untracked · ' + count(group.primary.ignored) + ' ignored'"></span>
                      </div>
                      <p class="mt-1 text-xs" x-show="rowSync(group.primary)" :class="rowSync(group.primary)?.tone" x-text="rowSync(group.primary)?.text"></p>
                      <p class="text-sm font-medium" x-show="group.primary.state !== 'ready' || group.primary.notice" x-text="group.primary.notice || 'Checkout could not be read'"></p>
                      <div class="mt-1 flex flex-col gap-0.5" x-show="(group.primary.sessions || []).length">
                        <template x-for="session in group.primary.sessions || []" :key="session.id">
                          <a class="link text-sm truncate" :href="sessionHref(session)" :data-title-tip="session.title"><i class="ph ph-chat-circle-text"></i> <span x-text="session.provider + ': ' + session.title"></span></a>
                        </template>
                      </div>
                    </article>
                    <div class="ml-4 pl-3 border-l border-base-200" x-show="group.others.length && isExpanded(group)" data-slot="worktrees">
                      <template x-for="row in group.others" :key="row.id">
                        <article class="border-t border-base-200/70 py-2 min-w-0">
                          <div class="flex items-center gap-2 min-w-0">
                            <i class="ph flex-none" :class="stateOf(row).icon" :data-title-tip="stateOf(row).note" :aria-label="stateOf(row).label" role="img"></i>
                            <span class="font-medium text-sm truncate" x-text="row.displayName || row.path"></span>
                            <span class="ml-auto flex-none font-mono text-xs text-base-content/60" x-text="row.checkedAt ? when(row.checkedAt) : ''" :data-title-tip="row.checkedAt ? 'GitHub checked' : 'GitHub comparison has not been recorded'"></span>
                          </div>
                          <p class="font-mono text-xs text-base-content/60 truncate" :data-title-tip="row.path + ' · ' + (row.branch || 'Branch unavailable')" x-text="row.path + ' · ' + (row.branch || 'Branch unavailable')"></p>
                          <div class="mt-1 flex flex-wrap items-center gap-x-4 gap-y-0.5 text-sm">
                            <span x-text="window.LocalWork.preservation(row)"></span>
                            <span class="text-base-content/70" x-text="window.LocalWork.integration(row)"></span>
                            <a x-show="rowBranch(row)?.url" class="link text-xs font-medium inline-flex items-center gap-1" :href="rowBranch(row)?.url" target="_blank" rel="noopener noreferrer" :data-title-tip="row.branchStatus?.title || rowBranch(row)?.label"><i class="ph ph-git-pull-request"></i><span x-text="rowBranch(row)?.label"></span></a>
                            <span x-show="rowBranch(row) && !rowBranch(row)?.url" class="text-xs text-base-content/70 inline-flex items-center gap-1" :data-title-tip="row.branchStatus?.title || rowBranch(row)?.label"><i class="ph ph-git-branch"></i><span x-text="rowBranch(row)?.label"></span></span>
                            <span class="font-mono text-xs self-center text-base-content/70" x-text="count(row.changed) + ' changed · ' + count(row.untracked) + ' untracked · ' + count(row.ignored) + ' ignored'"></span>
                          </div>
                          <p class="mt-1 text-xs" x-show="rowSync(row)" :class="rowSync(row)?.tone" x-text="rowSync(row)?.text"></p>
                          <p class="text-sm font-medium" x-show="row.state !== 'ready' || row.notice" x-text="row.notice || 'Checkout could not be read'"></p>
                          <div class="mt-1 flex flex-col gap-0.5" x-show="(row.sessions || []).length">
                            <template x-for="session in row.sessions || []" :key="session.id">
                              <a class="link text-sm truncate" :href="sessionHref(session)" :data-title-tip="session.title"><i class="ph ph-chat-circle-text"></i> <span x-text="session.provider + ': ' + session.title"></span></a>
                            </template>
                          </div>
                        </article>
                      </template>
                    </div>
                  </section>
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
        </section>`;
      this.$nextTick(() => { if (this.$el.isConnected) Alpine.initTree(this.$el); });
      // Its re-read, declared for the view hosting this pane (Sessions' Local
      // tab or Map's Checkouts) while it is mounted, and forgotten when it
      // goes (kits/view-declarations.js). It lists after the host's own.
      this._declaredOn = window.__app?.view || 'page';
      window.ViewDeclarations?.declare?.(this._declaredOn, { refresh: [{
        label: 'Read the latest observation', kind: 're-read', run: () => this.load() }] });
      if (!window.LocalWork) await window.gh.load('kits/local-work.js');
      await this.load();
    },
    destroy() { window.ViewDeclarations?.forget(this._declaredOn, 'Read the latest observation'); },
    get store() { return window.__app?.REGISTRY_REPO || 'mehrlander/web-tools-private'; },
    get sourceUrl() { return window.RepoAddress.github.blob(this.store, 'background', 'state/local-work.json'); },
    get observation() { return this.snapshot ? window.LocalWork.freshness(this.snapshot) + ': ' + this.when(this.snapshot.observedAt) : ''; },
    get scopeNotice() { return window.LocalWork ? window.LocalWork.scopeNotice(this.snapshot) : ''; },
    // The markup mounts before the kit loads, so the row reader waits for it.
    get matched() { return window.LocalWork ? window.LocalWork.rows(this.snapshot, this.activityQuery || '') : []; },
    get visible() { return this.stateFilter ? this.matched.filter(r => this.stateOf(r).key === this.stateFilter) : this.matched; },
    get groups() { return window.LocalWork ? window.LocalWork.groups(this.visible) : []; },
    isExpanded(group) {
      return Boolean(this.stateFilter) || Boolean((this.activityQuery || '').trim()) || Boolean(this.expanded[group.key]);
    },
    toggleGroup(key) {
      this.expanded = { ...this.expanded, [key]: !this.expanded[key] };
    },
    groupAttention(group) {
      return (group.others || []).filter(r => ['unreadable', 'changes', 'ahead'].includes(this.stateOf(r).key)).length;
    },
    rowBranch(row) { return window.LocalWork ? window.LocalWork.branchStatus(row) : null; },
    rowSync(row) { return window.LocalWork ? window.LocalWork.syncStatus(row) : null; },
    // One state per checkout, most pressing first: a checkout that could not
    // be read, working-file changes, commits not yet pushed, then commits the
    // default branch has that the checkout lacks.
    stateOf(row) {
      const main = row.main?.state;
      const key = row.state !== 'ready' ? 'unreadable' : (row.changed || row.untracked) ? 'changes'
        : row.publication === 'local-commits' ? 'ahead' : (main === 'behind' || main === 'diverged') ? 'behind'
        : row.publication === 'pushed' ? 'current' : 'unconfirmed';
      return STATES.find(s => s.key === key);
    },
    get states() {
      return STATES.map(s => ({ ...s, count: this.matched.filter(r => this.stateOf(r).key === s.key).length })).filter(s => s.count);
    },
    // ── The conversations ──────────────────────────────────────────────
    // Newest first, under the view's query, by title, assistant and id. The
    // file lists them in the order they were captured.
    get talks() {
      const words = (this.activityQuery || '').toLowerCase().trim().split(/\s+/).filter(Boolean);
      return (this.snapshot?.sessions || []).filter(s => words.every(w => [s.title, s.provider, s.id].join(' ').toLowerCase().includes(w)))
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
      if (this._titlesOf !== list) { this._titlesOf = list; this._titles = new Map((list || []).map(s => [s.id, s.title])); }
      return this._titles;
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
    count(n) { return Number.isInteger(n) ? n : '?'; },
    sessionHref(session) {
      const captured = this.snapshot?.sessions?.find(s => s.id === session.id);
      return window.LocalWork.sessionUrl(session.id, captured?.path);
    },
    when(value) { return Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString([], { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'time unavailable'; },
    repoUrl(row) { return /^[\w.-]+\/[\w.-]+$/.test(row.repo || '') ? window.RepoAddress.github.repo(row.repo) : ''; },
    async load() {
      if (this.busy) return;
      this.busy = true; this.error = '';
      try {
        const client = new window.GH({ token: window.TOKEN, repo: this.store, ref: 'background' });
        const value = JSON.parse((await client.get('state/local-work.json', window.GH.FRESH)).text);
        if (value.schema !== 1 || !Array.isArray(value.checkouts)) throw new Error('format');
        this.snapshot = value;
      } catch {
        this.error = this.snapshot ? 'The latest observation is unavailable. Showing the previous observation.' : 'No readable local-work observation. Connect GitHub and let the Lenovo companion publish an observation.';
      } finally { this.busy = false; }
    },
  }));
});
