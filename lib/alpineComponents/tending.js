document.addEventListener('alpine:init', function() {
  Alpine.data('tending', function() {
    // The Tending view: findings from the notes store,
    // folded by kits/findings.js.
    const REGISTRY = () => window.__app?.REGISTRY_REPO || 'mehrlander/web-tools-private';
    let onNotes = null;
    return {
      description: 'Tending view: findings from tending passes (work that never reached the owner, questions only the owner can answer, overlapping efforts, and what was settled), each linked to its subjects, with owner actions written back as notes.',

      notes: [],
      loading: false,
      err: '',
      open: {},          // finding id -> details open
      draft: {},         // finding id -> text in its reply box
      busy: '',          // finding id being written
      kind: '',          // the kind shown, by its label; '' is every kind
      unsaved: {},       // finding id -> why its last write did not save

      template: `
        <div class="w-full">
          <div class="flex items-center gap-2 mb-3 flex-wrap">
            <div class="flex items-center gap-0.5 rounded-lg bg-base-200/60 p-0.5 w-fit" role="tablist" data-slot="frame:tabs">
              <button role="tab" @click="setTab('attention')"
                      class="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-base font-medium transition-colors"
                      :class="tab === 'attention' ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'">
                <i class="ph ph-plant text-lg"></i>Open<span class="font-mono text-sm opacity-60" x-text="attention.length"></span></button>
              <button role="tab" @click="setTab('settled')"
                      class="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-base font-medium transition-colors"
                      :class="tab === 'settled' ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'">
                <i class="ph ph-check-circle text-lg"></i>Settled<span class="font-mono text-sm opacity-60" x-text="settled.length"></span></button>
            </div>
            <!-- The kinds in this list, as filters: none pressed shows them all. -->
            <div x-show="kinds.length > 1" class="scroll-strip flex min-w-0 items-center gap-1 overflow-x-auto [scrollbar-width:none] max-sm:order-last max-sm:w-full" role="group" aria-label="Kind" data-at="tending-kinds">
              <template x-for="k in kinds" :key="k.label">
                <button type="button" @click="kind = kind === k.label ? '' : k.label" :aria-pressed="String(kind === k.label)"
                        class="flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 text-sm font-medium"
                        :class="kind === k.label ? 'bg-primary/10 text-primary' : 'bg-base-200/60 text-base-content/70 hover:text-base-content'">
                  <i class="ph text-base" :class="k.icon"></i><span x-text="k.label"></span><span class="font-mono tabular-nums opacity-70" x-text="k.n"></span></button>
              </template>
            </div>
            <template x-if="repoFilter">
              <button @click="clearRepo()" class="badge badge-ghost gap-1 font-mono"
                      :data-title-tip="'Showing findings that touch ' + repoFilter + '; tap to show all'">
                <span x-text="repoFilter.split('/')[1]"></span><i class="ph ph-x"></i></button>
            </template>
            <div class="grow"></div>
            <button class="btn btn-ghost btn-sm btn-square" @click="load('refresh')" :disabled="loading"
                    data-title-tip="Reload findings">
              <i class="ph ph-arrows-clockwise text-lg" :class="loading && 'animate-spin'"></i></button>
          </div>

          <p x-show="!hasToken()" class="text-base text-base-content/60">Set a token (Repos, top right) to read findings.</p>
          <p x-show="err" class="text-base text-error font-mono" x-text="err"></p>
          <div x-show="loading && !notes.length" class="flex justify-center py-12"><span class="loading loading-spinner"></span></div>
          <p data-shown="empty" x-show="!loading && hasToken() && !shown.length && !err" class="text-base text-base-content/50 py-8 text-center"
             x-text="tab === 'attention' ? 'Nothing open.' : 'Nothing settled yet.'"></p>

          <!-- data-pattern and data-part declare this a List and name its
               parts (data/ui-units/codebook.md, "Declaring a pattern in
               markup"); nothing at runtime reads them. -->
          <div data-pattern="list" data-part="list">
            <template x-for="(f, i) in shown" :key="f.id">
              <div>
              <!-- Open findings are sorted by kind, so each kind is named once. -->
              <h2 x-show="tab === 'attention' && (!i || kindOf(shown[i - 1].kind).label !== kindOf(f.kind).label)" data-at="tending-kind"
                  class="flex items-center gap-1.5 text-base font-semibold text-base-content/70" :class="i && 'mt-6'">
                <i class="ph text-lg" :class="kindOf(f.kind).icon"></i><span x-text="kindOf(f.kind).label"></span></h2>
              <article class="py-4 border-t border-base-300/70" :id="'finding-' + f.id" :class="focus === f.id && 'bg-primary/5 -mx-2 px-2 rounded-lg'" data-part="item">
                <!-- The list reads as a list: kind, title, the next step and the
                     subjects. A decision is a user call among the subjects, read
                     and answered in Waiting. A tap opens why it matters, the
                     evidence and the history. -->
                <button @click="toggle(f)" class="w-full text-left" :aria-expanded="!!open[f.id]">
                  <div class="flex items-center gap-1.5 text-sm text-base-content/55 mb-1" data-part="meta">
                    <span x-show="tab !== 'attention'" class="flex items-center gap-1.5"><i class="ph text-base" :class="kindOf(f.kind).icon"></i>
                    <span x-text="kindOf(f.kind).label"></span></span>
                    <template x-if="f.status === 'resolved'"><span class="text-base-content/40">· handled</span></template>
                    <span class="font-mono tabular-nums text-base-content/60" :data-title-tip="'Found ' + f.at.slice(0, 10) + ' by ' + f.author + (f.assessedAt !== f.at ? '; last assessed ' + f.assessedAt.slice(0, 10) : '')"
                          x-text="dates(f)"></span>
                    <div class="grow"></div>
                    <i class="ph text-base text-base-content/40" :class="open[f.id] ? 'ph-caret-up' : 'ph-caret-down'"></i>
                  </div>
                  <h3 class="text-base font-semibold leading-snug" x-text="f.title" data-part="title"></h3>
                </button>

                <!-- The outstanding step stays on the row until someone does it:
                     the assessment being finished is not the work being done. -->
                <template x-if="f.next && f.open">
                  <p class="mt-2 text-base" :class="!open[f.id] && 'line-clamp-2'" data-part="body">
                    <span class="text-sm font-medium text-base-content/55 mr-1.5">Next</span><span x-text="f.next"></span></p>
                </template>
                <template x-if="!f.open">
                  <p class="mt-1.5 flex items-start gap-1.5 text-sm text-base-content/55" data-part="meta">
                    <i class="ph mt-0.5" :class="f.status === 'resolved' ? 'ph-user-check' : 'ph-check'"></i>
                    <span x-text="closedLine(f)"></span></p>
                </template>

                <div class="mt-2.5 flex flex-wrap gap-1.5" data-part="links">
                  <!-- More than a few are counted by type until the row opens. -->
                  <template x-for="t in bulky(f) ? types(f) : []" :key="t.icon">
                    <button type="button" @click="toggle(f)" class="flex cursor-pointer items-center gap-1 rounded-md bg-base-200/70 px-2 py-0.5 text-sm text-base-content/70 hover:text-primary">
                      <i class="ph shrink-0" :class="t.icon"></i><span x-text="t.text"></span></button>
                  </template>
                  <template x-for="s in bulky(f) ? [] : f.subjects" :key="s">
                    <a :href="subjectHref(s)" @click="openSession(s, $event)" :target="subjectHref(s).startsWith('http') ? '_blank' : null"
                       class="flex items-center gap-1 rounded-md bg-base-200/70 px-2 py-0.5 text-sm font-mono text-base-content/70 hover:text-primary max-w-full"
                       :data-title-tip="s">
                      <i class="ph shrink-0" :class="subjectIcon(s)"></i><span class="truncate" x-text="subjectLabel(s)"></span></a>
                  </template>
                </div>

                <template x-if="open[f.id]">
                  <div class="mt-3 space-y-2" data-part="body">
                    <p class="text-base text-base-content/80" x-text="f.why"></p>
                    <template x-if="f.next && !f.open">
                      <p class="text-base text-base-content/60"><span class="text-sm font-medium mr-1.5">Was next</span><span x-text="f.next"></span></p>
                    </template>
                  </div>
                </template>

                <template x-if="open[f.id]">
                  <div class="mt-2 space-y-3">
                    <template x-if="f.evidence.length">
                      <ul class="space-y-1 text-base text-base-content/75 list-disc pl-5" data-part="body">
                        <template x-for="e in f.evidence" :key="e"><li x-text="e"></li></template>
                      </ul>
                    </template>
                    <div data-part="body">
                      <div class="text-sm font-medium text-base-content/55 mb-1">History</div>
                      <ul class="space-y-1">
                        <template x-for="h in f.history" :key="h.id">
                          <li class="text-base"><span class="font-mono text-sm text-base-content/45 mr-1.5" x-text="h.at.slice(0, 10)"></span>
                            <span class="text-sm font-medium mr-1" :class="h.type === 'comment' ? 'text-base-content/55' : 'text-primary'" x-text="historyLabel(h)"></span>
                            <span class="text-base-content/75" x-text="h.type === 'found' ? h.author : said(h)"></span></li>
                        </template>
                      </ul>
                    </div>
                    <div x-show="hasToken()" class="space-y-2">
                      <textarea x-model="draft[f.id]" rows="2" class="textarea textarea-bordered w-full text-base"
                                :placeholder="f.open ? 'What you decided, or a comment' : 'Why it should reopen, or a comment'"></textarea>
                      <div class="flex flex-wrap gap-2" data-part="actions">
                        <template x-if="f.open">
                          <button class="btn btn-sm btn-primary gap-1.5" @click="resolve(f)" :disabled="busy === f.id || !(draft[f.id] || '').trim()"
                                  data-title-tip="Close this finding with your note as the record of what was decided">
                            <i class="ph ph-check"></i>Handled</button>
                        </template>
                        <template x-if="!f.open">
                          <button class="btn btn-sm gap-1.5" @click="reopen(f)" :disabled="busy === f.id">
                            <i class="ph ph-arrow-counter-clockwise"></i>Reopen</button>
                        </template>
                        <button class="btn btn-sm btn-ghost gap-1.5" @click="comment(f)" :disabled="busy === f.id || !(draft[f.id] || '').trim()"
                                data-title-tip="A comment is kept with the finding and does not close it">
                          <i class="ph ph-chat-circle-text"></i>Comment</button>
                      </div>
                      <p x-show="!!unsaved[f.id]" class="text-sm text-error break-words" x-text="unsaved[f.id]" data-tending-unsaved></p>
                    </div>
                  </div>
                </template>
              </article>
              </div>
            </template>
          </div>
        </div>
      `,

      init() {
        window.mountTemplate(this);
        // notes:changed (kits/notes.js) keeps this copy current.
        onNotes = (e) => { if (e.detail?.repo === REGISTRY()) this.take(e.detail.notes); };
        window.addEventListener('notes:changed', onNotes);
        // A finding the address names, on arrival or later, opens and comes up.
        this.$watch(() => !this.loading && this.focus, (id) => { if (id) this.show(id); });
        // Its re-read, declared (kits/view-declarations.js): the FAB's Refresh
        // section and Ctrl or Cmd+R run it. Inquiry refresh-shortcut-k8qopw.
        // THE VIEW'S DATA MODEL (kits/view-declarations.js): what one row is and
        // what the rows are built from, for the FAB sidebar's Data tab and
        // docs/view-models.csv. node/test/view-models.test.mjs holds it to this code.
        window.ViewDeclarations?.declare?.('tending', { model: /* view-model */ {
          shape: 'collection', row: 'One finding from a tending pass, with its replies folded in.',
          key: 'the id of the note that opened the finding',
          sources: [
            { source: 'mehrlander/web-tools-private:notes/notes.jsonl', kind: 'file', role: 'base', note: 'Top-level notes carrying a `finding` object are the rows; replies to them, in the same file, supply the later status, fields and history' },
          ],
        } /* /view-model */ });
        window.ViewDeclarations?.declare?.('tending', { refresh: [{
          label: 'Read the findings again', kind: 're-read', run: () => this.load('refresh') }] });
        this.load();
      },
      destroy() {
        window.removeEventListener('notes:changed', onNotes);
        window.ViewDeclarations?.forget('tending', 'Read the findings again');
      },
      take(notes) { this.notes = notes; },

      hasToken() { return !!window.__app?.hasToken?.(); },
      reg() { return new window.GH({ token: window.TOKEN, repo: REGISTRY(), ref: 'main' }); },

      // The shell owns the address: which list, which finding, and the repo a
      // card sent the reader in with.
      get tab() { return window.__app?.tendingTab === 'settled' ? 'settled' : 'attention'; },
      get focus() { return window.__app?.tendingItem || ''; },
      get repoFilter() { return window.__app?.tendingRepo || ''; },
      setTab(t) { window.__app?.goTending?.({ tab: t === 'settled' ? 'settled' : '' }); },
      clearRepo() { if (window.__app) window.__app.tendingRepo = ''; },

      get findings() { return window.Findings ? window.Findings.fold(this.notes) : []; },
      get filtered() {
        const r = this.repoFilter;
        return r ? this.findings.filter(f => window.Findings.touchesRepo(f, r)) : this.findings;
      },
      get attention() { return window.Findings ? window.Findings.sortOpen(this.filtered.filter(f => f.open)) : []; },
      get settled() { return window.Findings ? window.Findings.sortClosed(this.filtered.filter(f => !f.open)) : []; },
      get listed() { return this.tab === 'settled' ? this.settled : this.attention; },
      // The kinds of the open list, in reading order, each with its count.
      get kinds() {
        const by = new Map();
        for (const f of this.listed) { const k = this.kindOf(f.kind); by.set(k.label, { ...k, n: (by.get(k.label)?.n || 0) + 1 }); }
        return [...by.values()];
      },
      // A kind this list has none of narrows nothing.
      get shown() {
        const on = this.kind && this.kinds.some(k => k.label === this.kind);
        return on ? this.listed.filter(f => this.kindOf(f.kind).label === this.kind) : this.listed;
      },

      load(cause = 'arrival') { if (this.hasToken()) return window.__job('Tending: findings', { cause }, () => this.read()); },
      async read() {
        this.loading = true; this.err = '';
        try {
          if (!window.Notes && window.gh?.load) await window.gh.load('kits/notes.js');
          if (!window.Findings && window.gh?.load) await window.gh.load('kits/findings.js');
          this.notes = await window.Notes.load(this.reg());
        } catch (e) {
          this.err = 'The findings could not be read: ' + window.GH.why(e);
          window.__note?.(e, { where: 'alpineComponents/tending.js', why: 'The findings are shown as last read' });
        } finally { this.loading = false; }
      },

      show(id) {
        this.kind = '';
        this.open[id] = true;
        this.$nextTick(() => document.getElementById('finding-' + id)?.scrollIntoView({ block: 'start' }));
      },
      toggle(f) { this.open[f.id] = !this.open[f.id]; },

      // ── Writing: a comment, a resolution, a reopening ────────────────────
      async write(f, make) {
        const text = (this.draft[f.id] || '').trim();
        this.busy = f.id; this.unsaved[f.id] = '';
        try {
          const gh = this.reg();
          await window.__job('Save a finding', { cause: 'tap' }, async () => {
            const author = await window.Notes.author(gh);
            this.take(await window.Notes.append(gh, make(text, author)));
          });
          this.draft[f.id] = '';
        } catch (e) { this.unsaved[f.id] = 'Not saved: ' + (e?.message || e); }
        finally { this.busy = ''; }
      },
      comment(f) { return this.write(f, (text, author) => window.Notes.make({ about: 'note:' + f.id, text, author })); },
      resolve(f) { return this.write(f, (text, author) => window.Findings.resolution(f.id, text || 'Handled.', author)); },
      reopen(f) { return this.write(f, (text, author) => window.Findings.reopening(f.id, text || 'Reopened.', author)); },

      // ── Labels and links ─────────────────────────────────────────────────
      kindOf(k) { return window.Findings ? window.Findings.kindOf(k) : { label: k, icon: 'ph-lightbulb' }; },
      // What closed a finding, which is the other half of "assessed": nothing
      // was left to do, tending did it, or the owner handled it.
      closedLine(f) {
        const c = f.closedBy;
        if (f.status === 'resolved') return 'Handled' + (c ? ' ' + c.at.slice(0, 10) + (this.said(c) ? ': ' + this.said(c) : '') : '');
        if (c?.did) return 'Done ' + c.at.slice(0, 10) + ': ' + c.did;
        if (c) return 'Settled ' + c.at.slice(0, 10) + (c.text ? ': ' + c.text : '');
        return 'Nothing left to do';
      },
      // A reply's words, less the word a press with an empty box is stored under
      // (Notes.make needs one), which its own label already says.
      said(r) { return ['Handled.', 'Reopened.'].includes(r.text) ? '' : r.text; },
      // When it was found, and the day of a later assessment: Nov 7 → Dec 3.
      dates(f) {
        const day = (at) => { const d = new Date(at), here = d.getFullYear() === new Date().getFullYear(); return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(here ? {} : { year: 'numeric' }) }); };
        const found = day(f.at), last = day(f.assessedAt);
        return found === last ? found : found + ' → ' + last;
      },
      bulky(f) { return f.subjects.length > 4 && !this.open[f.id]; },
      types(f) {
        const NAMES = { pr: 'pull request', branch: ['branch', 'branches'], session: 'session', snag: 'snag', call: 'user call', task: 'task', file: 'file', repo: ['repository', 'repositories'] };
        const by = new Map();
        for (const s of f.subjects) { const t = window.Findings.parse(s).type, was = by.get(t); by.set(t, { icon: this.subjectIcon(s), n: (was?.n || 0) + 1 }); }
        return [...by].map(([t, { icon, n }]) => ({ icon, text: window.plural(n, ...[NAMES[t] || 'link'].flat()) }));
      },
      historyLabel(h) {
        return { found: 'Found', advanced: 'Advanced', settled: 'Settled', resolved: 'Handled',
                 reopened: 'Reopened', comment: 'Comment' }[h.type] || h.type;
      },
      short(repo) { return String(repo || '').split('/')[1] || repo; },
      subjectLabel(s) {
        const p = window.Findings?.parse(s) || {};
        const r = this.short(p.repo);
        if (p.type === 'pr') return r + ' #' + p.number;
        if (p.type === 'branch') return r + ' / ' + window.AssistantMark.shortBranch(p.ref);
        if (p.type === 'session') return 'session ' + p.path.split('/').pop().replace(/\.json$/, '').slice(0, 10);
        if (p.type === 'call') return 'user call ' + p.path.split('/').pop().replace(/\.json$/, '').replace(/^[0-9a-f]{8}-/, '');
        if (p.type === 'snag') return r + ' snag ' + p.fragment;
        if (p.type === 'task') return r + ' task ' + p.path.split('/').pop().replace(/\.md$/, '');
        if (p.type === 'file') return r + ' ' + p.path.split('/').pop();
        return s;
      },
      subjectIcon(s) {
        const t = window.Findings?.parse(s)?.type;
        return { pr: 'ph-git-pull-request', branch: 'ph-git-branch', session: 'ph-terminal-window', snag: 'ph-warning', call: 'ph-tray',
                 task: 'ph-list-checks', file: 'ph-file-text', repo: 'ph-folder' }[t] || 'ph-link';
      },
      // A session opens in place, unless the click asks for a tab of its own.
      openSession(s, e) {
        const p = window.Findings.parse(s);
        if (p.type !== 'session' || !window.__app || e.button > 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        document.dispatchEvent(new CustomEvent('web-tools:open-session', { detail: { id: p.path.split('/').pop().replace(/\.json$/, '').split('-').pop() } }));
      },
      subjectHref(s) {
        const p = window.Findings?.parse(s) || {}, G = window.RepoAddress.github;
        if (p.type === 'pr') return G.pull(p.repo, p.number);
        if (p.type === 'branch') return window.RepoAddress.branch(p.repo, p.ref);
        if (p.type === 'session') return '?view=sessions&item=' + p.path.split('/').pop().replace(/\.json$/, '').split('-').pop();
        if (p.type === 'snag') return G.blob(p.repo, 'main', p.path) + '#' + p.fragment;
        if (p.type === 'call') return window.RepoAddress.page('user-call.html', '#src=' + p.repo + ':' + p.path);
        if (p.path) return G.blob(p.repo, p.ref || 'main', p.path);
        if (p.type === 'repo') return G.repo(p.repo);
        return '#';
      },
    };
  });
});
