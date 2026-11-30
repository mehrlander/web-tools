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
//   - each repo's .web-tools.json `programs[].governs`, read once per repo.
// Check runs are one call per pull request, so they are read on request
// ("Checks"), the way Writes reads deeper history.
//
// A BRANCH IS ONE OF THREE KINDS. A folder branch, claude/docs/<folder with /
// as .> (claude/docs/root for the repo root), is folder staging; an older
// held branch is claude/docs-<topic>; anything else is a working branch that
// also filed a documentation call. The kind is the group head's icon.
//
// A ROW IS ONE CALL: a document on one branch. A document held on two
// branches is two rows, each flagged with the other, which is the case the
// flag exists to surface.
//
// FLAGS, each computed from the reads above:
//   double     the document is held by an open call on another branch too
//   depends    an edit links to a Markdown file the default branch lacks; the
//              branch holding it is named where an open call holds it
//   stale      the branch's latest PR merged or closed and none is open
//   ungoverned the repo declares programs and none governs the path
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
//   cfg.registry()   the registry repo that holds state/docs.json and the
//                    activity cache
(() => {
  const FOLDER = 'claude/docs/';
  const HELD = 'claude/docs-';
  const PAGES = 'https://mehrlander.github.io/web-tools/pages/';
  const KINDS = [
    { key: 'folder', label: 'Folder', icon: 'ph-folder-simple', tip: 'Folder staging: claude/docs/<folder>' },
    { key: 'held', label: 'Held', icon: 'ph-archive', tip: 'An older held branch: claude/docs-<topic>' },
    { key: 'other', label: 'Other', icon: 'ph-git-branch', tip: 'A working branch that filed a documentation call' },
  ];
  const FLAGS = {
    double: { icon: 'ph-copy', tone: 'text-warning', label: 'On two branches' },
    depends: { icon: 'ph-link-break', tone: 'text-warning', label: 'Links ahead of main' },
    stale: { icon: 'ph-hourglass-low', tone: 'text-error', label: 'Stale' },
    ungoverned: { icon: 'ph-compass', tone: 'text-base-content/50', label: 'No program' },
  };

  // 'owner/repo@ref:path' -> { repo, ref, path }
  const parse = (f) => {
    const s = String(f || ''), i = s.indexOf(':');
    if (i < 0) return null;
    const head = s.slice(0, i), path = s.slice(i + 1), at = head.indexOf('@');
    return { repo: at < 0 ? head : head.slice(0, at), ref: at < 0 ? '' : head.slice(at + 1), path };
  };
  const kindOf = (ref) => (ref.startsWith(FOLDER) ? 'folder' : ref.startsWith(HELD) ? 'held' : 'other');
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

  document.addEventListener('alpine:init', () => Alpine.data('docsHeld', (cfg = {}) => ({
    cfg,
    loading: true, error: '',
    calls: [], allCalls: [], docIndex: null, programs: {}, activity: null,
    checks: {}, checksBusy: false,
    by: 'branch', kind: '', flagOnly: false, top: '',
    get token() { return window.TOKEN || window.ghAuth?.resolve?.() || ''; },

    template: `
      <div class="@container flex min-w-0 flex-col gap-3" data-docs-held>
        <p x-show="!loading && !token" class="text-base text-base-content/60">Held documentation reads the private registry: add a token on Repos.</p>
        <div x-show="error" class="alert alert-error px-3 py-2"><i class="ph ph-warning-circle"></i><span x-text="error"></span></div>

        <div class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5">
          <div class="flex shrink-0 items-center gap-0.5 rounded-lg bg-base-200/60 p-0.5" role="tablist" aria-label="Group by" data-slot="frame:subtabs">
            <template x-for="g in [['branch','Branch','ph-git-branch'],['folder','Folder','ph-folder-simple']]" :key="g[0]">
              <button type="button" role="tab" @click="by = g[0]" :aria-selected="by === g[0]"
                      class="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-sm font-medium transition-colors cursor-pointer"
                      :class="by === g[0] ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'">
                <i class="ph text-base" :class="g[2]"></i><span x-text="g[1]"></span>
                <span class="font-mono text-xs opacity-70 tabular-nums" x-text="g[0] === 'branch' ? branchCount : folderCount"></span></button>
            </template>
          </div>
          <div class="flex min-w-0 max-w-full items-center gap-1 overflow-x-auto no-scrollbar" data-slot="frame:count-chips">
            <template x-for="k in kindChips" :key="k.key">
              <button type="button" @click="kind = (kind === k.key ? '' : k.key)" :data-title-tip="k.tip"
                      class="shrink-0 flex items-center gap-1 px-2 py-1 rounded-md text-sm transition-colors cursor-pointer"
                      :class="kind === k.key ? 'bg-base-200 text-base-content' : 'text-base-content/60 hover:text-base-content'">
                <i class="ph text-base" :class="k.icon"></i><span x-text="k.label"></span>
                <span class="font-mono text-xs tabular-nums" x-text="k.count"></span></button>
            </template>
            <button type="button" @click="flagOnly = !flagOnly" x-show="flaggedCount"
                    class="shrink-0 flex items-center gap-1 px-2 py-1 rounded-md text-sm transition-colors cursor-pointer"
                    :class="flagOnly ? 'bg-warning/15 text-base-content' : 'text-base-content/60 hover:text-base-content'">
              <i class="ph ph-flag text-base text-warning"></i><span>Flagged</span>
              <span class="font-mono text-xs tabular-nums" x-text="flaggedCount"></span></button>
          </div>
          <div class="ml-auto flex items-center gap-2 text-sm text-base-content/60">
            <span x-show="loading" class="loading loading-spinner loading-xs"></span>
            <button type="button" @click="readChecks()" :disabled="checksBusy || !prCount"
                    class="flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-base-300 hover:bg-base-200 transition-colors cursor-pointer disabled:opacity-50"
                    :data-title-tip="'Read check runs on ' + prCount + ' open pull requests'">
              <i class="ph text-base" :class="checksBusy ? 'ph-circle-notch animate-spin' : 'ph-seal-check'"></i><span>Checks</span></button>
            <button type="button" class="btn btn-ghost btn-sm btn-square" @click="load(true)" :disabled="loading" aria-label="Read the calls again">
              <i class="ph ph-arrow-clockwise text-lg" :class="loading && 'animate-spin'"></i></button>
          </div>
        </div>

        <div class="flex items-center gap-1 overflow-x-auto no-scrollbar" x-show="tops.length > 1" aria-label="Folder">
          <button type="button" @click="top = ''" class="shrink-0 px-2.5 py-1 rounded-full text-sm cursor-pointer transition-colors"
                  :class="top === '' ? 'bg-base-200 text-base-content' : 'text-base-content/60 hover:text-base-content'">All
            <span class="font-mono text-xs tabular-nums" x-text="queried.length"></span></button>
          <template x-for="t in tops" :key="t.key">
            <button type="button" @click="top = (top === t.key ? '' : t.key)"
                    class="shrink-0 flex items-center gap-1 px-2.5 py-1 rounded-full text-sm cursor-pointer transition-colors"
                    :class="top === t.key ? 'bg-base-200 text-base-content' : 'text-base-content/60 hover:text-base-content'">
              <span class="font-mono" x-text="t.label"></span><span class="font-mono text-xs tabular-nums" x-text="t.count"></span></button>
          </template>
        </div>

        <p x-show="!loading && token && !shown.length" class="text-base text-base-content/60"
           x-text="calls.length ? 'No held document matches.' : 'No documentation is held.'"></p>

        <div class="flex min-w-0 flex-col gap-4" data-pattern="list" data-part="list">
          <template x-for="g in groups" :key="g.key">
            <section class="min-w-0" data-part="group" :data-docs-group="g.key">
              <header class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 border-b border-base-300 pb-1">
                <i class="ph text-lg shrink-0" :class="[g.icon, g.stale ? 'text-error' : 'text-base-content/60']" :data-title-tip="g.tip"></i>
                <span class="font-mono text-base font-medium min-w-0 break-all" x-text="g.label"></span>
                <span x-show="g.repoShort" class="text-sm text-base-content/50" x-text="g.repoShort"></span>
                <span class="font-mono text-xs text-base-content/50 tabular-nums" x-text="g.rows.length"></span>
                <div class="grow"></div>
                <template x-if="g.pr">
                  <a :href="g.pr.href" target="_blank" rel="noopener" class="flex items-center gap-1 text-sm cursor-pointer hover:text-primary"
                     :class="g.pr.tone" :data-title-tip="g.pr.tip">
                    <i class="ph text-base" :class="g.pr.icon"></i><span class="font-mono tabular-nums" x-text="'#' + g.pr.number"></span></a>
                </template>
                <span x-show="g.check" class="flex items-center gap-1 text-sm" :class="g.check?.tone" :data-title-tip="g.check?.tip">
                  <i class="ph text-base" :class="g.check?.icon"></i><span x-text="g.check?.text"></span></span>
                <span x-show="g.drift" class="font-mono text-xs text-base-content/50 tabular-nums" x-text="g.drift"
                      data-title-tip="Commits ahead of and behind the default branch"></span>
                <span x-show="g.age" class="font-mono text-xs text-base-content/50 tabular-nums" x-text="g.age"></span>
                <a x-show="g.branchHref" :href="g.branchHref" target="_blank" rel="noopener" aria-label="Open the branch"
                   class="cursor-pointer hover:opacity-75" data-title-tip="Open the branch">🌿</a>
              </header>
              <template x-for="r in g.rows" :key="r.id">
                <div class="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5 py-1.5 px-1 border-b border-base-200 rounded-sm" data-part="item"
                     :data-docs-row="r.id" :data-key="'call:' + r.id" tabindex="-1"
                     :class="isPicked(r) && 'bg-primary/10'" :aria-current="isPicked(r) ? 'true' : null">
                  <span class="flex w-12 shrink-0 items-center gap-0.5" data-part="meta">
                    <template x-for="f in r.flags" :key="f.key">
                      <i class="ph text-base" :class="[f.icon, f.tone]" :data-title-tip="f.tip" :aria-label="f.tip"></i>
                    </template>
                  </span>
                  <a :href="r.callHref" target="_blank" rel="noopener" class="min-w-0 grow basis-48 cursor-pointer hover:text-primary" data-part="title"
                     :data-title-tip="r.question" @click="if (cfg.select) { $event.preventDefault(); cfg.select(r.id); }">
                    <span class="text-base font-medium" x-text="r.name"></span>
                    <span class="text-sm text-base-content/50 font-mono" x-text="by === 'branch' ? (r.dirLabel === r.branchLabel || (r.branchLabel === '/' && !r.dir) ? '' : r.dirLabel) : r.branchLabel"></span></a>
                  <span class="flex shrink-0 items-center gap-3 text-sm tabular-nums @max-lg:pl-14" data-part="meta">
                    <span class="flex w-16 items-center gap-1" :class="r.verdict.tone" :data-title-tip="r.verdict.tip">
                      <i class="ph text-base" :class="r.verdict.icon"></i><span class="font-mono text-xs" x-text="r.verdict.text"></span></span>
                    <span class="w-32 whitespace-nowrap font-mono text-xs" :data-title-tip="r.delta.tip">
                      <span x-show="r.delta.isNew" class="text-info">new</span>
                      <span x-show="!r.delta.isNew" class="text-error/80" x-text="'−' + r.delta.del"></span>
                      <span x-show="!r.delta.isNew" class="text-success" x-text="'+' + r.delta.add"></span>
                      <span x-show="r.delta.main != null" class="text-base-content/40" x-text="'/' + r.delta.main"></span></span>
                    <span class="w-8 text-right font-mono text-xs text-base-content/50" x-text="r.age" :data-title-tip="'Filed ' + r.created"></span>
                  </span>
                </div>
              </template>
            </section>
          </template>
        </div>
      </div>`,

    init() {
      this.$el.innerHTML = this.template;
      this.$nextTick(() => { if (this.$el.isConnected) Alpine.initTree(this.$el); });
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
      const repos = [...new Set(this.calls.map((c) => parse(c.file).repo))];
      await Promise.all(repos.map(async (repo) => {
        try {
          const g = new window.GH({ token: this.token, repo, ref: 'main' });
          const j = JSON.parse((await g.get('.web-tools.json', fresh ? window.GH.FRESH : {})).text);
          this.programs[repo] = (j.programs || []).filter((p) => p && p.name)
            .map((p) => ({ name: p.name, governs: (p.governs || []).filter((x) => typeof x === 'string') }));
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
        const progs = this.programs[f.repo];
        if (progs && progs.length && !progs.some((pr) => pr.governs.some((g) => f.path === g || (g.endsWith('/') && f.path.startsWith(g))))) {
          flags.push({ key: 'ungoverned', ...FLAGS.ungoverned, tip: 'No program in ' + f.repo + ' governs this path' });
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
        const name = f.path.split('/').pop(), dir = dirOf(f.path);
        const supersedes = (String(c.why || '').match(/supersedes\s+([\w-]+)/) || [])[1] || '';
        return {
          id: c.id, call: c, repo: f.repo, ref: f.ref, path: f.path, kind, name, dir,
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
      const rows = this.rows;
      if (!q) return rows;
      return rows.filter((r) => (r.repo + ' ' + r.ref + ' ' + r.path + ' ' + r.question).toLowerCase().includes(q));
    },
    get kindChips() {
      const rows = this.queried;
      return KINDS.map((k) => ({ ...k, count: rows.filter((r) => r.kind === k.key).length })).filter((k) => k.count);
    },
    get flaggedCount() { return this.queried.filter((r) => r.flags.some((f) => f.key !== 'ungoverned')).length; },
    // The folder pills: a repo's top-level folder, or its root.
    get tops() {
      const by = new Map();
      for (const r of this.queried) by.set(r.top, (by.get(r.top) || 0) + 1);
      const oneRepo = new Set(this.queried.map((r) => r.repo)).size === 1;
      return [...by].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .map(([key, count]) => ({ key, count, label: oneRepo ? key.split(':')[1] : key }));
    },
    get shown() {
      return this.queried.filter((r) => (!this.kind || r.kind === this.kind)
        && (!this.flagOnly || r.flags.some((f) => f.key !== 'ungoverned'))
        && (!this.top || r.top === this.top));
    },
    // The call ids as the list draws them, group by group.
    get order() { return this.groups.flatMap((g) => g.rows.map((r) => r.id)); },
    isPicked(r) { return !!this.cfg.selected && this.cfg.selected() === r.id; },
    get branchCount() { return new Set(this.shown.map((r) => r.repo + '@' + r.ref)).size; },
    get folderCount() { return new Set(this.shown.map((r) => r.repo + ':' + r.dir)).size; },
    get groups() {
      const rows = this.shown, by = new Map();
      for (const r of rows) {
        const key = this.by === 'branch' ? r.repo + '@' + r.ref : r.repo + ':' + r.dir;
        if (!by.has(key)) by.set(key, []);
        by.get(key).push(r);
      }
      const out = [];
      for (const [key, list] of by) {
        const r0 = list[0];
        list.sort((a, b) => b.flags.length - a.flags.length || a.path.localeCompare(b.path));
        const repoShort = r0.repo === 'mehrlander/web-tools' ? '' : r0.repo.split('/')[1];
        if (this.by === 'folder') {
          out.push({ key, rows: list, label: (r0.dir || '') + '/', repoShort, icon: 'ph-folder-simple', tip: 'Folder', sortAt: '' });
          continue;
        }
        const p = this.prOf(r0.repo, r0.ref), k = KINDS.find((x) => x.key === r0.kind);
        const pr = p.open ? { number: p.open.number, href: window.RepoAddress?.github?.pull?.(r0.repo, p.open.number) || '',
                              icon: p.open.draft ? 'ph-git-pull-request' : 'ph-git-pull-request', tone: p.open.draft ? 'text-base-content/60' : 'text-success',
                              tip: (p.open.draft ? 'Draft: ' : 'Open: ') + (p.open.title || '') }
          : p.last ? { number: p.last.number, href: window.RepoAddress?.github?.pull?.(r0.repo, p.last.number) || '',
                       icon: p.last.state === 'merged' ? 'ph-git-merge' : 'ph-git-pull-request', tone: p.last.state === 'merged' ? 'text-secondary' : 'text-error',
                       tip: 'Latest pull request ' + p.last.state + ': ' + (p.last.title || '') }
          : null;
        const ck = this.checks[r0.repo + '@' + r0.ref];
        const check = !ck ? null
          : ck === 'pass' ? { icon: 'ph-check', tone: 'text-success', text: '', tip: 'Checks passing' }
          : ck === 'running' ? { icon: 'ph-circle-notch', tone: 'text-base-content/60', text: '', tip: 'Checks running' }
          : ck.startsWith('fail') ? { icon: 'ph-x', tone: 'text-error', text: ck.split(':')[1], tip: ck.split(':')[1] + ' checks failing' }
          : ck === 'none' ? { icon: 'ph-minus', tone: 'text-base-content/40', text: '', tip: 'No checks on the head commit' }
          : { icon: 'ph-question', tone: 'text-base-content/40', text: '', tip: 'Checks unread' };
        const stale = list.some((r) => r.flags.some((f) => f.key === 'stale'));
        const drift = p.open && (p.open.aheadBy != null) ? '↑' + p.open.aheadBy + ' ↓' + (p.open.behindBy ?? '?') : '';
        const since = p.open?.firstDate || list.map((r) => r.call.created).sort()[0];
        out.push({ key, rows: list, label: branchLabel(r0.ref), repoShort, icon: k.icon,
                   tip: k.tip + (r0.kind === 'other' ? '' : ' · ' + r0.ref), pr, check, stale, drift,
                   age: ago(since), sortAt: since || '',
                   branchHref: PAGES + 'branch.html#gh=' + r0.repo + (p.open ? '&pr=' + p.open.number : '@' + r0.ref) });
      }
      // Folder branches first, then held, then other; inside a kind, the
      // newest first, so the staging in progress leads.
      const rank = (g) => KINDS.findIndex((k) => k.key === g.rows[0].kind);
      return out.sort((a, b) => (this.by === 'branch' ? rank(a) - rank(b) || String(b.sortAt).localeCompare(String(a.sortAt)) : 0)
        || a.label.localeCompare(b.label));
    },
  })));

  window.DocsHeld = { parse, kindOf, branchLabel, wordDelta, linkTargets };
})();
