// tasks.js: the Activity view's Tasks pane (?view=tasks). Every tracker task
// the estate declares, in one list grouped by status, beside Inquiries: the
// two record kinds stay two schemas (skills/tasks/SKILL.md and skills/inquiries/SKILL.md), read side by side.
//
// The trackers come from .web-tools.json: the hub's at the selected revision,
// and, signed in, every estate repository's from the registry's config cache
// (state/configs.json), as the Map's Projects tab reads them. Each tracker's
// board.csv is read once; kits/task-boards.js turns its rows into task rows
// and holds the filters. A tracker whose board.csv is unreadable is named
// under the list, not parsed from its board.md.
//
// Six filter rows narrow the list: tracker (the declaring repository, and its
// project where the tracker is a project's), status (Open by default: on deck,
// in progress or blocked), the row's `project`, size, awaiting and age since
// the last progress entry. A program's tasks are the rows whose `project`
// names it, as the Program view reads them, so the Project row covers it.
// A box filters by words in a task's id or title (data-find-input).
//
// A task's title opens its file on GitHub with the source preview (x-blob).
// A task awaiting a user call links to that call in the Calls view, as the
// Board tab does. Signed in, the inquiry records in the registry's
// inquiries/ (or tracker/inquiries/, where a store has not moved them) are read once, and a task an inquiry names by its id
// carries a chip per record that opens it in the Inquiries pane: the link
// between the two kinds, which stay two schemas.
(() => {
  const HUB = 'mehrlander/web-tools';
  const useRef = () => {
    try { return window.GH?.refFor?.(HUB) || new URLSearchParams(location.search).get('use') || 'main'; }
    catch { return 'main'; }
  };
  const MARK = {
    'in-progress': 'ph-circle-half text-primary', blocked: 'ph-prohibit text-warning',
    backlog: 'ph-circle text-base-content/40', dormant: 'ph-moon text-base-content/40',
    done: 'ph-check-circle text-success',
  };
  const AGE = [['week', 'This week'], ['month', '8 to 20 days'], ['quiet', '21 days on'], ['never', 'Never logged']];

  // The view's reads on arrival run as jobs (gh-boot.js, the job
  // ledger), so the Traffic page can say which calls they made and why.
  const asJob = (name, cause, fn) => window.__job ? window.__job(name, { cause }, fn) : fn();
  document.addEventListener('alpine:init', () => Alpine.data('tasks', () => ({
    description: 'Tasks pane: every tracker task the estate declares, grouped by status, with filters by tracker, status, project, size, awaiting and age.',
    rows: [], loading: true, err: '', missing: [],
    inquiries: {},   // task id -> [{ id, name, status }], the records naming it
    f: { repo: '', status: 'open', project: '', size: '', awaiting: '', age: '' },
    q: '',

    template: `
      <div class="flex flex-col gap-2 pb-8" data-pattern="list">
        <label class="input input-sm flex min-w-0 items-center gap-2 sm:max-w-xs" data-slot="frame:search">
          <i class="ph ph-magnifying-glass text-base-content/40" aria-hidden="true"></i>
          <input type="search" x-model.debounce.150ms="q" data-find-input data-find-noun="task" :data-find-count="shown.length"
                 placeholder="Tasks by id or title" aria-label="Filter tasks" class="grow min-w-0 text-base">
        </label>
        <template x-for="r in filterRows" :key="r.key">
          <div class="flex flex-none items-center gap-2 overflow-x-auto whitespace-nowrap" data-slot="frame:filters" :data-task-filter="r.key">
            <span class="w-16 flex-none text-sm text-base-content/60" x-text="r.label"></span>
            <button class="badge cursor-pointer hover:opacity-75" :class="!f[r.key] ? 'badge-primary' : 'badge-ghost'" @click="f[r.key] = ''">All</button>
            <template x-for="o in r.options" :key="o.value">
              <button class="badge cursor-pointer gap-1 hover:opacity-75" :class="f[r.key] === o.value ? 'badge-primary' : 'badge-ghost'"
                      @click="f[r.key] = f[r.key] === o.value ? '' : o.value"><span x-text="o.label"></span><span class="font-mono text-xs tabular-nums opacity-60" x-text="o.n"></span></button>
            </template>
          </div>
        </template>
        <p x-show="err" class="text-base text-error font-mono" x-text="err"></p>
        <div x-show="loading" class="flex items-center gap-2 py-3 text-base text-base-content/70">
          <span class="loading loading-spinner loading-sm"></span> Reading the trackers</div>
        <p x-show="!loading && rows.length && !shown.length" class="py-4 text-base text-base-content/50">No task matches these filters.</p>
        <template x-for="g in groups" :key="g.status">
          <section class="flex flex-col" data-part="group" :data-task-group="g.status">
            <h3 class="flex items-center gap-2 py-1 text-sm font-semibold uppercase tracking-wide text-base-content/60">
              <span x-text="g.label"></span><span class="badge badge-sm badge-ghost" x-text="g.rows.length"></span></h3>
            <ul class="flex flex-col" data-part="list">
              <template x-for="t in g.rows" :key="t.repo + ':' + t.path">
                <li class="flex items-start gap-2 rounded-lg px-2 py-1.5 hover:bg-base-200/60" data-part="item" data-task-row>
                  <i class="ph mt-1 flex-none text-base" :class="mark(t)" :data-title-tip="g.label"></i>
                  <div class="flex min-w-0 flex-col">
                    <a x-blob="t.repo + '@' + t.ref + ':' + t.path" class="break-words text-base font-medium hover:text-primary" x-text="t.title" data-part="title"></a>
                    <div class="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm text-base-content/60" data-part="meta">
                      <span x-text="t.tracker"></span>
                      <span x-show="t.project" class="font-mono" x-text="t.project"></span>
                      <span x-show="t.size" class="badge badge-sm badge-outline font-mono" x-text="t.size"></span>
                      <span x-show="t.status !== 'done'" class="tabular-nums" x-text="ageText(t)"></span>
                      <a x-show="t.call" href="#" @click.prevent="openCall(t.call)" class="inline-flex items-center gap-1 text-warning link link-hover">
                        <i class="ph ph-tray"></i><span x-text="'Your call: ' + callLabel(t.call)"></span></a>
                      <span x-show="t.awaiting && !t.call" class="text-warning break-words" x-text="'awaiting: ' + t.awaiting"></span>
                      <template x-for="i in (inquiries[t.id] || [])" :key="i.id">
                        <a href="#" @click.prevent="openInquiry(i.id)" class="inline-flex min-w-0 items-center gap-1 cursor-pointer hover:text-primary" data-task-inquiry
                           :data-title-tip="'Inquiry, ' + i.status"><i class="ph ph-seal-question"></i><span class="break-words" x-text="i.name"></span></a>
                      </template>
                    </div>
                  </div>
                </li>
              </template>
            </ul>
          </section>
        </template>
        <p x-show="!loading && missing.length" class="text-sm text-base-content/50" data-tasks-missing
           x-text="'Not read: ' + missing.join(', ') + '. Its board.csv is missing, or its repository is unreadable.'"></p>
      </div>`,

    init() {
      // THE VIEW'S DATA MODEL (kits/view-declarations.js): what one row is and
      // what the rows are built from, for the About tab's Data section and
      // docs/view-models.csv. node/test/view-models.test.mjs holds it to this code.
      window.__shell?.declareView?.('tasks', { model: /* view-model */ {
        row: 'One tracker task.',
        key: 'the repository and task file path',
        sources: [
          { source: '{repo}:{tracker folder}/board.csv', kind: 'file', role: 'base', note: 'One per declared tracker; each CSV row with an id is a task (task-boards.js:79).' },
          { source: 'mehrlander/web-tools:.web-tools.json', kind: 'file', role: 'joined', on: 'the tracker address it declares', note: 'Read at the selected revision. It says which boards to read, and its repository and project label name each task\'s tracker (task-boards.js:62).' },
          { source: 'mehrlander/web-tools-private:state/configs.json', kind: 'file', role: 'joined', on: 'the tracker address each cached manifest declares', note: 'The .web-tools.json of every other estate repository, used the same way.' },
          { source: 'mehrlander/web-tools-private:inquiries/*.md', kind: 'file', role: 'joined', on: 'task id named in the record text', cache: 'indexedDB:web-tools-inquiry-records/blobs', note: 'The chips linking a task to the inquiry records that name it. Falls back to tracker/inquiries/.' },
          { source: 'memory:window.__app.userCallIndex', kind: 'browser', role: 'joined', on: 'user call id in the awaiting value', note: 'The name of the call a task awaits, from the user calls the shell loaded (app/index.html:5328).' },
          { source: 'memory:window.__app.estateHidden', kind: 'browser', role: 'also', note: 'Repositories hidden from the sidebar, whose trackers are left out.' },
          { source: '{repo}:{tracker folder}/tasks/{task id}.md', kind: 'file', role: 'also', note: 'The link target of the task title; its path is the href in board.csv, else this default (task-boards.js:87).' },
          { source: 'mehrlander/web-tools-private:sessions/workthreads/current.json', kind: 'file', role: 'also', note: 'A path constant in the inquiry-records kit; the Tasks component does not read it.' },
        ],
      } /* /view-model */ });
      this.$el.innerHTML = this.template;
      this.$nextTick(() => { if (this.$el.isConnected) Alpine.initTree(this.$el); });
      asJob('Tasks: boards', 'arrival', () => this.start());
    },

    hasToken() { return !!window.__app?.hasToken?.() || !!window.TOKEN; },
    registry() { return window.__app?.REGISTRY_REPO || 'mehrlander/web-tools-private'; },

    async start() {
      try {
        if (!window.TaskBoards) await window.gh.load('kits/task-boards.js');
        if (!window.Csv) await window.gh.load('kits/csv.js');
      } catch (e) { this.err = 'Could not load the pane: ' + (e?.message || e); this.loading = false; return; }
      await this.load();
    },

    // The declaring repositories, then every board they declare, read at once.
    async load() {
      const B = window.TaskBoards, authed = this.hasToken(), token = authed ? window.TOKEN : '';
      this.loading = true; this.err = '';
      try {
        const sources = [];
        const hubRef = useRef();
        sources.push({ repo: HUB, ref: hubRef,
          config: JSON.parse((await new window.GH({ token, repo: HUB, ref: hubRef }).get('.web-tools.json')).text) });
        if (authed) {
          try {
            const path = window.RepoConfigCache?.CACHE_PATH || 'state/configs.json';
            const cache = JSON.parse((await new window.GH({ token, repo: this.registry(), ref: 'main' }).get(path)).text);
            const hidden = window.__app?.estateHidden || [];
            for (const [repo, e] of Object.entries(cache?.repos || {}).sort(([a], [b]) => a.localeCompare(b)))
              if (repo !== HUB && e?.config?.estate === true && !hidden.includes(repo)) sources.push({ repo, ref: 'main', config: e.config });
          } catch { /* the hub's own trackers still read */ }
        }
        const missing = [], rows = [];
        await Promise.all(B.targets(sources).map(async (t) => {
          try {
            const text = (await new window.GH({ token, repo: t.repo, ref: t.ref }).get(t.csv)).text;
            rows.push(...B.rows(window.Csv.rows(text), t));
          } catch { missing.push(t.label); }
        }));
        this.rows = rows;
        this.missing = missing.sort();
        if (!authed) this.err = rows.length ? '' : 'Sign in with a GitHub token to read the estate’s trackers.';
        if (authed) this.loadInquiries(token);
      } catch (e) {
        this.err = 'Trackers unavailable: ' + (e?.message || e);
      } finally { this.loading = false; }
    },

    // The inquiry records, each read whole, matched against the task ids.
    async loadInquiries(token) {
      try {
        if (!window.InquiryRecords) await window.gh.load('kits/inquiry-records.js');
        const R = window.InquiryRecords, gh = new window.GH({ token, repo: this.registry(), ref: 'main' });
        if (!window.UserCalls) await window.gh.load('kits/user-calls.js').catch(() => {});
        const { dir, records: read } = await R.readAll(gh);
        const records = read.map(({ name, text }) => { const row = R.parse(name, text, dir); return row && { ...row, text }; }).filter(Boolean);
        this.inquiries = window.TaskBoards.inquiryLinks([...new Set(this.rows.map((t) => t.id))], records);
      } catch { /* the rows stand without their links */ }
    },
    openInquiry(id) { window.__app?.goInquiries?.({ item: id }); },

    // ── The list ──────────────────────────────────────────────────────────
    words(t) {
      const w = this.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
      const hay = (t.id + ' ' + t.title).toLowerCase();
      return w.every((x) => hay.includes(x));
    },
    get shown() {
      const now = Date.now();
      return this.rows.filter((t) => window.TaskBoards.match(t, this.f, now) && this.words(t));
    },
    // Each getter reads this.rows before the kit, so its first run, made while
    // the kit may still be loading, already depends on the rows.
    get groups() { const s = this.shown; return window.TaskBoards ? window.TaskBoards.groups(s) : []; },

    // Each row's options counted over the rows every other filter passes, so a
    // count says what a tap would show.
    get filterRows() {
      const B = window.TaskBoards;
      if (!this.rows.length || !B) return [];
      const now = Date.now();
      const facet = (key, value, label = (v) => v, order) => {
        const others = { ...this.f, [key]: '' }, n = new Map();
        for (const t of this.rows) if (B.match(t, others, now) && this.words(t)) {
          const v = value(t); n.set(v, (n.get(v) || 0) + 1);
        }
        const rest = [...n.keys()].filter((v) => !order?.includes(v)).sort((a, b) => a.localeCompare(b));
        const keys = [...(order || []).filter((v) => n.has(v)), ...rest];
        return keys.map((v) => ({ value: v, label: label(v), n: n.get(v) }));
      };
      const statusLabel = Object.fromEntries(B.ORDER);
      const status = facet('status', (t) => t.status, (v) => statusLabel[v] || v, B.ORDER.map(([s]) => s));
      const open = status.filter((o) => B.OPEN.includes(o.value)).reduce((s, o) => s + o.n, 0);
      return [
        { key: 'repo', label: 'Tracker', options: facet('repo', (t) => t.tracker) },
        { key: 'status', label: 'Status', options: [{ value: 'open', label: 'Open', n: open }, ...status] },
        { key: 'project', label: 'Project', options: facet('project', (t) => t.project || '-', (v) => v === '-' ? 'None' : v) },
        { key: 'size', label: 'Size', options: facet('size', (t) => t.size || '-', (v) => v === '-' ? 'Unsized' : v, ['XS', 'S', 'M', 'L', 'XL', '?', '-']) },
        { key: 'awaiting', label: 'Awaiting', options: facet('awaiting', (t) => t.awaiting ? 'yes' : 'no', (v) => v === 'yes' ? 'Someone' : 'No one', ['yes', 'no']) },
        { key: 'age', label: 'Last log', options: facet('age', (t) => B.ageBand(t, now), (v) => Object.fromEntries(AGE)[v], AGE.map(([k]) => k)) },
      ];
    },

    mark(t) { return MARK[t.status] || 'ph-circle-dashed text-base-content/40'; },
    ageText(t) {
      const a = window.TaskBoards.age(t);
      return a === null ? 'no progress log' : a + 'd since last log';
    },
    callLabel(id) { return window.__app?.callLabel?.(id) || id; },
    openCall(id) { window.__app?.goWaiting?.(id); },
  })));
})();
