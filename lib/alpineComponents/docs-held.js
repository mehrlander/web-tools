// docs-held.js — the Docs tab of the app's Calls view: every documentation
// edit held for the owner's sign-off, as one row per document, grouped under
// the branch that holds it. The Calls view (alpineComponents/waiting.js) shows
// the selected call's form beside it.
//
// WHAT IT READS, all of it already kept somewhere cheap:
//   - the open documentation user calls (kits/user-calls.js, web-tools-private
//     user-calls/*.json): one per held document, naming the document on its
//     branch (`file`, owner/repo@branch:path), its edits against `base`, the
//     peeves critic's runs (`review.runs`) and, in `why`, the call it
//     supersedes;
//   - the activity cache the estate already holds (cfg.activity(): per repo,
//     openPRs with head, number, draft, aheadBy, behindBy, firstDate, and
//     branchPRs with each head's latest PR and its state);
//   - the document index (state/docs.json, kits/doc-index.js): each Markdown
//     path on the default branch and its word count, read once;
//   - the programs' watched paths (`programs[].watches` in .web-tools.json,
//     read by RepoAddress.watches), from each call's repo, the hub and the
//     registry, since a program declared in one repo may watch another's
//     files; each read once.
// Check runs are one call per pull request, so they are read on request
// ("Checks"), the way Writes reads deeper history.
//
// GROUPED BY FOLDER, OR BY BRANCH (owner, 2026-11-30: no competing views;
// the branch is a detail shown only when it deviates. Revisited 2026-12-04:
// with ~56 reopened calls over ~32 holding branches, a branch carries its
// calls together, so the list can also group by the branch each call's
// `file` names). The Group toggle beside the sort switches. The choice rides
// in the Calls view's address as &group=folder|branch (the shell's
// waitingGroup), and is also kept in this browser (GROUP_KEY), the default
// for an address that names no grouping. By folder, a group is one folder of
// one repo. Each folder has a staging branch, claude/docs/<folder with / as .>
// (claude/docs/root for the repo root), as skills/hooks/doc-route.py names
// it; the group head carries that branch's facts: its pull request, commits
// ahead and behind, age, checks once read, and whether it is stale.
//
// By branch, a group is one repo@branch, its head the branch's short name
// (claude/ dropped), its count, and that branch's pull request facts; the
// groups run largest first, each group's rows in the sort's order. A branch
// head holding more than one call also offers "Release all N" (one call has
// its own Release on its card): after a confirming tap it releases each
// call in the group in turn through UserCallForm.releaseCall, which reads the
// document and sends the answer exactly as the call form's Release does, and
// reports each call that failed on its row.
//
// A ROW IS ONE CALL: a document on one branch. In a repo that stages by
// folder (STAGED: mehrlander/web-tools, where skills/hooks/doc-route.py
// runs), a call held anywhere but its folder's staging branch (an older
// claude/docs-<topic> branch, or a working branch) is marked "Not on its
// folder branch", the branch named in the marker's tip. Other repos' calls,
// and web-tools-private's READMEs, which doc-route.py does not count as
// documentation, are never marked: the rule is the repo, not doc-route.py's
// documentation test, which needs governing-docs.py's walk of the tree. A document held on two branches is two rows, each flagged
// with the other.
//
// FLAGS, each computed from the reads above; every one but `unwatched`
// counts toward Flagged:
//   offbranch  the call's branch is not its folder's staging branch
//   double     the document is held by an open call on another branch too
//   depends    an edit links to a Markdown file the default branch lacks; the
//              branch holding it is named where an open call holds it
//   stale      the branch's latest PR merged or closed and none is open
//   unwatched  some program watches paths in the repo, and none this one
// Not yet computed, since each costs a call per branch: a branch with no merge
// base, and a link target that is not Markdown.
//
// Mounted by estate.js as x-data="docsHeld(cfg)":
//   cfg.activity()   an activity cache, { 'owner/repo': entry }; a host
//                    without one (the Calls view) leaves it out, and
//                    the pane reads state/activity.json from the registry once,
//                    leaving the PR columns and the stale flag empty if that
//                    read fails
//   cfg.query()      a query, applied to path, branch and question
//   cfg.select(id)   a row was tapped: the host shows call `id`; without it a
//                    row opens the call's page
//   cfg.selected()   the call id the host shows, marked in the list
//   cfg.onRows(ids)  the call ids in the order the list draws them, on change
//   cfg.keep(call)   whether a call belongs in the list (the Calls view's
//                    &session= filter); without it every call does
//   cfg.onAnswer(id, entry)  a group release answered call `id`
//   cfg.registry()   the registry repo that holds state/docs.json and the
//                    activity cache
(() => {
  const FOLDER = 'claude/docs/';
  // The repos whose documentation is staged by folder.
  const STAGED = new Set(['mehrlander/web-tools']);
  const HELD = 'claude/docs-';
  const PAGES = 'https://mehrlander.github.io/web-tools/pages/';
  // The list's grouping, 'folder' or 'branch', kept per browser.
  const GROUP_KEY = 'web-tools:docs-held:group';
  const GROUPS = ['folder', 'branch'];
  const readGroup = () => {
    const a = window.__app?.waitingGroup;
    if (GROUPS.includes(a)) return a;
    try { return localStorage.getItem(GROUP_KEY) === 'branch' ? 'branch' : 'folder'; } catch { return 'folder'; }
  };
  const FLAGS = {
    offbranch: { icon: 'ph-git-fork', tone: 'text-warning', label: 'Not on its folder branch' },
    double: { icon: 'ph-copy', tone: 'text-warning', label: 'On two branches' },
    depends: { icon: 'ph-link-break', tone: 'text-warning', label: 'Links ahead of main' },
    stale: { icon: 'ph-hourglass-low', tone: 'text-error', label: 'Stale' },
    unwatched: { icon: 'ph-compass', tone: 'text-base-content/50', label: 'Unwatched' },
  };

  // 'owner/repo@ref:path' -> { repo, ref, path }
  const parse = (f) => {
    const s = String(f || ''), i = s.indexOf(':');
    if (i < 0) return null;
    const head = s.slice(0, i), path = s.slice(i + 1), at = head.indexOf('@');
    return { repo: at < 0 ? head : head.slice(0, at), ref: at < 0 ? '' : head.slice(at + 1), path };
  };
  const kindOf = (ref) => (ref.startsWith(FOLDER) ? 'folder' : ref.startsWith(HELD) ? 'held' : 'other');
  // A folder's staging branch, as doc-route.py names it: '' is the root.
  const folderBranch = (dir) => FOLDER + (dir ? dir.replace(/\//g, '.') : 'root');
  // What a branch holds, in a reader's words: a folder branch is its folder.
  const branchLabel = (ref) => {
    if (ref.startsWith(FOLDER)) { const f = ref.slice(FOLDER.length); return f === 'root' ? '/' : f.replace(/\./g, '/') + '/'; }
    if (ref.startsWith(HELD)) return ref.slice(HELD.length);
    return ref;
  };
  const dirOf = (p) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');
  const words = (t) => String(t || '').split(/\s+/).filter(Boolean);
  // Words removed and added by one edit: a word-level LCS, falling back to
  // the two counts when the pair is too long to align cheaply.
  function wordDelta(from, to) {
    const a = words(from), b = words(to);
    if (a.length * b.length > 250000) return { del: a.length, add: b.length };
    const m = a.length, n = b.length, row = new Uint16Array(n + 1);
    for (let i = 1; i <= m; i++) {
      let prev = 0;
      for (let j = 1; j <= n; j++) {
        const keep = row[j];
        row[j] = a[i - 1] === b[j - 1] ? prev + 1 : Math.max(row[j], row[j - 1]);
        prev = keep;
      }
    }
    const same = row[n];
    return { del: m - same, add: n - same };
  }
  // A link target in an edit's new text, as a path in the document's repo.
  function linkTargets(text, docPath, repo) {
    const out = new Set(), dir = dirOf(docPath);
    for (const m of String(text || '').matchAll(/\]\(([^)\s]+)\)/g)) {
      let t = m[1].replace(/[#?].*$/, '');
      if (!t) continue;
      const gh = t.match(/^https:\/\/github\.com\/([^/]+\/[^/]+)\/(?:blob|tree)\/[^/]+\/(.+)$/);
      if (gh) { if (gh[1] !== repo) continue; t = gh[2]; }
      else if (/^[a-z]+:/i.test(t)) continue;
      else if (t.startsWith('/')) t = t.slice(1);
      else t = (dir ? dir + '/' : '') + t;
      const parts = [];
      for (const p of t.split('/')) { if (p === '..') parts.pop(); else if (p && p !== '.') parts.push(p); }
      out.add(parts.join('/'));
    }
    return [...out];
  }
  const ago = (iso) => {
    const ms = Date.now() - Date.parse(iso || '');
    if (!isFinite(ms)) return '';
    const h = ms / 36e5;
    return h < 1 ? Math.max(1, Math.round(ms / 6e4)) + 'm' : h < 48 ? Math.round(h) + 'h' : Math.round(h / 24) + 'd';
  };

  const CONTROLS = `
        <!-- ONE ROW OF CONTROLS (owner, 2026-12-01: too much space above and
             below them): Flagged, the folder pills scrolling sideways, the
             sort, then Checks and the refresh, Checks an icon below sm. A
             host that names a slot (cfg.bar) gets the row there, above its
             list and detail, as the Inquiries view seats its pill rows; a
             folder pill is the repo's mark and the folder. -->
        <div class="flex min-w-0 items-center gap-1" data-slot="frame:count-chips" data-docs-controls>
          <button type="button" @click="flagOnly = !flagOnly" x-show="flaggedCount"
                  class="shrink-0 flex items-center gap-1 px-2 py-0.5 rounded-md text-sm transition-colors cursor-pointer"
                  :class="flagOnly ? 'bg-warning/15 text-base-content' : 'text-base-content/60 hover:text-base-content'">
            <i class="ph ph-flag text-base text-warning"></i><span class="max-sm:hidden">Flagged</span>
            <span class="font-mono text-xs tabular-nums" x-text="flaggedCount"></span></button>
          <div class="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto no-scrollbar" x-show="tops.length > 1" aria-label="Folder">
            <button type="button" @click="top = ''" class="shrink-0 px-2.5 py-0.5 rounded-full text-sm cursor-pointer transition-colors"
                    :class="top === '' ? 'bg-base-200 text-base-content' : 'text-base-content/60 hover:text-base-content'">All
              <span class="font-mono text-xs tabular-nums" x-text="queried.length"></span></button>
            <template x-for="t in tops" :key="t.key">
              <button type="button" @click="top = (top === t.key ? '' : t.key)" :data-title-tip="t.repo + ': ' + t.folder"
                      class="shrink-0 flex items-center gap-1 px-2.5 py-0.5 rounded-full text-sm cursor-pointer transition-colors"
                      :class="top === t.key ? 'bg-base-200 text-base-content' : 'text-base-content/60 hover:text-base-content'">
                <span class="inline-flex shrink-0" x-html="markOf(t.repo)"></span>
                <span class="font-mono" x-text="t.folder"></span><span class="font-mono text-xs tabular-nums" x-text="t.count"></span></button>
            </template>
          </div>
          <div class="ml-auto flex shrink-0 items-center gap-1 text-sm text-base-content/60">
            <span x-show="loading" class="loading loading-spinner loading-xs"></span>
            <button type="button" @click="setGroup(group === 'branch' ? 'folder' : 'branch')" data-docs-group-by :data-group="group"
                    class="btn btn-ghost btn-sm gap-1.5 px-2 font-normal" aria-label="Group by"
                    :data-title-tip="group === 'branch' ? 'Grouped by the branch holding each call; tap to group by folder' : 'Grouped by folder; tap to group by the branch holding each call'">
              <i class="ph text-base" :class="group === 'branch' ? 'ph-git-branch' : 'ph-folder-simple'"></i>
              <span class="max-sm:hidden" x-text="group === 'branch' ? 'Branch' : 'Folder'"></span></button>
            <button type="button" @click="sort = sort === 'new' ? 'small' : 'new'" data-docs-sort :data-sort="sort"
                    class="btn btn-ghost btn-sm gap-1.5 px-2 font-normal" aria-label="Sort"
                    :data-title-tip="sort === 'new' ? 'Newest folders first; tap for the smallest change first' : 'Smallest change first, by words added and removed; tap for newest first'">
              <i class="ph text-base" :class="sort === 'new' ? 'ph-clock-counter-clockwise' : 'ph-sort-ascending'"></i>
              <span class="max-sm:hidden" x-text="sort === 'new' ? 'Newest' : 'Smallest'"></span></button>
            <button type="button" @click="readChecks()" :disabled="checksBusy || !prCount"
                    class="btn btn-ghost btn-sm gap-1.5 px-2 font-normal disabled:opacity-50" aria-label="Read check runs"
                    :data-title-tip="'Read check runs on ' + prCount + ' open pull requests'">
              <i class="ph text-base" :class="checksBusy ? 'ph-circle-notch animate-spin' : 'ph-seal-check'"></i><span class="max-sm:hidden">Checks</span></button>
            <button type="button" class="btn btn-ghost btn-sm btn-square" @click="load(true)" :disabled="loading" aria-label="Read the calls again">
              <i class="ph ph-arrow-clockwise text-lg" :class="loading && 'animate-spin'"></i></button>
          </div>
        </div>

`;

  document.addEventListener('alpine:init', () => Alpine.data('docsHeld', (cfg = {}) => ({
    cfg,
    loading: true, error: '',
    calls: [], allCalls: [], docIndex: null, programs: {}, activity: null,
    checks: {}, checksBusy: false, _onGroup: null,
    flagOnly: false, top: '', sort: 'new', group: readGroup(),
    // A branch group's release: rel[groupKey] = { ask, busy, at, ok, fail },
    // and relErr[callId] the message a failed release left on its row.
    rel: {}, relErr: {},
    get token() { return window.TOKEN || window.ghAuth?.resolve?.() || ''; },

    template: `
      <div class="@container flex min-w-0 flex-col gap-2" data-docs-held>
        <p x-show="!loading && !token" class="text-base text-base-content/60">Held documentation reads the private registry: add a token on Repos.</p>
        <div x-show="error" class="alert alert-error px-3 py-2"><i class="ph ph-warning-circle"></i><span x-text="error"></span></div>

<!--CONTROLS-->
        <p x-show="!loading && token && !shown.length" class="text-base text-base-content/60"
           x-text="calls.length ? 'No held document matches.' : 'No documentation is held.'"></p>

        <div class="flex min-w-0 flex-col gap-2" data-pattern="list" data-part="list">
          <template x-for="g in groups" :key="g.key">
            <section class="min-w-0" data-part="group" :data-docs-group="g.key">
              <!-- One size for the list (html-style rules 6 and 7): names in
                   text-base, a path in mono only because it is one, and the
                   facts beside it in text-sm. A row sits one step in, under
                   the folder icon, and its flags follow its name rather than
                   holding a column a flagless row would leave empty. Below a
                   24rem list (@max-sm), a row's facts and a head's cluster
                   always take a line of their own, right-aligned, so rows
                   do not wrap by how long a name happens to be. The
                   delta and the age hold a floor width, right-aligned, so the
                   verdict circle stands in one column down the list. Grouped
                   by branch, the head names the branch, so a row does not. -->
              <header class="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0 border-b border-base-300 pb-0.5 text-sm">
                <i class="ph shrink-0 self-center text-base" :class="[g.branch ? 'ph-git-branch' : 'ph-folder-simple', g.stale ? 'text-error' : 'text-base-content/60']" :data-title-tip="g.tip"></i>
                <span class="min-w-0 break-all font-mono font-medium text-base-content" x-text="g.label"></span>
                <span x-show="g.repoShort" class="text-base-content/60" x-text="g.repoShort"></span>
                <span class="tabular-nums text-base-content/60" x-text="g.rows.length"></span>
                <span class="ml-auto flex flex-wrap items-baseline justify-end gap-x-2 text-base-content/60 @max-sm:w-full">
                  <template x-if="g.pr">
                    <a :href="g.pr.href" target="_blank" rel="noopener" class="inline-flex items-baseline gap-1 cursor-pointer hover:text-primary"
                       :class="g.pr.tone" :data-title-tip="g.pr.tip">
                      <i class="ph self-center" :class="g.pr.icon"></i><span class="tabular-nums" x-text="'#' + g.pr.number"></span></a>
                  </template>
                  <span x-show="g.check" class="inline-flex items-baseline gap-1" :class="g.check?.tone" :data-title-tip="g.check?.tip">
                    <i class="ph self-center" :class="g.check?.icon"></i><span x-text="g.check?.text"></span></span>
                  <span x-show="g.drift" class="tabular-nums whitespace-nowrap" x-text="g.drift"
                        data-title-tip="Commits ahead of and behind the default branch"></span>
                  <span x-show="g.age" class="tabular-nums" x-text="g.age"></span>
                  <a x-show="g.branchHref" :href="g.branchHref" target="_blank" rel="noopener" aria-label="Open the branch"
                     class="cursor-pointer hover:opacity-75" data-title-tip="Open the branch">🌿</a>
                  <template x-if="g.branch && token && (g.rows.length > 1 || rel[g.key])">
                    <span class="inline-flex items-center gap-1" data-docs-release>
                      <span x-show="rel[g.key]?.busy" class="tabular-nums" x-text="'Releasing ' + (rel[g.key]?.at || 0) + '/' + g.rows.length"></span>
                      <span x-show="!rel[g.key]?.busy && rel[g.key]?.fail" class="text-error tabular-nums"
                            x-text="(rel[g.key]?.ok || 0) + ' released, ' + (rel[g.key]?.fail || 0) + ' failed'"></span>
                      <button type="button" x-show="!rel[g.key]?.ask && !rel[g.key]?.busy" @click="askRelease(g)" data-docs-release-all
                              class="cursor-pointer whitespace-nowrap text-sm hover:text-primary" :data-title-tip="'Release every call held on ' + g.ref + ', one by one, each as its own Release would'"
                              x-text="'Release all ' + g.rows.length"></button>
                      <template x-if="rel[g.key]?.ask && !rel[g.key]?.busy">
                        <span class="inline-flex items-center gap-1">
                          <button type="button" class="btn btn-primary btn-sm" @click="releaseGroup(g)" data-docs-release-confirm
                                  x-text="'Release ' + g.rows.length + (g.rows.length === 1 ? ' call' : ' calls')"></button>
                          <button type="button" class="btn btn-ghost btn-sm" @click="rel[g.key] = { ...rel[g.key], ask: false }">Cancel</button>
                        </span>
                      </template>
                    </span>
                  </template>
                </span>
              </header>
              <template x-for="r in g.rows" :key="r.id">
                <div class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0 py-0.5 pl-6 pr-1 border-b border-base-200 rounded-sm" data-part="item"
                     :data-docs-row="r.id" :data-key="'call:' + r.id" tabindex="-1"
                     :class="isPicked(r) && 'bg-primary/10'" :aria-current="isPicked(r) ? 'true' : null">
                  <a :href="r.callHref" target="_blank" rel="noopener" class="min-w-0 cursor-pointer text-base hover:text-primary" data-part="title"
                     :data-title-tip="r.question" :data-title-tip-lead="r.path" @click="if (cfg.select) { $event.preventDefault(); cfg.select(r.id); }">
                    <span x-text="r.name"></span>
                    <span x-show="r.off && group !== 'branch'" class="text-sm text-base-content/60" x-text="r.branchLabel"></span></a>
                  <template x-for="f in r.flags" :key="f.key">
                    <i class="ph text-base" :class="[f.icon, f.tone]" :data-title-tip="f.tip" :aria-label="f.tip" data-part="meta"></i>
                  </template>
                  <span class="ml-auto flex items-center justify-end gap-x-2 text-sm tabular-nums text-base-content/70 @max-sm:w-full" data-part="meta">
                    <span class="inline-flex items-center gap-0.5" :class="r.verdict.tone" :data-title-tip="r.verdict.tip">
                      <i class="ph" :class="r.verdict.icon"></i><span x-text="r.verdict.text"></span></span>
                    <span class="min-w-[5ch] whitespace-nowrap text-right" :data-title-tip="r.delta.tip">
                      <span x-show="r.delta.isNew" class="text-info">new</span>
                      <span x-show="!r.delta.isNew" class="text-error" x-text="'−' + r.delta.del"></span>
                      <span x-show="!r.delta.isNew" class="text-success" x-text="'+' + r.delta.add"></span>
                      <span x-show="r.delta.main != null" class="text-base-content/60" x-text="'/' + r.delta.main"></span></span>
                    <span class="min-w-[3ch] text-right text-base-content/60" x-text="r.age" :data-title-tip="'Filed ' + r.created"></span>
                  </span>
                  <span x-show="relErr[r.id]" class="w-full text-sm text-error" data-docs-release-err x-text="relErr[r.id]"></span>
                </div>
              </template>
            </section>
          </template>
        </div>
      </div>`,

    init() {
      const bar = this.cfg.bar ? '<template x-teleport="' + this.cfg.bar + '">' + CONTROLS + '</template>' : CONTROLS;
      this.$el.innerHTML = this.template.replace('<!--CONTROLS-->', bar);
      this.$nextTick(() => { if (this.$el.isConnected) Alpine.initTree(this.$el); });
      // An address naming a grouping while the list is mounted (goWaiting).
      this._onGroup = (e) => { if (GROUPS.includes(e.detail?.group)) this.group = e.detail.group; };
      document.addEventListener('web-tools:waiting-group', this._onGroup);
      if (this.cfg.onRows) this.$watch(() => this.order.join('\n'), () => this.cfg.onRows(this.order));
      this.load();
    },

    async load(fresh = false) {
      if (!this.token) { this.loading = false; return; }
      this.loading = true; this.error = '';
      try {
        if (!window.UserCalls) await window.gh?.load?.('kits/user-calls.js');
        const all = await window.UserCalls.list({ token: this.token, fresh });
        this.allCalls = all;
        this.calls = all.filter((c) => c.open && c.kind === 'documentation' && parse(c.file)?.ref);
      } catch (e) { this.error = 'User calls: ' + (e?.message || e); }
      this.loading = false;
      // The slower reads fill flags in as they land; the list draws first.
      this.readDocIndex(fresh);
      this.readPrograms(fresh);
      if (!this.cfg.activity) this.readActivity(fresh);
    },
    async readActivity(fresh) {
      try {
        const reg = new window.GH({ token: this.token, repo: this.cfg.registry?.() || 'mehrlander/web-tools-private', ref: 'main' });
        this.activity = JSON.parse((await reg.get('state/activity.json', fresh ? window.GH.FRESH : {})).text).repos || null;
      } catch { this.activity = null; }
    },
    async readDocIndex(fresh) {
      try {
        const reg = new window.GH({ token: this.token, repo: this.cfg.registry?.() || 'mehrlander/web-tools-private', ref: 'main' });
        const j = JSON.parse((await reg.get('state/docs.json', fresh ? window.GH.FRESH : {})).text);
        const idx = {};
        for (const [repo, e] of Object.entries(j.repos || {})) {
          const m = new Map();
          for (const [dir, files] of Object.entries(e.dirs || {})) {
            if (!files || typeof files !== 'object' || Array.isArray(files)) continue;
            for (const [name, v] of Object.entries(files)) m.set(dir ? dir + '/' + name : name, Array.isArray(v) ? v[0] : null);
          }
          idx[repo] = m;
        }
        this.docIndex = idx;
      } catch { this.docIndex = null; }
    },
    async readPrograms(fresh) {
      const repos = [...new Set([...this.calls.map((c) => parse(c.file).repo), 'mehrlander/web-tools',
        this.cfg.registry?.() || 'mehrlander/web-tools-private'].filter(Boolean))];
      await Promise.all(repos.map(async (repo) => {
        try {
          const g = new window.GH({ token: this.token, repo, ref: 'main' });
          const j = JSON.parse((await g.get('.web-tools.json', fresh ? window.GH.FRESH : {})).text);
          this.programs[repo] = (j.programs || []).filter((p) => p && p.name)
            .map((p) => ({ name: p.name, watches: window.RepoAddress.watches(p, repo) }));
        } catch { this.programs[repo] = null; }
      }));
    },
    async readChecks() {
      this.checksBusy = true;
      const prs = this.prList();
      await Promise.all(prs.map(async ({ repo, head }) => {
        try {
          const g = new window.GH({ token: this.token, repo });
          const runs = (await g.req('commits/' + encodeURIComponent(head) + '/check-runs?per_page=50', window.GH.FRESH))?.check_runs || [];
          const bad = runs.filter((r) => ['failure', 'timed_out', 'cancelled', 'action_required'].includes(r.conclusion));
          const going = runs.filter((r) => r.status !== 'completed').length;
          this.checks[repo + '@' + head] = !runs.length ? 'none' : bad.length ? 'fail:' + bad.length : going ? 'running' : 'pass';
        } catch { this.checks[repo + '@' + head] = 'error'; }
      }));
      this.checksBusy = false;
    },

    // ── The rows ────────────────────────────────────────────────────────────
    prOf(repo, ref) {
      const a = (this.cfg.activity ? this.cfg.activity() : this.activity)?.[repo];
      if (!a) return { known: false };
      const open = (a.openPRs || []).find((p) => p.head === ref);
      const last = (a.branchPRs || []).find((p) => p.head === ref);
      return { known: true, open, last };
    },
    prList() {
      const seen = new Map();
      for (const c of this.calls) {
        const f = parse(c.file), p = this.prOf(f.repo, f.ref);
        if (p.open) seen.set(f.repo + '@' + f.ref, { repo: f.repo, head: f.ref });
      }
      return [...seen.values()];
    },
    get prCount() { return this.prList().length; },
    // Every open call as a row, flags and all; filtering happens after.
    get rows() {
      const byDoc = new Map();
      for (const c of this.calls) {
        const f = parse(c.file), k = f.repo + ':' + f.path;
        if (!byDoc.has(k)) byDoc.set(k, []);
        byDoc.get(k).push(f.ref);
      }
      const holder = (repo, path) => {
        const refs = byDoc.get(repo + ':' + path);
        return refs ? refs[0] : '';
      };
      return this.calls.map((c) => {
        const f = parse(c.file), kind = kindOf(f.ref), flags = [];
        const home = folderBranch(dirOf(f.path)), off = STAGED.has(f.repo) && f.ref !== home;
        if (off) {
          const op = this.prOf(f.repo, f.ref).open;
          flags.push({ key: 'offbranch', ...FLAGS.offbranch,
                       tip: 'Not on its folder branch (' + home + '): held on ' + f.ref + (op ? ', pull request #' + op.number : '') });
        }
        const others = [...new Set((byDoc.get(f.repo + ':' + f.path) || []).filter((r) => r !== f.ref))];
        const twice = (byDoc.get(f.repo + ':' + f.path) || []).filter((r) => r === f.ref).length > 1;
        if (others.length || twice) {
          flags.push({ key: 'double', ...FLAGS.double,
                       tip: others.length ? 'Also held on ' + others.join(', ') : 'Two open calls on this branch' });
        }
        const mainDocs = this.docIndex?.[f.repo];
        if (mainDocs) {
          const missing = [];
          for (const e of c.edits || []) {
            for (const t of linkTargets(e.to, f.path, f.repo)) {
              if (!/\.(md|markdown)$/i.test(t) || mainDocs.has(t) || t === f.path) continue;
              const h = holder(f.repo, t);
              if (h !== f.ref) missing.push(t + (h ? ' (held on ' + h + ')' : ' (not on main)'));
            }
          }
          if (missing.length) flags.push({ key: 'depends', ...FLAGS.depends, tip: 'Links to ' + [...new Set(missing)].join('; ') });
        }
        const p = this.prOf(f.repo, f.ref);
        if (p.known && !p.open && p.last && p.last.state !== 'open') {
          flags.push({ key: 'stale', ...FLAGS.stale, tip: 'Its pull request #' + p.last.number + ' ' + p.last.state + ', and none is open' });
        }
        const watched = Object.values(this.programs).flatMap((ps) => (ps || []).flatMap((pr) => pr.watches));
        if (watched.some((w) => w.repo === f.repo) && !window.RepoAddress.watching(watched, f.repo, f.path)) {
          flags.push({ key: 'unwatched', ...FLAGS.unwatched, tip: 'No program watches this path in ' + f.repo });
        }
        // The critic's last verdict on the document.
        const runs = c.review?.runs || [], last = runs[runs.length - 1];
        const verdict = !last ? { icon: 'ph-circle-dashed', tone: 'text-base-content/40', text: '', tip: 'No critic run recorded' }
          : last.verdict === 'pass' ? { icon: 'ph-check-circle', tone: 'text-success', text: runs.length > 1 ? '×' + runs.length : '',
                                        tip: 'The critic passed it, after ' + runs.length + (runs.length === 1 ? ' run' : ' runs') }
          : { icon: 'ph-x-circle', tone: 'text-warning', text: runs.length > 1 ? '×' + runs.length : '',
              tip: 'The critic\'s last of ' + runs.length + (runs.length === 1 ? ' run' : ' runs') + ' was ' + (last.verdict || 'unrecorded') + '; the session answered its trips' };
        let del = 0, add = 0;
        for (const e of c.edits || []) { const d = wordDelta(e.from, e.to); del += d.del; add += d.add; }
        const mainWords = this.docIndex?.[f.repo]?.get(f.path);
        const isNew = !!c.new || (mainDocs && !mainDocs.has(f.path) && !(c.edits || []).length);
        const delta = { del, add, isNew, main: isNew ? null : (mainWords ?? null),
                        tip: isNew ? 'A document the default branch does not hold yet'
                          : (c.edits || []).length + ((c.edits || []).length === 1 ? ' edit: ' : ' edits: ') + del + ' words out, ' + add + ' in'
                            + (mainWords != null ? ', of ' + mainWords + ' on main' : '') };
        const name = window.RepoAddress?.label?.(f.path) || f.path.split('/').pop(), dir = dirOf(f.path);
        const supersedes = (String(c.why || '').match(/supersedes\s+([\w-]+)/) || [])[1] || '';
        return {
          id: c.id, call: c, repo: f.repo, ref: f.ref, path: f.path, kind, name, dir, home, off,
          dirLabel: dir ? dir + '/' : '', branchLabel: branchLabel(f.ref),
          top: f.repo.split('/')[1] + ':' + (f.path.includes('/') ? f.path.split('/')[0] + '/' : '/'),
          question: c.question || '', created: String(c.created || '').slice(0, 16).replace('T', ' '),
          age: ago(c.created), flags, verdict, delta, supersedes,
          callHref: window.UserCalls?.href?.(c) || '',
        };
      });
    },
    get queried() {
      const q = String(this.cfg.query?.() || '').trim().toLowerCase();
      // A repo the estate hides (the registry's .web-tools.json `hidden`)
      // keeps its calls out of the list.
      const rows = this.rows.filter((r) => !window.__app?.isRepoHidden?.(r.repo) && (!this.cfg.keep || this.cfg.keep(r.call)));
      if (!q) return rows;
      return rows.filter((r) => (r.repo + ' ' + r.ref + ' ' + r.path + ' ' + r.question).toLowerCase().includes(q));
    },
    get flaggedCount() { return this.queried.filter((r) => r.flags.some((f) => f.key !== 'unwatched')).length; },
    // The folder pills: a repo's top-level folder, or its root.
    get tops() {
      const by = new Map();
      for (const r of this.queried) by.set(r.top, (by.get(r.top) || 0) + 1);
      const oneRepo = new Set(this.queried.map((r) => r.repo)).size === 1;
      return [...by].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .map(([key, count]) => {
          const [name, folder] = key.split(':'), repo = this.queried.find((r) => r.top === key)?.repo || name;
          return { key, count, repo, folder, label: oneRepo ? folder : key };
        });
    },
    // A repo's mark as the shell draws it (window.__app.repoMarkHtml, from
    // the repo's estateRepos row), else a lock for a private repo and a book
    // for the rest. A method here reaches the shell through window.__app,
    // since `this` holds only this component's scope.
    markOf(repo) {
      const sh = window.__app, row = sh?.estateRepos?.find((x) => x.repo === repo);
      const m = row && typeof sh.repoMarkHtml === 'function' ? sh.repoMarkHtml(row, { cls: 'text-sm' }) : '';
      return m || '<i class="ph ' + (/private/.test(repo) ? 'ph-lock-simple' : 'ph-book-bookmark') + ' text-sm"></i>';
    },
    // A change's size for the "smallest first" sort: words out plus words
    // in. A new document has no edits to weigh, so it sorts last.
    sizeOf(r) { return r.delta.isNew ? Infinity : r.delta.del + r.delta.add; },
    get shown() {
      return this.queried.filter((r) => (!this.flagOnly || r.flags.some((f) => f.key !== 'unwatched'))
        && (!this.top || r.top === this.top));
    },
    // The call ids as the list draws them, group by group.
    get order() { return this.groups.flatMap((g) => g.rows.map((r) => r.id)); },
    isPicked(r) { return !!this.cfg.selected && this.cfg.selected() === r.id; },
    destroy() { document.removeEventListener('web-tools:waiting-group', this._onGroup); },
    // The reader's choice: into the Calls view's address, and kept in this
    // browser as the default for an address that names none.
    setGroup(g) {
      this.group = g === 'branch' ? 'branch' : 'folder';
      // Without storage the choice lasts this visit.
      try { localStorage.setItem(GROUP_KEY, this.group); } catch {}
      const S = window.__app;
      if (S && S.view === 'calls' && S.waitingGroup !== this.group) { S.waitingGroup = this.group; S.syncUrl?.(); }
    },
    // RELEASE ALL, a branch group's: a first tap asks, the second releases
    // each call in the group in turn. Each goes through the call form's own
    // release (UserCallForm.releaseCall), so what is recorded is what that
    // call's Release would record; a failure is left on its row and the rest
    // carry on. A released call leaves the list, as an answered one does.
    askRelease(g) { this.rel[g.key] = { ask: true, busy: false, at: 0, ok: 0, fail: 0 }; },
    async releaseGroup(g) {
      const st = this.rel[g.key];
      if (!st?.ask || st.busy) return;
      const rows = [...g.rows];
      this.rel[g.key] = { ask: false, busy: true, at: 0, ok: 0, fail: 0 };
      if (!window.UserCallForm?.releaseCall && window.gh?.load) await window.gh.load('alpineComponents/user-call-form.js').catch(() => {});
      const F = window.UserCallForm, done = new Set();
      for (const r of rows) {
        const s = this.rel[g.key];
        this.rel[g.key] = { ...s, at: s.at + 1 };
        try {
          if (!F?.releaseCall) throw new Error('the call form did not load');
          const entry = await F.releaseCall(r.call, { token: this.token });
          delete this.relErr[r.id];
          done.add(r.id);
          this.rel[g.key] = { ...this.rel[g.key], ok: this.rel[g.key].ok + 1 };
          // A host that throws here is its own problem, not the release's.
          try { this.cfg.onAnswer?.(r.id, entry); } catch {}
        } catch (e) {
          this.relErr[r.id] = 'Not released: ' + (e?.message || e);
          this.rel[g.key] = { ...this.rel[g.key], fail: this.rel[g.key].fail + 1 };
        }
      }
      this.calls = this.calls.filter((c) => !done.has(c.id));
      this.rel[g.key] = { ...this.rel[g.key], busy: false };
    },
    // The rows in a group, in the sort's order.
    sortRows(list) {
      return list.sort(this.sort === 'small' ? (a, b) => this.sizeOf(a) - this.sizeOf(b) || a.path.localeCompare(b.path)
        : (a, b) => b.flags.length - a.flags.length || a.path.localeCompare(b.path));
    },
    // By branch: one group per repo@branch, largest first.
    get branchGroups() {
      const by = new Map();
      for (const r of this.shown) {
        const key = r.repo + '@' + r.ref;
        if (!by.has(key)) by.set(key, []);
        by.get(key).push(r);
      }
      const out = [];
      for (const [key, list] of by) {
        const r0 = list[0];
        this.sortRows(list);
        const p = this.prOf(r0.repo, r0.ref);
        const pr = p.open ? { number: p.open.number, href: window.RepoAddress?.github?.pull?.(r0.repo, p.open.number) || '',
                              icon: 'ph-git-pull-request', tone: p.open.draft ? 'text-base-content/60' : 'text-success',
                              tip: (p.open.draft ? 'Draft: ' : 'Open: ') + (p.open.title || '') }
          : p.last ? { number: p.last.number, href: window.RepoAddress?.github?.pull?.(r0.repo, p.last.number) || '',
                       icon: p.last.state === 'merged' ? 'ph-git-merge' : 'ph-git-pull-request', tone: p.last.state === 'merged' ? 'text-secondary' : 'text-error',
                       tip: 'Latest pull request ' + p.last.state + ': ' + (p.last.title || '') }
          : null;
        const since = p.open?.firstDate || list.map((r) => r.call.created).sort()[0];
        out.push({ key, rows: list, branch: true, ref: r0.ref, label: r0.ref.startsWith('claude/') ? r0.ref.slice(7) : r0.ref,
                   repoShort: r0.repo === 'mehrlander/web-tools' ? '' : r0.repo.split('/')[1], tip: r0.repo + '@' + r0.ref,
                   pr, check: this.check(this.checks[r0.repo + '@' + r0.ref]),
                   stale: list.some((r) => r.flags.some((f) => f.key === 'stale')),
                   drift: p.open && (p.open.aheadBy != null) ? '↑' + p.open.aheadBy + ' ↓' + (p.open.behindBy ?? '?') : '',
                   age: since ? ago(since) : '',
                   branchHref: PAGES + 'branch.html#gh=' + r0.repo + (p.open ? '&pr=' + p.open.number : '@' + r0.ref) });
      }
      return out.sort((a, b) => b.rows.length - a.rows.length || a.label.localeCompare(b.label));
    },
    // A head's check-run reading, as Checks left it.
    check(ck) {
      return !ck ? null
        : ck === 'pass' ? { icon: 'ph-check', tone: 'text-success', text: '', tip: 'Checks passing' }
        : ck === 'running' ? { icon: 'ph-circle-notch', tone: 'text-base-content/60', text: '', tip: 'Checks running' }
        : ck.startsWith('fail') ? { icon: 'ph-x', tone: 'text-error', text: ck.split(':')[1], tip: ck.split(':')[1] + ' checks failing' }
        : ck === 'none' ? { icon: 'ph-minus', tone: 'text-base-content/40', text: '', tip: 'No checks on the head commit' }
        : { icon: 'ph-question', tone: 'text-base-content/40', text: '', tip: 'Checks unread' };
    },
    get groups() {
      if (this.group === 'branch') return this.branchGroups;
      const rows = this.shown, by = new Map();
      for (const r of rows) {
        const key = r.repo + ':' + r.dir;
        if (!by.has(key)) by.set(key, []);
        by.get(key).push(r);
      }
      const out = [];
      for (const [key, list] of by) {
        const r0 = list[0], home = r0.home;
        this.sortRows(list);
        const repoShort = r0.repo === 'mehrlander/web-tools' ? '' : r0.repo.split('/')[1];
        const label = (r0.dir || '') + '/';
        // The head speaks for the folder's staging branch, and only while a
        // row is held there; a folder whose calls are all elsewhere has
        // nothing on it to describe, and its rows carry their own markers.
        const onHome = list.some((r) => !r.off);
        const p = onHome ? this.prOf(r0.repo, home) : { known: false };
        const pr = p.open ? { number: p.open.number, href: window.RepoAddress?.github?.pull?.(r0.repo, p.open.number) || '',
                              icon: 'ph-git-pull-request', tone: p.open.draft ? 'text-base-content/60' : 'text-success',
                              tip: (p.open.draft ? 'Draft: ' : 'Open: ') + (p.open.title || '') }
          : p.last ? { number: p.last.number, href: window.RepoAddress?.github?.pull?.(r0.repo, p.last.number) || '',
                       icon: p.last.state === 'merged' ? 'ph-git-merge' : 'ph-git-pull-request', tone: p.last.state === 'merged' ? 'text-secondary' : 'text-error',
                       tip: 'Latest pull request ' + p.last.state + ': ' + (p.last.title || '') }
          : null;
        const ck = onHome ? this.checks[r0.repo + '@' + home] : null;
        const check = this.check(ck);
        const stale = list.some((r) => !r.off && r.flags.some((f) => f.key === 'stale'));
        const drift = p.open && (p.open.aheadBy != null) ? '↑' + p.open.aheadBy + ' ↓' + (p.open.behindBy ?? '?') : '';
        const since = onHome ? (p.open?.firstDate || list.filter((r) => !r.off).map((r) => r.call.created).sort()[0]) : '';
        out.push({ key, rows: list, label, repoShort, tip: onHome ? 'Staged on ' + home : 'No call here is on ' + home,
                   pr, check, stale, drift, age: since ? ago(since) : '', sortAt: since || '',
                   size: list.reduce((n, r) => n + this.sizeOf(r), 0),
                   branchHref: onHome ? PAGES + 'branch.html#gh=' + r0.repo + (p.open ? '&pr=' + p.open.number : '@' + home) : '' });
      }
      // The folders staged most recently first, then the folders with
      // nothing on their staging branch, by name.
      // With "smallest first", the folders whose held edits weigh least.
      if (this.sort === 'small') return out.sort((a, b) => a.size - b.size || a.label.localeCompare(b.label));
      return out.sort((a, b) => String(b.sortAt).localeCompare(String(a.sortAt)) || a.label.localeCompare(b.label));
    },
  })));

  window.DocsHeld = { parse, kindOf, folderBranch, branchLabel, wordDelta, linkTargets };
})();
