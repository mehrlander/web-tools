document.addEventListener('alpine:init', () => {
  const STATES = [
    { key: 'unreadable', label: 'Unreadable', icon: 'ph-warning text-error', note: 'Checkouts the observer could not read' },
    { key: 'changes', label: 'Changes', icon: 'ph-pencil-simple text-warning', note: 'Checkouts with changed or untracked working files' },
    { key: 'ahead', label: 'Ahead', icon: 'ph-arrow-up text-info', note: 'Checkouts with commits not on the checked branch on GitHub' },
    { key: 'behind', label: 'Behind', icon: 'ph-arrow-down', note: 'Checkouts missing commits the default branch has, or diverged from it' },
    { key: 'unconfirmed', label: 'Unconfirmed', icon: 'ph-question', note: 'Checkouts whose publication could not be established: no upstream, a fetch needed, or incomplete history' },
    { key: 'current', label: 'Current', icon: 'ph-check text-success', note: 'Checkouts pushed and level with the default branch, with no working-file changes' },
  ];
  Alpine.data('localWork', () => ({
    snapshot: null, busy: false, error: '', pane: 'checkouts', stateFilter: '',
    async init() {
      // Laid out on the Activity frame (local-work-layout-egsu2t): the
      // segmented tablist, count chips that filter, and caveats in title tips
      // rather than standing prose. The Activity pill row names the view, so
      // the section carries no heading of its own.
      this.$el.innerHTML = `
        <section class="min-w-0 py-3" aria-label="Local work">
          <div class="flex flex-wrap items-center gap-x-3 gap-y-2">
            <div class="flex flex-none items-center gap-0.5 rounded-lg bg-base-200/60 p-0.5" role="tablist" data-slot="frame:tabs" x-show="snapshot">
              <template x-for="p in panes" :key="p.key">
                <button role="tab" @click="pane = p.key" :aria-selected="pane === p.key" :aria-label="p.label" :data-title-tip="p.note" :data-title-tip-lead="p.label"
                        class="flex flex-none items-center gap-1.5 px-1.5 sm:px-3 py-1.5 rounded-md text-base font-medium transition-colors"
                        :class="pane === p.key ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'">
                  <i class="ph text-lg" :class="p.icon"></i><span class="hidden sm:inline" x-text="p.label"></span><span class="font-mono text-sm opacity-60" x-text="p.count"></span></button>
              </template>
            </div>
            <span class="text-sm text-base-content/60 max-sm:order-last max-sm:basis-full" x-text="observation"
                  data-title-tip="File counts describe the Lenovo at the observation time. The inventory keeps no working-file contents, and a pushed branch may still need incorporation."></span>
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
              <div x-show="pane === 'checkouts'">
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
                <template x-for="row in visible" :key="row.id">
                  <article class="border-t border-base-200 py-2.5 min-w-0">
                    <div class="flex items-baseline gap-2 min-w-0">
                      <i class="ph flex-none self-center" :class="stateOf(row).icon" :data-title-tip="stateOf(row).note" :aria-label="stateOf(row).label" role="img"></i>
                      <a x-show="row.repo" class="link font-medium truncate" :href="repoUrl(row)" x-text="row.repo" target="_blank"></a>
                      <span x-show="!row.repo" class="font-medium truncate" x-text="row.path.split('/').pop()"></span>
                      <span class="ml-auto flex-none font-mono text-xs text-base-content/60" x-text="row.checkedAt ? when(row.checkedAt) : ''" :data-title-tip="row.checkedAt ? 'GitHub checked' : 'GitHub comparison has not been recorded'"></span>
                    </div>
                    <p class="font-mono text-xs text-base-content/60 truncate" :data-title-tip="row.scope + '/' + row.path + ' · ' + (row.branch || 'Branch unavailable')" x-text="row.scope + '/' + row.path + ' · ' + (row.branch || 'Branch unavailable')"></p>
                    <div class="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-sm">
                      <span x-text="window.LocalWork.preservation(row)"></span>
                      <span class="text-base-content/70" x-text="window.LocalWork.integration(row)"></span>
                      <span class="font-mono text-xs self-center text-base-content/70" x-text="count(row.changed) + ' changed · ' + count(row.untracked) + ' untracked · ' + count(row.ignored) + ' ignored'"></span>
                    </div>
                    <p class="text-sm font-medium" x-show="row.state !== 'ready' || row.notice" x-text="row.notice || 'Checkout could not be read'"></p>
                    <div class="mt-1 flex flex-col gap-0.5" x-show="(row.sessions || []).length">
                      <template x-for="session in row.sessions || []" :key="session.id">
                        <a class="link text-sm truncate" :href="sessionHref(session)" :data-title-tip="session.title"><i class="ph ph-chat-circle-text"></i> <span x-text="session.provider + ': ' + session.title"></span></a>
                      </template>
                    </div>
                  </article>
                </template>
              </div>
              <div x-show="pane === 'conversations'">
                <div class="mt-3 mb-1 flex flex-wrap items-center gap-1.5" data-slot="frame:count-chips">
                  <template x-for="coverage in snapshot.coverage?.sessions || []" :key="coverage.provider">
                    <span class="shrink-0 flex items-center gap-1.5 rounded-full px-2.5 py-1.5 max-sm:px-2 max-sm:py-0.5 text-sm font-medium transition-colors bg-base-200/60 text-base-content/70"
                          :data-title-tip="(coverage.captured ?? '?') + ' prose records from ' + (coverage.examined ?? '?') + ' examined of ' + (coverage.catalog ?? '?') + ' catalog entries; ' + (coverage.unavailable ?? '?') + ' unavailable' + (coverage.limited ? '; catalog limit reached' : '')">
                      <span x-text="coverage.provider"></span><span class="font-mono opacity-60" x-text="(coverage.captured ?? '?') + '/' + (coverage.examined ?? '?')"></span><i class="ph ph-warning text-warning" x-show="coverage.limited"></i></span>
                  </template>
                </div>
                <template x-for="session in snapshot.sessions || []" :key="session.id">
                  <article class="border-t border-base-200 py-2 min-w-0">
                    <a class="link block truncate" :href="sessionHref(session)" :data-title-tip="session.title" x-text="session.title"></a>
                    <p class="text-xs text-base-content/60" x-text="session.provider + ' · ' + session.ended + ' · ' + session.capture.state + ' (' + session.capture.source + ')'"></p>
                  </article>
                </template>
              </div>
              <div x-show="pane === 'standalone'" class="mt-3">
                <template x-for="item in snapshot.standalone || []" :key="item.scope + ':' + item.path">
                  <article class="border-t border-base-200 py-2 min-w-0">
                    <p class="font-mono text-sm truncate" x-text="item.scope + '/' + (item.path || '')"></p>
                    <p class="text-sm text-base-content/70 line-clamp-2" x-text="item.state === 'unavailable' ? 'Folder unavailable' : item.files + ' immediate files: ' + item.examples.join(', ')"></p>
                  </article>
                </template>
              </div>
            </div>
          </template>
        </section>`;
      this.$nextTick(() => { if (this.$el.isConnected) Alpine.initTree(this.$el); });
      if (!window.LocalWork) await window.gh.load('kits/local-work.js');
      await this.load();
    },
    get store() { return window.__shell?.REGISTRY_REPO || 'mehrlander/web-tools-private'; },
    get sourceUrl() { return window.RepoAddress.github.blob(this.store, 'background', 'state/local-work.json'); },
    get observation() { return this.snapshot ? window.LocalWork.freshness(this.snapshot) + ': ' + this.when(this.snapshot.observedAt) : ''; },
    // The markup mounts before the kit loads, so the row reader waits for it.
    get matched() { return window.LocalWork ? window.LocalWork.rows(this.snapshot, this.activityQuery || '') : []; },
    get visible() { return this.stateFilter ? this.matched.filter(r => this.stateOf(r).key === this.stateFilter) : this.matched; },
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
    get panes() {
      return [
        { key: 'checkouts', label: 'Checkouts', icon: 'ph-git-branch', count: this.matched.length, note: 'Git checkouts observed on the Lenovo' },
        { key: 'conversations', label: 'Conversations', icon: 'ph-chat-circle-text', count: (this.snapshot?.sessions || []).length, note: 'Codex and Gemini conversations captured on the Lenovo' },
        { key: 'standalone', label: 'Standalone files', icon: 'ph-files', count: (this.snapshot?.standalone || []).length, note: 'Folders holding local files outside a discovered checkout. Presence does not establish whether another copy exists online, and ignored files are not automatically disposable.' },
      ];
    },
    get stashes() { return (this.snapshot?.stores || []).reduce((n, s) => n + (s.stashes || 0), 0); },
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
