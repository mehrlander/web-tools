// alpineComponents/program.js — one program as a page, at
// ?view=program&program=<name>.
//
// A program organizes work around an ongoing concern (docs/CONSTELLATION.md,
// Projects and research): web-tools-private declares every program under
// `programs` in its .web-tools.json, and the program's folder holds its
// charter as README.md. A program may watch files in other repositories.
// This is the program's own space in the app: a masthead on one line (the program's
// icon, which brings its own tile and opens the shell's anchored menu over every
// program, then its name, its charter, the Map's mark, which opens the app views that
// display it in that same kind of menu, and a read again) beside the program's tab row,
// each tab carrying its count as a badge. The first tab is the charter's plots (its
// `## Plots` table), which this file, the manifest and the address call areas. A tab
// the program has nothing for is left out. With no program named, the view is the list
// on which every program compares with the others.
//
// The shell owns the address (programName, programTab, goProgram and
// goProgramTab in app/index.html), so a tab tap is a history entry and a link
// reopens the tab. A picked plot rides it as &area=.
//
// The declaration is read in kits/programs.js (window.Programs), which loads first.

// THE VIEW'S PARTS IN FILES OF THEIR OWN. This file is the masthead and its tab row,
// the reading of the declaration, the charter, the commits, the inquiries and the
// notes, whose counts the tabs carry, and the Changes and Inquiries tabs. Each part
// below is a file that runs when it is first wanted and joins this component
// (window.viewParts in vanilla-bundle.js says how): a tab as it is shown (its key is
// the part's), the side panel where the pane is wide, the search on the one page
// that carries it, and the rest on a tap. What a part alone draws is read once it
// is open. node/test/program-parts.test.mjs holds the table to the files.
const PROGRAM_PARTS = {
  areas: { path: 'kits/program-plots.js', ns: 'ProgramPlots', what: 'The plots', needs: ['measures'], rests: ['tilesOff'] },
  rail: { path: 'kits/program-rail.js', ns: 'ProgramRail', what: 'The side panel', needs: ['areas'] },
  measures: { path: 'kits/program-measures.js', ns: 'ProgramMeasures', what: 'The measures' },
  talk: { path: 'kits/program-talk.js', ns: 'ProgramTalk', what: 'The messages' },
  memory: { path: 'kits/program-memory.js', ns: 'ProgramMemory', what: 'The memory' },
  progress: { path: 'kits/program-progress.js', ns: 'ProgramProgress', what: 'The progress digests' },
  search: { path: 'kits/program-search.js', ns: 'ProgramSearch', what: 'The session search', doors: ['sfRun'], rests: ['sfClear'] },
  list: { path: 'kits/program-list.js', ns: 'ProgramList', what: 'The list of programs', needs: ['measures'] },
  decks: { path: 'kits/program-decks.js', ns: 'ProgramDecks', what: 'The file reader', ahead: ['kits/swipe-deck.js'],
    doors: ['openCharter', 'openFile', 'syncBoard'] },
};
const PART_SEAT = (...at) => window.partSeat(PROGRAM_PARTS, ...at);
// A tab's place, with the line that says it did not load, in that tab alone.
const TAB_SEAT = (tab) => `<div class="contents" x-show="tabOf(p) === '${tab}'">${PART_SEAT(tab, tab, `openPart('${tab}')`)}</div>`;

document.addEventListener('alpine:init', function() {
  const HUB = 'mehrlander/web-tools', { HOME, dayKey } = window.Programs;
  // This file, as a failed read names it (gh-boot.js, __note).
  const WHERE = 'alpineComponents/program.js';
  // The watched or linked paths read signed out, where GitHub gives a reader
  // 60 calls an hour and Sessions watches nearly eighty.
  const PROGRAM_PUBLIC_PATHS = 8;
  // An area's heat grid: its weeks, a row each, and the pages of a hundred
  // commits read a linked path at most, which a regenerated registry can run
  // past in four weeks.
  const PROGRAM_HEAT_WEEKS = 4, PROGRAM_HEAT_PAGES = 4;
  // The commits the Changes tab draws at first, whole days at a time, and how
  // many the side panel does; each tap on what is left draws RAIL_STEP more.
  const CHANGES_FIRST = 30, RAIL_STEP = 60, RAIL_NONE = Object.freeze([]);
  // The program whose page carries the session search.
  const SESSION_SEARCH = 'sessions';
  // A panel's drawing, by the registry rows it came from and the panel's
  // declaration, so drawing a tile never regroups rows it already grouped.
  const PANEL_VIEWS = new WeakMap();
  const memoPanel = (rows, sig, make) => {
    const raw = window.Alpine?.raw ? window.Alpine.raw(rows) : rows;
    let at = PANEL_VIEWS.get(raw);
    if (!at) PANEL_VIEWS.set(raw, at = new Map());
    if (!at.has(sig)) at.set(sig, make(raw));
    return at.get(sig);
  };
  // The store pathReads keeps per-path commit reads in (the user-calls
  // shaStore, used here as a key to text store), the head a ref is at, and
  // the files two heads differ by: null where GitHub cannot list them all.
  const keptPaths = () => { try { return window.UserCalls?.shaStore?.('wt-program-paths') || null; } catch { return null; } };
  const headOf = async (gh, ref) => /^[0-9a-f]{40}$/i.test(ref) ? ref
    : (await gh.req('git/ref/heads/' + encodeURI(ref)))?.object?.sha || '';
  const changedFiles = async (gh, a, b) => {
    const d = await gh.req('compare/' + a + '...' + b + '?per_page=1');
    const files = Array.isArray(d?.files) ? d.files : null;
    if (!files || d.status === 'behind' || d.status === 'diverged' || files.length >= 300) return null;
    return files.flatMap(f => [f.filename, f.previous_filename].filter(Boolean));
  };
  // The charter's bytes, by repo@ref:path, so the deck shows what the tabs
  // read without a second read.
  const CHARTERS = new Map();
  const { selRef, inlineMd, sheetMarked } = window.MapUi;
  // A day in words, 'Dec 3', with its weekday or its year where asked.
  const DAYS = new Map();
  const dayWords = (at, more = {}) => {
    const k = Object.keys(more).join();
    if (!DAYS.has(k)) DAYS.set(k, new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', ...more }));
    return DAYS.get(k).format(typeof at === 'string' ? new Date(at + 'T12:00:00') : at);
  };
  // The first table under a `## <heading>`, before the next heading of that
  // level or above: its header cells and its rows, cell by cell as written.
  // A cell splits on an unescaped pipe. Null where the section has no table.
  const mdSectionTable = (md, heading) => {
    const lines = String(md || '').split('\n'), want = '## ' + heading.toLowerCase();
    const cells = l => l.trim().replace(/^\||(?<!\\)\|$/g, '').split(/(?<!\\)\|/).map(c => c.trim().replace(/\\\|/g, '|'));
    const at = lines.findIndex(l => l.trim().toLowerCase() === want);
    if (at < 0) return null;
    let i = at + 1;
    while (i < lines.length && !/^#{1,2}\s/.test(lines[i]) && !lines[i].trim().startsWith('|')) i++;
    if (i >= lines.length || !lines[i].trim().startsWith('|')) return null;
    const rows = [];
    for (let j = i + 2; j < lines.length && lines[j].trim().startsWith('|'); j++) rows.push(cells(lines[j]));
    return { head: cells(lines[i]), rows };
  };
  // A document's first paragraph of prose: past any frontmatter, headings,
  // tables, quotes and rules, its lines joined.
  const mdLead = md => (String(md || '').replace(/^---\n[\s\S]*?\n---\n/, '').split(/\n\s*\n/)
    .find(b => b.trim() && !/^\s*(#|\||>|---|```)/.test(b)) || '').replace(/\s+/g, ' ').trim();
  const textOf = html => { const d = document.createElement('div'); d.innerHTML = html || ''; return d.textContent.trim(); };

  const charterText = async p => {
    const ref = p.ref || 'main';
    return (await window.GH.once(CHARTERS, p.repo + '@' + ref + ':' + p.charter,
      () => new window.GH({ token: window.TOKEN, repo: p.repo, ref }).get(p.charter))).text;
  };
  // A charter before it is read.
  const CHARTER = { areas: [], lead: '', sections: [], measureRows: {} };
  const plotRows = table => (table?.rows || []).filter(row => row[0]);

  // A document an area links: its icon by kind, and its name: a folder's
  // whole path, a file's last segment, with its folder where the name is a
  // folder's index (README.md, SKILL.md), which says nothing alone.
  const DOC_ICONS = { md: 'ph-file-text', csv: 'ph-file-csv', json: 'ph-file-code', html: 'ph-file-html', js: 'ph-file-js', mjs: 'ph-file-js', py: 'ph-file-py' };
  const docIcon = path => path.endsWith('/') ? 'ph-folder' : DOC_ICONS[path.split('.').pop().toLowerCase()] || 'ph-file';
  const docName = path => {
    if (path.endsWith('/')) return path;
    const s = path.split('/'), base = s.pop();
    return (/^(README|SKILL|index)\.\w+$/i.test(base) && s.length ? s.pop() + '/' : '') + base;
  };
  // Whether a Measures cell names a file: the path whole, not inside a longer one.
  const namesPath = (cell, path) => new RegExp('(^|[^\\w.-])' + path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![\\w./-])').test(String(cell || ''));

  // The program's own colour and its washes, as the classes of its parts name
  // them; node/build/build-app-css.mjs reads both.
  const pc = 'var(--program)';
  const wash = n => 'color-mix(in_oklab,' + pc + '_' + n + '%,var(--color-base-100))';

  // ── Talk and runs ──────────────────────────────────────────────────────
  // A note on a charter is talk unless it is a run note, the record a program
  // run leaves (skills/programs). A note written with `kind` says which; one
  // written before the field existed is read by its opening, since a note is
  // never edited: "run" within its first 30 characters before a full stop or
  // colon, or a date to open it. A run note that opens another way shows among the
  // talk.
  const RUN_OPENING = /^(?:[^.:\n]{0,30}\brun\b|\d{1,2}\/\d{1,2}\b|\d{4}-\d{2}-\d{2}\b)/i;
  const isRunNote = n => n.kind ? n.kind === 'run' : RUN_OPENING.test(String(n.text || ''));
  // A charter's ## headings, each with the #fragment GitHub gives it.
  const charterSections = md => [...String(md || '').matchAll(/^##\s+(.+?)\s*#*\s*$/gm)].map(m => {
    const label = m[1].replace(/[*`_]/g, '');
    return { label, slug: label.toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, '').trim().replace(/\s/g, '-') };
  });

  Alpine.data('program', function() {
    // The side panel's commits as last drawn, kept by the reads they came
    // from, so a render (a hover's included) never joins them again.
    let railMemo = null;
    // The chart panel-tip's timer and the load of its kit, and the count of
    // reads of the declarations, so only the latest one is drawn.
    let tipT = 0, tipReady = null, runs = 0;
    // Whether there was a token at the last look, and until when a read is
    // Read again's own.
    let signedIn = false, tapped = 0;
    // The commit each repository's branch was at, asked once for both reads.
    const heads = new Map();
    const off = [];
    // Each read runs as a named job (gh-boot.js, the job ledger), so the
    // Traffic page can say which calls the view made and why.
    const job = (name, fn, cause = Date.now() < tapped ? 'tap' : 'arrival') => window.__job('Program: ' + name, { cause }, fn);
    // One read, kept in `store` under `key`: 'loading' while it runs, then 'ok'
    // with what it gives, or 'error' with the failure in words, noted as `what`
    // not shown. `absent` is the state a 404 leaves where the file may not
    // exist, and `none` what the template needs before there is an answer. What
    // is kept is not read again, a failure included, since the page's effect
    // runs on every write here. clear() puts new stores in place of these, so
    // an answer still on its way to an old one is dropped.
    const keep = (store, key, name, what, read, { none = {}, absent = '' } = {}) => {
      if (store[key]) return;
      store[key] = { ...none, state: 'loading' };
      return job(name, async () => {
        try { store[key] = { ...none, state: 'ok', ...await read() }; }
        catch (e) {
          if (absent && e?.status === 404) { store[key] = { ...none, state: absent }; return; }
          store[key] = { ...none, state: 'error', err: window.GH.why(e) };
          window.__note?.(e, { where: WHERE, why: what + ' is not shown' });
        }
      });
    };
    const stores = () => ({
      charters: {}, briefs: {},   // by p.key; a brief is the program's brief.json
      memories: {},               // by p.key: what its standing session has learned
      commits: {}, activity: {},  // by p.key: the watched paths' commits, and the areas'
      measureData: {},            // by the measure's address
      registries: {},             // by repo@ref:path: a panel's registry, { state, rows }
      logs: {},                   // the registry's 'notes' and 'inquiries'
      digests: {},                // the registry's progress files, by path
    });
    const own = {
      description: 'Program view: one declared program, its charter areas, measures, recent changes to the files it watches, open inquiries and charter notes',

      homeSource: null,  // { repo, ref, config }: web-tools-private's declarations at the selected revision
      loading: false,
      error: '',
      visible: !document.hidden,  // a tab opened in the background reads nothing for a page until it is shown
      ...stores(),
      briefOn: false,    // the Plots tab shows the brief in place of the tiles
      login: '', copied: '',
      railOn: false,     // whether the side panel shows beside the tiles (the pane's container query)
      changesLimit: CHANGES_FIRST, // the Changes tab's commits drawn, whole days at a time
      railLimit: RAIL_STEP, // the side panel's, likewise
      hoverArea: '',     // a tile under the pointer, by its area's key
      hoverCommit: null, // a side panel commit under the pointer
      // The chart panel-tip, the Map's contract for a measure's marks: a mark
      // passes its key and the body to show: { title, sub, source, rows:
      // [{ label, icon, n, share, on }], items: [{ key, name, text, file, img,
      // glyph }], html, notes: [text] }; an item's file opens in the deck.
      chartTip: null,
      sfQ: '',           // the session search's query (kits/program-search.js)

      template: `
        <div class="flex flex-col h-full min-h-0 [&_button:enabled]:cursor-pointer" data-program-view x-effect="visible && loadInquiries(); openShown()"
             @sidebar-plot.window="briefOn = false; if (sfQ) sfClear()">
          <div x-show="!!error || !page && (!!name || loading || !hasToken())" class="px-4 sm:px-6 pt-6 flex flex-col items-start gap-2">
            <p x-show="loading" class="text-base text-base-content/50">Loading programs…</p>
            <p x-show="!loading && !!error" x-text="error" class="text-sm text-error" role="status"></p>
            <p x-show="!page && !loading && !error && !!name && hasToken()" class="text-base text-base-content/60" data-program-missing>
              No program is named <span class="font-mono" x-text="name"></span>.</p>
            <p x-show="!loading && !error && !hasToken()" class="text-base text-base-content/60" data-program-locked>
              Programs are declared in web-tools-private. Sign in to read them.</p>
            <button type="button" x-show="!page && !loading && !!name" @click="openList()" class="inline-flex items-center gap-1.5 text-sm text-base-content/60 hover:text-primary">
              <i class="ph ph-gauge"></i><span>Every program</span></button>
          </div>
          ${PART_SEAT('list', 'list', "openPart('list')")}
          <template x-for="p in (page ? [page] : [])" :key="p.key">
            <div class="flex flex-col h-full min-h-0" data-program-page :data-program="p.name" x-effect="visible && loadPage(p)">
              <div class="shrink-0 px-4 sm:px-6 pt-3">
                <!-- The masthead and the tab row share one line where they fit,
                     and the tabs wrap under the masthead where they do not, as
                     the Project view's do. The mark is the program's own icon,
                     whole, since a program's mark brings its own tile
                     (docs/favicons/README.md); a stock glyph sits on a neutral
                     tile. The mark opens the switcher: every program in the
                     shell's anchored menu, and nothing else. Then the name, its
                     charter (opened in the deck), its views and a read
                     again. -->
                <!-- The title block wraps by a basis and grows back to its own
                     width, so where the line is tight the repository's name
                     truncates first; the refresh rides in it, so no line holds
                     only that. -->
                <div class="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <div class="flex items-center gap-2.5 min-w-[7rem] basis-56 grow shrink max-w-fit" data-part="title">
                    <span class="hidden shrink-0 items-center sm:inline-flex" data-peer-steps>
                      <template x-for="s in [{ d: -1, i: 'ph-caret-left' }, { d: 1, i: 'ph-caret-right' }]" :key="s.d">
                        <button type="button" @click="stepPeer(s.d)" :disabled="!peerAt(s.d)" :data-peer-step="s.d" :data-title-tip="peerAt(s.d)?.label || null"
                                :aria-label="(s.d < 0 ? 'Previous' : 'Next') + (' program')"
                                class="rounded p-0.5 text-base-content/60 enabled:cursor-pointer enabled:hover:bg-base-200 enabled:hover:text-primary disabled:opacity-25"><i class="ph text-lg" :class="s.i"></i></button>
                      </template>
                    </span>
                    <button type="button" @click="toggleSwitcher(p, $event.currentTarget)"
                            class="relative shrink-0 size-9 rounded-xl flex items-center justify-center transition"
                            :class="iconSrc(p) ? 'hover:brightness-95' : 'bg-base-200 hover:bg-base-300'"
                            :aria-expanded="switcherOpen()" aria-haspopup="menu"
                            data-title-tip="Programs" aria-label="Programs" data-program-switch>
                      <img x-show="iconSrc(p)" :src="iconSrc(p)" alt="" class="block size-9">
                      <i x-show="!iconSrc(p)" class="ph-duotone text-xl text-base-content/60" :class="p.icon"></i>
                      <i class="ph-bold ph-caret-down absolute -bottom-0.5 -right-0.5 text-[10px] leading-none rounded-full bg-base-100 p-0.5 text-base-content/60"></i></button>
                    <h1 class="text-xl font-bold tracking-tight truncate" x-text="p.label"
                        :data-title-tip="programTip(p).text" :data-title-tip-lead="programTip(p).lead" :data-title-tip-lead-icon="programTip(p).icon"></h1>
                    <span x-show="p.proposed" class="badge badge-sm badge-ghost shrink-0">proposed</span>
                    <button type="button" x-show="p.charter" @click="openCharter(p)" data-program-charter-open
                            :data-title-tip="'Read the charter, ' + p.charter" :aria-label="'Read the charter, ' + p.charter"
                            class="shrink-0 rounded p-0.5 transition-colors hover:bg-base-200">
                      <i class="ph ph-file-text text-base text-primary"></i></button>
                    <!-- The program's brief in place of its plots, where it has one
                         (kits/program-plots.js). Its place is kept on the other tabs, so
                         the tab row stays put. -->
                    <button type="button" x-show="briefs[p.key]?.brief" @click="briefOn = !briefOn" :aria-pressed="String(briefOn)"
                            :data-title-tip="briefOn ? 'Show the plots' : 'Read the brief'" :aria-label="briefOn ? 'Show the plots' : 'Read the brief'" data-program-brief-switch
                            class="shrink-0 rounded p-0.5 transition-colors hover:bg-base-200 hover:text-primary" :class="[briefOn ? 'text-primary' : 'text-base-content/60', (tabOf(p) !== 'areas' || sfOn(p)) && 'invisible']">
                      <i class="ph ph-article text-lg"></i></button>
                    <!-- The app views that display it, in the shell's
                         anchored menu under the Map's mark, so they cost the
                         page no line of their own; then a read again. -->
                    <button type="button" x-show="p.views.length" @click="toggleViews(p, $event.currentTarget)"
                            class="shrink-0 rounded p-0.5 transition-colors hover:bg-base-200" :class="viewsOpen() ? 'text-primary' : 'text-base-content/60'"
                            :aria-expanded="viewsOpen()" aria-haspopup="menu" data-title-tip="Views" aria-label="Views" data-program-views-open>
                      <i class="ph ph-compass text-lg"></i></button>
                    <button type="button" @click="refresh()" :disabled="loading" data-title-tip="Read again" aria-label="Read again"
                            class="shrink-0 rounded p-0.5 text-base-content/40 hover:text-primary transition-colors" data-program-refresh>
                      <i class="ph ph-arrows-clockwise text-base"></i></button>
                  </div>
                  <!-- The tab row, every tab named, and a tab with a count
                       carries it as a badge, as the header's Waiting does.
                       Below sm a tab is its label alone; the icons return
                       from sm up. -->
                  <div class="shrink-0 scroll-strip inline-flex max-w-full overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden items-center gap-0.5 rounded-lg bg-base-200/60 p-0.5"
                       role="tablist" aria-label="Program" data-slot="frame:tabs" data-program-tabs>
                    <template x-for="t in tabs(p)" :key="t.k">
                      <button type="button" role="tab" @click="setTab(t.k)" :aria-selected="tabOf(p) === t.k" :data-program-tab="t.k"
                              class="shrink-0 whitespace-nowrap flex items-center gap-1.5 px-2.5 py-1 rounded-md text-sm font-medium transition-colors"
                              :class="tabOf(p) === t.k ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'">
                        <i class="ph text-base hidden sm:inline" :class="t.i"></i><span x-text="t.n"></span>
                        <span x-show="tabCount(p, t.k)" class="badge badge-xs border-0 bg-base-content/10 text-inherit tabular-nums"
                              :data-program-badge="t.k" :data-title-tip="tabCountTip(p, t.k)" x-text="tabCount(p, t.k)"></span></button>
                    </template>
                  </div>
                </div>${PART_SEAT('searchBox', 'search', "openPart('search')")}
              </div>
              ${PART_SEAT('searchResults')}
              <!-- Each tab ends on its own padding, so a tab that fills the
                   pane can leave its foot to its own scrolling columns. -->
              <div x-show="!sfOn(p)" class="grow min-h-0 overflow-y-auto px-4 sm:px-6 mt-3 @container" data-program-body>
                ${TAB_SEAT('areas')}
                ${TAB_SEAT('measures')}
                <section x-show="tabOf(p) === 'changes'" role="tabpanel" class="flex flex-col gap-2 min-w-0 pb-8" data-at="program-changes" data-program-commits>
                  <span x-show="commitsOf(p).read < p.watches.length" class="text-xs tabular-nums text-base-content/40"
                        :data-title-tip="commitsOf(p).left?.tip || 'Signed in, every watched path is read'"
                        x-text="'From ' + commitsOf(p).read + ' of ' + p.watches.length + ' paths'"></span>
                  <p x-show="!p.watches.length" class="text-base text-base-content/50">Watches no paths yet.</p>
                  <p x-show="railState(p) === 'loading'" class="text-base text-base-content/40">Loading…</p>
                  <p x-show="commitsOf(p).state === 'error'" class="text-sm text-error font-mono break-all" x-text="commitsOf(p).err"></p>
                  <p x-show="railState(p) === 'ok' && p.watches.length && !changesShown(p).days.length" class="text-base text-base-content/50">None found.</p>
                  <!-- The side panel's list at the page's size: the same commits
                       under the same day headings, then any older ones read. -->
                  <div data-pattern="list" data-part="list">
                    <template x-for="d in changesShown(p).days" :key="d.day">
                      <section class="pb-3" data-program-day :data-day="d.day">
                        <h3 class="sticky top-0 z-[1] flex items-center gap-2 py-1 bg-base-100 text-sm text-base-content/60">
                          <span x-text="dayLabel(d.day)"></span><span class="tabular-nums text-base-content/40" x-text="d.commits.length"></span></h3>
                        <ul class="flex flex-col gap-2">
                          <template x-for="c in d.commits" :key="c.sha">
                            <li class="min-w-0" data-part="item" data-program-commit :data-sha="c.sha">
                              <p class="text-base break-words" data-part="title"><a :href="c.url" target="_blank" rel="noopener" class="hover:text-primary" x-text="c.subject"></a></p>
                              <div class="flex flex-wrap items-center gap-x-3 gap-y-0.5 pointer-coarse:gap-y-0 text-xs text-base-content/60">
                                <span class="font-mono" data-part="meta" x-text="c.short"></span>
                                <template x-for="m in c.marks" :key="m.key">
                                  <span class="inline-flex items-center gap-1" data-commit-mark :data-area="m.key"><i class="text-sm" :class="duotone(m.icon)"></i><span x-text="m.label"></span></span>
                                </template>
                                <template x-for="f in c.paths.slice(0, 2)" :key="f">
                                  <a :href="commitHref(p, c, f)" :data-peek="commitPeek(p, c, f)" target="_blank" rel="noopener" class="font-mono break-all hover:text-primary pointer-coarse:basis-full pointer-coarse:py-2" data-program-file x-text="f"></a>
                                </template>
                                <span x-show="c.paths.length > 2" class="tabular-nums" x-text="'+' + (c.paths.length - 2)"></span>
                              </div>
                            </li>
                          </template>
                        </ul>
                      </section>
                    </template>
                  </div>
                  <button type="button" x-show="changesShown(p).more" @click="changesLimit += ${RAIL_STEP}" data-program-more
                          class="self-start text-sm tabular-nums text-base-content/60 hover:text-primary" x-text="'+' + changesShown(p).more + ' older'"></button>
                </section>
                <section x-show="tabOf(p) === 'tasks'" role="tabpanel" class="flex flex-col gap-2 min-w-0 pb-8" data-at="program-inquiries" data-program-tasks>
                  <p x-show="inquiries().state === 'loading'" class="text-base text-base-content/40">Loading…</p>
                  <p x-show="inquiries().state === 'error'" class="text-sm text-error font-mono break-all" x-text="inquiries().err"></p>
                  <p x-show="inquiries().left" class="text-sm text-error" :data-title-tip="inquiries().left?.tip" x-text="inquiries().left?.text"></p>
                  <p x-show="tasksOf(p) === 0" class="text-base text-base-content/50">None open.</p>
                  <ul class="flex flex-col gap-1.5" data-pattern="list" data-part="list">
                    <template x-for="t in taskRows(p)" :key="t.id">
                      <li class="flex items-start gap-2 min-w-0" data-part="item" data-program-task :data-status="t.status">
                        <span class="shrink-0 w-12 pt-1 text-xs tabular-nums text-base-content/50" data-part="meta" data-task-day x-text="taskDay(t)"></span>
                        <i x-show="t.status !== 'open'" class="ph text-sm mt-1.5 shrink-0" :class="taskMark(t).cls" :data-title-tip="taskMark(t).label" data-part="meta"></i>
                        <!-- A mouse previews the record where it stands; a finger
                             cannot, so its tap opens it in the Inquiries view. -->
                        <a ${window.matchMedia?.('(pointer: coarse)').matches ? ':href="inquiryUrl(t)" @click="LinkRoute.follow($event)"' : 'x-blob="peek(t.repo ? { repo: t.repo, ref: t.ref } : p, t.path)"'} class="min-w-0 text-base break-words hover:text-primary" data-part="title" x-text="t.title"></a>
                      </li>
                    </template>
                  </ul>
                  <a :href="inquiriesUrl(p)" @click="LinkRoute.follow($event)" class="self-start inline-flex items-center gap-1.5 text-sm text-base-content/60 hover:text-primary" data-program-inquiries-link>
                    <span x-text="'All ' + p.label + ' inquiries'"></span><i class="ph ph-arrow-right"></i></a>
                </section>
                ${TAB_SEAT('memory')}
                ${TAB_SEAT('progress')}
              </div>
            </div>
          </template>

          <!-- The chart panel-tip: one panel for a measure's marks. Hover opens
               it where the pointer is fine, a click or tap pins it, and
               kits/panel-tip.js closes it on Escape and a press outside. At the root, since a fixed panel inside a hidden
               tab hides with it. -->
          <div x-ref="chartTip" x-show="chartTip" x-cloak role="dialog" :aria-label="chartTip?.body?.title || 'Detail'"
               @mouseenter="holdChartTip()" @mouseleave="leaveChartTip()" data-program-chart-tip
               class="fixed z-[60] rounded-xl border border-base-300 bg-base-100 shadow-lg px-4 py-3 text-sm leading-6 max-h-[min(70vh,32rem)] overflow-y-auto"
               :style="chartTip ? 'left:' + chartTip.x + 'px;top:' + chartTip.y + 'px;width:' + chartTip.w + 'px' + (chartTip.maxH ? ';max-height:' + chartTip.maxH + 'px' : '') : ''">
            <template x-if="chartTip">
              <div class="flex flex-col gap-2">
                <div class="min-w-0">
                  <p class="text-base break-words"><span class="font-semibold" x-text="chartTip.body.title"></span><template x-if="chartTip.body.source"><a x-blob="chartTip.body.source"
                     :data-title-tip="chartTip.body.sourceTip || 'Open on GitHub'" :aria-label="chartTip.body.sourceTip || 'Open on GitHub'"
                     class="ml-1.5 text-base-content/30 hover:text-primary" data-chart-tip-source><i class="ph ph-github-logo"></i></a></template></p>
                  <p x-show="chartTip.body.sub" class="text-base-content/60 tabular-nums" x-text="chartTip.body.sub"></p>
                </div>
                <!-- A group's rows (groupTip): its icon where the row has one,
                     its name in bold, which opens its file, and its text, two
                     lines at most, since the file holds it whole. -->
                <ul x-show="chartTip.body.items?.length" class="flex flex-col gap-2" data-chart-tip-items>
                  <template x-for="it in (chartTip.body.items || [])" :key="it.key">
                    <li class="min-w-0" data-chart-tip-item :data-file="it.file || null">
                      <div class="flex items-center gap-1.5 min-w-0">
                        <img x-show="!!it.img" :src="it.img || ''" alt="" class="size-4 shrink-0" @error="$el.style.display = 'none'">
                        <i x-show="!!it.glyph" class="ph shrink-0 text-base text-base-content/50" :class="it.glyph"></i>
                        <button type="button" x-show="!!it.file" @click="openTipItem(it)" class="min-w-0 text-left font-semibold break-all hover:text-primary" x-text="it.name"></button>
                        <span x-show="!it.file" class="min-w-0 font-semibold break-all" x-text="it.name"></span>
                      </div>
                      <p x-show="!!it.text" class="text-base-content/70 line-clamp-2" x-text="it.text"></p>
                    </li>
                  </template>
                </ul>
                <div x-show="chartTip.body.rows?.length" class="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-x-3">
                  <template x-for="r in (chartTip.body.rows || [])" :key="r.label">
                    <div class="contents" :class="r.on ? 'text-primary font-medium' : ''">
                      <span class="truncate"><i x-show="!!r.icon" class="ph mr-1.5 text-base-content/50" :class="r.icon || ''"></i><span x-text="r.label"></span></span>
                      <span class="tabular-nums text-right" x-text="r.n"></span>
                      <span class="tabular-nums text-right" :class="r.on ? '' : 'text-base-content/50'" x-text="r.share || ''"></span>
                    </div>
                  </template>
                </div>
                <p x-show="chartTip.body.html" class="text-base-content/80 break-words [&_a]:text-primary" x-html="chartTip.body.html || ''"></p>
                <template x-for="t in (chartTip.body.notes || [])" :key="t">
                  <p class="text-base-content/80" x-text="t"></p>
                </template>
              </div>
            </template>
          </div>
        </div>
      `,

      init(){
        window.mountTemplate(this);
        if (!window.TitleTip && window.gh?.load) window.gh.load('kits/title-tip.js');
        signedIn = this.hasToken();
        this.loadSources();
        const on = (at, name, run) => { at.addEventListener(name, run); off.push(() => at.removeEventListener(name, run)); };
        on(document, 'visibilitychange', () => { this.visible = !document.hidden; });
        on(document, 'web-tools:configs-refreshed', () => this.loadSources());
        // Notes read or written anywhere on the page (kits/notes.js).
        on(window, 'notes:changed', e => { if (e.detail?.repo === this.registry()) this.logs.notes = { state: 'ok', all: e.detail.notes }; });
        // A sign-in or a sign-out reads everything again for the reader the
        // page now has.
        this.$watch(() => window.__app && window.__app._authState, () => {
          const now = this.hasToken();
          if (now === signedIn && !this.error) return;
          if (now !== signedIn) this.clear();
          signedIn = now;
          this.loadSources();
        });
        this.$watch('sfQ', () => this.sfRun());
        // The shell steps along these (its `peers`).
        if (window.__app?.peersOf) window.__app.peersOf.program = () => ({ i: this.rows.findIndex(p => p.name === this.name),
          list: this.rows.map(p => ({ name: p.name, label: p.label, icon: this.iconSrc(p), glyph: p.icon })) });
        // A chart's panel-tip is about the program it opened over.
        this.$watch(() => window.__app?.programName, () => this.closeChartTip?.());
        this.$watch(() => [window.__app?.programBoard, window.__app?.programPick].join('\n'), () => this.syncBoard());
        if (window.__app?.programBoard || window.__app?.programPick) this.syncBoard();
        // THE VIEW'S DATA MODEL (kits/view-declarations.js): what one row is and
        // what the rows are built from, for the FAB sidebar's Data tab and
        // docs/view-models.csv. node/test/view-models.test.mjs holds it to this code.
        window.ViewDeclarations?.declare?.('program', { model: /* view-model */ {
          default: 'areas',
          tabs: [
            { tab: 'areas',
              shape: 'collection', row: 'One plot of the program.',
              key: 'the plot\'s cell in the charter\'s Plots table',
              sources: [
                { source: 'mehrlander/web-tools-private:{program}/README.md', kind: 'file', role: 'base', note: 'its Plots table; its Measures table gives a plot\'s measure' },
                { source: 'mehrlander/web-tools-private:.web-tools.json', kind: 'file', role: 'joined', on: 'plot name', note: 'programs[].areas: the icon and panels of a tile' },
                { source: 'mehrlander/web-tools-private:{program}/brief.json', kind: 'file', role: 'joined', on: 'plot name', note: 'a line under each tile, and the mission, the plots and their reading in the brief' },
                { source: 'GET /repos/{owner}/{repo}/commits?sha={ref}&path={path}&since={date}', kind: 'endpoint', role: 'joined', on: 'a file path the plot links', cache: 'indexedDB:wt-program-paths/blobs', note: 'the heat grid' },
                { source: '{owner}/{repo}:{registry}.csv', kind: 'file', role: 'joined', on: 'the plot\'s declared panel', note: 'breakdown, groups and gallery panels' },
                { source: '{owner}/{repo}:{measure}.json', kind: 'file', role: 'joined', on: 'plot name, through the charter\'s Measures table', note: 'the measure panel; a folder of load times gives its slowest views' },
                { source: 'mehrlander/web-tools-private:state/configs.json', kind: 'file', role: 'joined', on: 'the plot\'s declared panel', note: 'repositories, and a research panel that names one; read from shell memory' },
                { source: '{owner}/{repo}:{mark file named in that repository\'s config}', kind: 'file', role: 'joined', on: 'repository name', note: 'the repository\'s drawn mark, in a gallery of the estate\'s repositories' },
                { source: 'mehrlander/web-tools:docs/favicons/repos/{repo}.svg', kind: 'file', role: 'joined', on: 'repository name', note: 'the mark drawn there for a repository whose config names none; lib/favicon.svg for web-tools itself' },
              ],
            },
            { tab: 'measures',
              shape: 'collection', row: 'One measure of the program.',
              key: 'the measure\'s owner/repo@ref:path address',
              sources: [
                { source: 'mehrlander/web-tools-private:.web-tools.json', kind: 'file', role: 'base', note: 'programs[].measures, one address a row' },
                { source: '{owner}/{repo}:{measure}.json', kind: 'file', role: 'joined', on: 'the measure address', note: 'the weeks or snapshot drawn' },
                { source: '{owner}/{repo}:{measure folder}/{day}/{browser}.json', kind: 'file', role: 'joined', on: 'the measure address', cache: 'indexedDB:web-tools-load-timing/blobs', note: 'load times by view, device and day, the newest 14 days (kits/filed-times.js)' },
                { source: 'mehrlander/web-tools:docs/app-routes.csv', kind: 'file', role: 'joined', on: 'the view\'s key', note: 'the names of the views in those load times' },
                { source: 'mehrlander/web-tools-private:{program}/README.md', kind: 'file', role: 'joined', on: 'the measure file\'s path', note: 'its area and what working means, from the Measures table' },
              ],
            },
            { tab: 'changes',
              shape: 'collection', row: 'One commit to a watched path.',
              key: 'the commit sha',
              sources: [
                { source: 'GET /repos/{owner}/{repo}/commits?sha={ref}&path={path}&per_page=5', kind: 'endpoint', role: 'base', cache: 'indexedDB:wt-program-paths/blobs', note: 'one read a watched path, joined by sha; the 15 newest are listed' },
                { source: 'mehrlander/web-tools-private:.web-tools.json', kind: 'file', role: 'joined', on: 'the watched path a commit was read under', note: 'programs[].watches: which paths are read, and the paths named on the row' },
              ],
            },
            { tab: 'tasks',
              shape: 'collection', row: 'One open or draft inquiry of the program.',
              key: 'the inquiry id',
              sources: [
                { source: 'mehrlander/web-tools-private:inquiries/*.json', kind: 'file', role: 'base', cache: 'indexedDB:web-tools-inquiry-records/blobs', note: 'records whose program field is this program; tracker/inquiries/ when the folder is missing' },
              ],
            },
            { tab: 'talk', label: 'messages under the plots',
              shape: 'collection', row: 'One note on the program\'s charter, with its replies.',
              key: 'the note id, else its time',
              sources: [
                { source: 'mehrlander/web-tools-private:notes/notes.jsonl', kind: 'file', role: 'base', note: 'notes about the charter\'s address; replies are joined by note id' },
                { source: 'mehrlander/web-tools-private:{program}/README.md', kind: 'file', role: 'joined', on: 'the section in the note\'s address', note: 'the section heading' },
                { source: 'mehrlander/web-tools-private:.web-tools.json', kind: 'file', role: 'joined', on: 'the charter address a note is about', note: 'programs[].path and formerly: notes at the charter\'s earlier addresses also show' },
              ],
            },
            { tab: 'memory',
              shape: 'collection', row: 'One thing the program\'s standing session has learned.',
              key: 'the entry\'s id',
              sources: [
                { source: 'mehrlander/web-tools-private:{program}/memory.json', kind: 'file', role: 'base', note: 'insights, owner and mistakes, one list each; the declaration\'s context names the file' },
              ],
            },
            { tab: 'progress',
              shape: 'collection', row: 'One item in a progress digest.',
              key: 'no id: its kind and place in the list',
              sources: [
                { source: 'mehrlander/web-tools-private:progress/{digest}.json', kind: 'file', role: 'base', note: 'the picked day or week, narrowed to items naming this program; the path comes from the index' },
              ],
            },
            { tab: 'all', label: 'all programs',
              shape: 'collection', row: 'One program, in the list ?view=program shows when it names none.',
              key: 'the declaring repository and program name',
              sources: [
                { source: 'mehrlander/web-tools-private:.web-tools.json', kind: 'file', role: 'base', note: 'programs[]: scope, watched paths, measures and reviewers' },
                { source: 'mehrlander/web-tools-private:inquiries/*.json', kind: 'file', role: 'joined', on: 'program name', cache: 'indexedDB:web-tools-inquiry-records/blobs', note: 'the count of open and draft inquiries' },
                { source: 'mehrlander/web-tools-private:{program icon path}.svg', kind: 'file', role: 'joined', on: 'program name', note: 'the program\'s mark, where its declaration names an SVG' },
              ],
            },
          ],
        } /* /view-model */ });
        // Its re-read: the FAB's Refresh section and Ctrl or Cmd+R run what the
        // masthead's Read again runs.
        window.ViewDeclarations?.declare?.('program', { refresh: [{
          label: 'Read the program again', kind: 're-read', run: () => this.refresh() }] });
      },
      destroy(){
        if (window.__app?.peersOf) window.__app.peersOf.program = null;
        window.ViewDeclarations?.forget('program', 'Read the program again');
        runs++;
        for (const run of off.splice(0)) run();
        this.tilesOff();
        this.closeChartTip();
      },

      registry(){ return window.__app?.REGISTRY_REPO || 'mehrlander/web-tools-private'; },
      hasToken(){
        // The token itself is not reactive. Recheck the comparison on sign-in and sign-out.
        void window.__app?._authState;
        return !!window.__app?.hasToken?.();
      },
      ghAt(repo, ref){ return new window.GH({ token: this.hasToken() ? window.TOKEN : '', repo, ref }); },

      // ── The declarations ─────────────────────────────────────────────────
      // web-tools-private's, where every program is declared, at the selected
      // revision; until they land, or where they do not, the shell's config
      // cache stands in. Where they say something other than what the page was
      // read by, it is read again.
      async loadSources(){
        const n = ++runs;
        this.error = '';
        this.loading = this.hasToken();
        if (!this.loading) { this.homeSource = null; return; }
        await job('declarations', async () => {
          const ref = selRef(HOME, '.web-tools.json');
          try {
            const config = JSON.parse((await this.ghAt(HOME, ref).get('.web-tools.json', window.GH.FRESH)).text);
            if (!config || typeof config !== 'object' || Array.isArray(config)) throw new Error('the file holds no declarations');
            if (n !== runs) return;
            const said = s => JSON.stringify([s.ref, s.config.programs, s.config.research]), was = this.sources[0];
            this.homeSource = { repo: HOME, ref, config };
            if (was && said(was) !== said(this.homeSource)) this.clear();
          } catch (e) {
            window.__note?.(e, { where: WHERE, why: 'The programs are not as declared now' });
            if (n === runs) this.error = 'The programs could not be read: ' + window.GH.why(e);
          }
        });
        if (n === runs) this.loading = false;
      },
      clear(){ CHARTERS.clear(); heads.clear(); Object.assign(this, stores()); },
      // Every read of the next seconds asks GitHub itself (GH.freshFor), and
      // the emptied stores set the page's effects reading.
      refresh(){
        tapped = Date.now() + 8000;
        window.GH.freshFor?.(8000);
        this.clear();
        return this.loadSources();
      },
      // The estate's members the sidebar lists: estate: true, and not on the
      // registry's hidden list.
      estateRepos(){
        const shell = window.__app, hidden = shell?.estateHidden || [];
        if (!shell?.hasToken?.()) return [];
        return Object.entries(shell.estateConfigs || {})
          .filter(([repo, c]) => c?.estate === true && !hidden.includes(repo)).map(([repo]) => repo);
      },
      get sources(){
        const configs = (this.hasToken() && window.__app?.estateConfigs) || {}, held = repo => ({ repo, ref: 'main', config: configs[repo] });
        return [this.homeSource || held(HOME), ...this.estateRepos().filter(repo => repo !== HOME).map(held)].filter(s => s.config);
      },
      get rows(){ return window.Programs.rows(this.sources); },
      // The program the address names.
      get name(){ return window.__app?.programName || ''; },
      get page(){ return this.name ? this.rows.find(p => p.name === this.name) || null : null; },

      // The parts for what is on the screen (PROGRAM_PARTS): the list where the
      // address names no program, else the asked tab's, the search on the page
      // that carries it, and the side panel where it shows.
      openShown(){
        const p = this.page, tab = p ? this.tabOf(p) : '';
        if (!this.name && this.hasToken()) this.openPart('list');
        if (tab in PROGRAM_PARTS) this.openPart(tab);
        if (this.searchable(p)) this.openPart('search');
        if (tab === 'areas' && this.railOn) this.openPart('rail');
        if (tab === 'areas' && this.hasToken()) this.openPart('talk');
      },

      // ── The tabs ─────────────────────────────────────────────────────────
      // The charter's areas first, then the measures, what moved, the open
      // inquiries, its session's memory and the progress digests. A tab the program has nothing for is
      // left out, and the asked one falls back to the first.
      tabs(p){
        return [
          p.charter && { k: 'areas', n: 'Plots', i: 'ph-squares-four' },
          p.measures.length && { k: 'measures', n: 'Measures', i: 'ph-chart-bar' },
          { k: 'changes', n: 'Changes', i: 'ph-git-commit' },
          this.hasToken() && { k: 'tasks', n: 'Inquiries', i: 'ph-compass' },
          this.hasToken() && p.memory && { k: 'memory', n: 'Memory', i: 'ph-brain' },
          this.hasToken() && p.repo === HOME && { k: 'progress', n: 'Progress', i: 'ph-calendar-check' },
        ].filter(Boolean);
      },
      tabOf(p){
        const tabs = this.tabs(p), asked = window.__app?.programTab || '';
        return tabs.some(t => t.k === asked) ? asked : tabs[0].k;
      },
      // A tab tapped while the search's answer stands in for the tabs is a
      // reader leaving the answer, so the box clears.
      setTab(k){ if (this.sfQ) this.sfClear(); window.__app?.goProgramTab?.(k); },
      // A tab's count, drawn on it as a badge: the open inquiries, the commits
      // the side panel counts (railAll). Nought or unread draws none, as the
      // header's Waiting badge.
      tabCount(p, k){
        if (k === 'tasks') return this.tasksOf(p) ? window.GH.atLeast(this.tasksOf(p), this.inquiries().unread) : 0;
        if (k === 'changes') return this.railState(p) === 'ok' ? this.railAll(p).count : 0;
        return 0;
      },
      // The one count whose window its tab does not say.
      tabCountTip(p, k){
        return k === 'changes' ? this.railTip(p, this.railAll(p)) : null;
      },

      // ── The masthead ─────────────────────────────────────────────────────
      iconSrc(p){ return window.Programs.iconSrc(p); },
      toggleSwitcher(p, el){ window.__app?.toggleRepoMenu?.(p.repo, el, 'programs', { align: 'left' }); },
      switcherOpen(){ const s = window.__app; return !!(s?.repoMenuAt && s.menuKind === 'programs'); },
      openList(){ window.__app?.goProgram?.(''); },
      // The program beside this one (the shell's `peers`).
      peerAt(d){ return window.__app?.peerAt?.(d) || null; },
      // The header is drawn again for the next program, so a caret pressed from the
      // keyboard is given its focus back.
      stepPeer(d){
        const at = document.activeElement?.closest?.('[data-peer-step]') && document.querySelector('[data-program-view]');
        window.__app?.stepPeer?.(d);
        if (at) window.Alpine.nextTick(() => at.querySelector(`[data-peer-step="${d}"]`)?.focus());
      },

      // The page that carries the session search, and whether its answer stands in
      // for the tabs.
      searchable(p){ return !!p && p.repo === HOME && p.name === SESSION_SEARCH; },
      sfOn(p){ return this.searchable(p) && String(this.sfQ || '').trim().length >= 2; },
      // A day in words, with its year where it is not this one's.
      sfDay(day){
        if (!/^\d{4}-\d{2}-\d{2}$/.test(day || '') || isNaN(new Date(day))) return '';
        return dayWords(day, +day.slice(0, 4) === new Date().getFullYear() ? {} : { year: 'numeric' });
      },
      // A file's peek address, at the revision `p` names, else main.
      peek(p, file){ return file ? (window.SourcePeek?.addr(p.repo, p.ref || 'main', file) || null) : null; },
      // The same for a file a commit touched, in the repository the commit was
      // read from, which for a watched path is often not the declaring one.
      commitRepo(p, c){ return !c.repo || c.repo === p.repo ? p : { repo: c.repo }; },
      commitPeek(p, c, file){ return !file || file.endsWith('/') ? null : this.peek(this.commitRepo(p, c), file); },
      commitHref(p, c, file){
        const at = this.commitRepo(p, c);
        return !file ? '' : file.endsWith('/') ? this.treeHref(at, file) : this.peekHref(at, file);
      },
      peekHref(p, file){ return window.RepoAddress?.github.blob(p.repo, p.ref || 'main', file) || ''; },

      // ── The views that display it ────────────────────────────────────────
      // In the shell's anchored menu, as the switcher lists the programs: a
      // row a view under its icon, each opening as openView does.
      toggleViews(p, el){
        window.__app?.toggleRepoMenu?.(p.repo, el, 'views', { align: 'left',
          extra: p.views.map(v => ({ key: 'view:' + v, label: this.viewLabel(v), icon: this.viewIcon(v), run: () => this.openView(v) })) });
      },
      viewsOpen(){ const s = window.__app; return !!(s?.repoMenuAt && s.menuKind === 'views'); },
      viewLabel(v){ return window.Programs.viewLabel(v); },
      viewIcon(v){ return window.Programs.viewIcon(v); },
      viewHref(v){ return window.RepoAddress.app(Object.fromEntries(new URLSearchParams(String(v).replace(/^\?/, '')))); },
      // In place where the shell can take it there, as a tap on its link does.
      openView(v){
        const href = this.viewHref(v);
        if (!window.LinkRoute?.follow({ preventDefault(){} }, href)) window.location.href = href;
      },

      // What the tabs count, whichever tab is shown.
      loadPage(p){
        this.loadCharter(p);
        this.loadCommits(p);
        this.loadNotes(p);
        // Waits on the charter, whose write re-runs the page's effect.
        this.loadActivity(p);
      },

      // ── The charter ──────────────────────────────────────────────────────
      // Its Plots table, read once a program: each row's plot, its `area` here,
      // and what it covers as inline Markdown, its links resolved from the
      // charter's folder to the file on GitHub. A charter without the table gives
      // its first paragraph instead. A link to a file of the repository carries
      // its path as data-doc.
      charterMd(p, s, plain){
        return inlineMd(s, h => {
          const u = new URL(h, 'https://repo/' + p.charter);
          return window.RepoAddress.github.blob(p.repo, p.ref || 'main', decodeURIComponent(u.pathname.slice(1))) + u.hash;
        }, (a, h) => { const path = window.Programs.repoPath(p.charter, h); if (path) a.dataset.doc = path; }, plain);
      },
      charterOf(p){ return this.charters[p.key] || { ...CHARTER, state: p.charter ? 'loading' : 'none' }; },
      loadCharter(p){
        if (p.charter) return keep(this.charters, p.key, 'charter', 'The charter of ' + p.label, async () => {
          const text = await charterText(p);
          await sheetMarked().catch(e => window.__note?.(e, { where: WHERE, why: 'The charter shows its Markdown as written' }));
          const t = mdSectionTable(text, 'Plots'), mt = mdSectionTable(text, 'Measures');
          const col = (name, d) => { const i = (mt?.head || []).findIndex(h => h.toLowerCase() === name); return i < 0 ? d : i; };
          const mi = col('measure', 1), wi = col('working means', 2);
          const areas = plotRows(t).map(([area, covers = ''], i) => {
            // A Measures row belongs to the area its first cell names exactly,
            // so a table keyed by process (Organization's) gives none; its
            // measure is the declared one whose file the Measure cell names.
            const row = (mt?.rows || []).find(r => r[0] === area);
            const addr = row ? p.measures.find(m => { const at = window.RepoAddress?.parse(m); return !!at?.path && namesPath(row[mi], at.path); }) || '' : '';
            const docs = [];
            for (const l of window.Programs.mdLinks(covers)) {
              const path = window.Programs.repoPath(p.charter, l.href);
              if (path && !docs.some(d => d.path === path)) docs.push({ path, dir: path.endsWith('/'), name: docName(path), icon: docIcon(path) });
            }
            const html = this.charterMd(p, area);
            return { key: area, n: i + 1, label: textOf(html), area: html, covers: this.charterMd(p, covers, true), docs,
              measure: row ? { addr, cell: addr ? '' : this.charterMd(p, row[mi] || ''), means: this.charterMd(p, row[wi] || '') } : null };
          });
          const measureRows = {};
          for (const m of p.measures) {
            const at = window.RepoAddress?.parse(m);
            const row = at?.path ? (mt?.rows || []).find(r => namesPath(r[mi], at.path)) : null;
            if (row) measureRows[m] = {
              area: mi > 0 ? textOf(this.charterMd(p, row[0] || '')) : '',
              means: this.charterMd(p, row[wi] || ''),
            };
          }
          return { areas, measureRows, lead: areas.length ? '' : this.charterMd(p, mdLead(text)), sections: charterSections(text) };
        }, { none: CHARTER });
      },
      treeHref(p, path){ return window.RepoAddress?.github.tree(p.repo, p.ref || 'main', path.replace(/\/+$/, '')) || ''; },

      // ── The inquiries ───────────────────────────────────────────────────
      // The registry's open records, by the program each names, read
      // once for the list and every page.
      inquiries(){ return this.logs.inquiries || { state: 'loading' }; },
      loadInquiries(){
        if (this.hasToken()) return keep(this.logs, 'inquiries', 'inquiries', 'The list of inquiries', async () => {
          const got = await window.Programs.readInquiries(this.registry(), window.TOKEN, Date.now() < tapped);
          return { ...got, left: window.GH.leftOut(got.unread, 'inquiry record') };
        });
      },
      // null until they are read.
      tasksOf(p){ const b = this.inquiries(); return b.state === 'ok' ? b.byProgram[p.name]?.length || 0 : null; },
      taskRows(p){
        const rows = this.inquiries().byProgram?.[p.name] || [];
        // Latest action first, as the Inquiries view runs them.
        return window.InquiryRecords?.byAction?.(rows) || [...rows];
      },
      taskDay(t){ const d = t.latest?.date || t.opened || ''; return d ? this.sfDay(d) : ''; },
      taskMark(t){
        return t.status === 'seed' ? { cls: 'ph-grains text-success', label: 'Seed' }
          : { cls: 'ph-circle-half text-primary', label: 'Open' };
      },
      // One record in the Inquiries view.
      inquiryUrl(t){ return window.RepoAddress.app({ view: 'inquiries', item: t.id }); },
      // The Inquiries view on this program's records, closed ones included; its
      // own pills widen it to every program.
      inquiriesUrl(p){ return window.RepoAddress.app({ view: 'inquiries', program: p.name }); },

      // ── The changes ──────────────────────────────────────────────────────
      // The latest commits to touch each watched path, five a path, joined by
      // sha, newest first, each path read in its own repository (the
      // declaration's revision for the declaring one, main for another).
      // Signed out, the first PROGRAM_PUBLIC_PATHS paths only. `read` counts
      // the paths read, `left` names those that could not be.
      commitsOf(p){ return this.commits[p.key] || { state: 'loading', rows: [], read: p.watches.length }; },
      loadCommits(p){
        if (!p.watches.length) return;
        const paths = this.hasToken() ? p.watches : p.watches.slice(0, PROGRAM_PUBLIC_PATHS);
        return keep(this.commits, p.key, 'path history', 'The list of changes of ' + p.label, async () => {
          const bySha = new Map(), by = new Map();
          for (const w of paths) by.set(w.repo, [...(by.get(w.repo) || []), w.path]);
          const unread = (await Promise.all([...by].map(([repo, files]) =>
            this.pathCommits(bySha, 'watch', repo, repo === p.repo ? p.ref || 'main' : 'main', files, '&per_page=5')))).flat();
          if (unread.length === paths.length) throw new Error(unread[0].error);
          return { rows: [...bySha.values()].sort((x, y) => y.date.localeCompare(x.date)), read: paths.length - unread.length, left: window.GH.leftOut(unread, 'path') };
        }, { none: { rows: [], read: paths.length } });
      },
      // The commits to each path in a repository, through the kept reads
      // (Programs.pathReads), joined into `bySha`, each with the paths it was
      // read under. Full pages of a hundred are read on, to PROGRAM_HEAT_PAGES.
      // Gives the paths that could not be read, noted together.
      async pathCommits(bySha, kind, repo, ref, paths, query){
        const gh = this.ghAt(repo, ref);
        const { rows, unread } = await window.Programs.pathReads({
          key: kind + ':' + repo + '@' + ref, paths, store: keptPaths(),
          head: () => window.GH.once(heads, repo + '@' + ref, () => headOf(gh, ref), { ttl: 60_000 }), changed: (x, y) => changedFiles(gh, x, y),
          read: async (f, head) => {
            const out = [];
            for (let page = 1, full = true; full && page <= PROGRAM_HEAT_PAGES; page++) {
              const list = await gh.req('commits?sha=' + encodeURIComponent(head || ref) + '&path='
                + encodeURIComponent(f.replace(/\/+$/, '')) + query + (page > 1 ? '&page=' + page : ''));
              for (const x of Array.isArray(list) ? list : []) if (x?.sha) out.push({ sha: x.sha,
                date: String(x.commit?.committer?.date || x.commit?.author?.date || ''),
                subject: String(x.commit?.message || '').split('\n')[0] });
              full = list?.length === 100;
            }
            return out;
          },
        });
        for (const [f, list] of rows) for (const x of list) {
          const row = bySha.get(x.sha);
          if (!row) bySha.set(x.sha, { sha: x.sha, short: x.sha.slice(0, 7), date: x.date, subject: x.subject, paths: [f], repo, url: window.RepoAddress.github.commit(repo, x.sha) });
          else if (!row.paths.includes(f)) row.paths.push(f);
        }
        if (unread.length) window.__note?.(new Error(unread[0].error), { where: WHERE, why: window.GH.leftOut(unread, 'path').text });
        return unread;
      },

      // ── The areas ────────────────────────────────────────────────────────
      // What moved in each area: the commits over its heat grid's four weeks
      // to each file or folder an area's Covers cell links. Read for the areas
      // rather than taken from the commits above, which are five a watched path: a
      // busy file runs past five in a day, and an area links files the program does
      // not watch, or one file inside a watched folder. Signed out, the first
      // PROGRAM_PUBLIC_PATHS paths in the charter's order.
      activityOf(p){ return this.activity[p.key] || { state: 'loading', commits: [], read: [], total: 0 }; },
      loadActivity(p){
        const c = this.charterOf(p);
        if (c.state !== 'ok') return;
        const all = [...new Set(c.areas.flatMap(a => a.docs.map(d => d.path)))];
        const paths = this.hasToken() ? all : all.slice(0, PROGRAM_PUBLIC_PATHS), none = { commits: [], read: paths, total: all.length };
        if (!all.length) { this.activity[p.key] ||= { ...none, state: 'ok' }; return; }
        const since = window.Programs.heatStart(Date.now(), PROGRAM_HEAT_WEEKS).toISOString();
        return keep(this.activity, p.key, 'area activity', 'The activity of the plots of ' + p.label, async () => {
          const bySha = new Map(), unread = await this.pathCommits(bySha, 'heat', p.repo, p.ref || 'main', paths, '&since=' + encodeURIComponent(since) + '&per_page=100');
          if (unread.length === paths.length) throw new Error(unread[0].error);
          const lost = new Set(unread.map(u => u.id));
          return { commits: [...bySha.values()], read: paths.filter(f => !lost.has(f)), left: window.GH.leftOut(unread, 'path') };
        }, { none });
      },
      // A program's name is written by the owner or a session, unrecorded which;
      // the tip names the kind and the source (kits/authored-tip.js).
      programTip(p){
        return window.AuthoredTip.tip('program', { what: 'name', source: (p?.repo ? p.repo + ' ' : '') + '.web-tools.json programs' });
      },

      // The commits of the heat grids' four weeks, from both reads joined
      // (Programs.commitDays), each with its areas' marks (railAll); narrowed to
      // the picked area, as its heat grid counts them, for the side panel (railOf).
      railAll(p){
        const raw = x => x?.length ? (window.Alpine?.raw ? window.Alpine.raw(x) : x) : RAIL_NONE;
        const A = raw(this.commitsOf(p).rows), B = raw(this.activityOf(p).commits), C = raw(this.charterOf(p).areas);
        const today = new Date().toDateString();
        if (!(railMemo && railMemo.key === p.key && railMemo.A === A && railMemo.B === B && railMemo.C === C && railMemo.today === today)) {
          const since = window.Programs.heatStart(Date.now(), PROGRAM_HEAT_WEEKS).getTime();
          const marks = new Map(C.map(a => [a.key, { key: a.key, label: a.label, icon: this.areaIconOf(p, a), a }]));
          const read = from => {
            const got = window.Programs.commitDays([A, B], C, from);
            for (const d of got.days) for (const x of d.commits) {
              x.marks = x.areas.map(k => marks.get(k));
            }
            return got;
          };
          railMemo = { key: p.key, A, B, C, today, all: read(since), ever: read(0), by: new Map() };
        }
        return railMemo.all;
      },
      railOf(p){
        this.railAll(p);
        const pick = this.pickedArea(p);
        if (!pick) return railMemo.all;
        if (!railMemo.by.has(pick.key)) {
          const days = railMemo.all.days.map(d => ({ day: d.day, commits: d.commits.filter(x => x.areas.includes(pick.key)) })).filter(d => d.commits.length);
          railMemo.by.set(pick.key, { days, count: days.reduce((n, d) => n + d.commits.length, 0) });
        }
        return railMemo.by.get(pick.key);
      },
      // The Changes tab's: the four weeks its badge counts, and past them any
      // older commit read, so a quiet program still lists its last ones.
      changesShown(p){
        const recent = this.railAll(p);
        const got = this.daysShown(recent, this.changesLimit);
        return got.more ? got : this.daysShown(railMemo.ever, Math.max(this.changesLimit, recent.count));
      },
      daysShown(r, limit){
        const days = [];
        let n = 0;
        for (const d of r.days) { if (n >= limit) break; days.push(d); n += d.commits.length; }
        return { days, more: r.count - n };
      },
      // Loading while either read is and nothing is there to draw; an error
      // only where both failed.
      railState(p){
        const ch = this.charterOf(p).state, c = p.watches.length ? this.commitsOf(p).state : 'ok';
        const a = ch === 'ok' ? this.activityOf(p).state : ch === 'loading' ? 'loading' : 'ok';
        if ((c === 'loading' || a === 'loading') && !this.railOf(p).count) return 'loading';
        return c === 'error' && a !== 'ok' ? 'error' : 'ok';
      },
      // Its window and count, said as a heat grid's are: the side panel's, or the
      // tab's, whose badge counts every area.
      railTip(p, rail = this.railOf(p)){
        const t = new Date(), first = window.Programs.heatStart(t.getTime(), PROGRAM_HEAT_WEEKS);
        return dayWords(first) + ' → ' + dayWords(t) + ' · ' + window.plural(rail.count, 'commit');
      },
      dayLabel(day){ return dayWords(day, { weekday: 'short' }); },
      pathName(path){ return path ? docName(path) : ''; },
      // An area's icon as its tile draws it: a Phosphor glyph in duotone, and
      // a Map view's own drawn mark as it comes.
      duotone(icon){ return icon?.startsWith('ph-') ? 'ph-duotone ' + icon : icon || ''; },
      areaIconOf(p, a){ return window.Programs.areaIcon(p, a.label, (p.areas || []).find(d => d.name === a.label) || null); },
      // The picked area is the address's (&area=, by its name), so a link
      // reopens it and Back clears it.
      pickedArea(p){
        const name = window.__app?.programArea || '';
        return name ? this.charterOf(p).areas.find(a => a.label === name) || null : null;
      },

      // ── The notes ────────────────────────────────────────────────────────
      // The notes whose subject is the charter, or a section of it, newest
      // first, each with how many replies it has. Signed in only: the store is
      // the private registry's.
      notesOf(p){
        const n = this.logs.notes;
        if (n?.state !== 'ok') return { state: n?.state || 'loading', err: n?.err, all: [], rows: [], runs: [] };
        return memoPanel(n.all, 'talk|' + p.key + '|' + (p.charters || []).join(), all => this.shapeNotes(p, all));
      },
      loadNotes(p){
        if (!this.hasToken() || !p.charter) return;
        this.loadLogin();
        return keep(this.logs, 'notes', 'notes', 'The talk', async () => {
          if (!window.Notes) await window.gh.load('kits/notes.js', { retry: true });
          return { all: await window.Notes.load(this.notesGh()) };
        });
      },
      notesGh(){ return new window.GH({ token: window.TOKEN, repo: this.registry(), ref: 'main' }); },
      // The signed-in login, which marks the owner's notes: the one gh-auth.js
      // recorded when it last accepted the token, read without a request. A
      // /user read here would run on every page load, and a refused one opens
      // the token page over the program. A post asks for it (Notes.author).
      loadLogin(){ this.login ||= String(window.ghAuth?.meta?.()?.login || ''); },
      charterAbout(p){ return p.repo + ':' + p.charter; },
      // The charter's address a note carries, without its #fragment: the
      // current one or an earlier one (Programs.rows, charters); '' for none.
      charterOfNote(p, about){
        const base = String(about || '').split('#')[0];
        return [this.charterAbout(p), ...(p.charters || [])].includes(base) ? base : '';
      },
      // Every note on the charter or a section of it, at its current or an
      // earlier address, threaded (Notes.threads), latest activity first: all of
      // them, the talk and the run notes. A thread's replies (and theirs) are
      // flattened in order with their depth, and `newest` is the last one in a
      // list. A day is the reader's.
      shapeNotes(p, all){
        const row = n => ({ id: n.id || n.at, at: String(n.at || ''), author: String(n.author || ''), text: String(n.text || ''),
                            day: isNaN(Date.parse(n.at)) ? '' : dayKey(n.at) });
        const flat = (rs, depth) => rs.flatMap(r => [{ ...row(r), depth }, ...flat(r.replies, depth + 1)]);
        const threads = window.Notes.threads(all, about => this.charterOfNote(p, about)).map(n => {
          const replies = flat(n.replies, 1);
          return { ...row(n), fragment: n.about.slice(this.charterOfNote(p, n.about).length + 1), run: isRunNote(n), replies, count: replies.length,
                   newest: replies.length ? [replies.reduce((a, b) => b.at > a.at ? b : a)] : [],
                   last: [String(n.at || ''), ...replies.map(r => r.at)].sort().pop() };
        });
        threads.sort((x, y) => y.last.localeCompare(x.last));
        return { state: 'ok', all: threads, rows: threads.filter(t => !t.run), runs: threads.filter(t => t.run) };
      },
      // A thread's section, by the charter heading its #fragment names; a
      // fragment no heading has stays as written.
      sectionOf(p, t){
        if (!t.fragment) return '';
        return (this.charterOf(p).sections || []).find(s => s.slug === t.fragment)?.label || t.fragment;
      },
      async copy(text, key){
        if (!await window.copy.text(text)) return;
        this.copied = key;
        setTimeout(() => { if (this.copied === key) this.copied = ''; }, 1600);
      },

      // ── The chart panel-tip ──────────────────────────────────────────────
      chartTipIs(key){ return !!(this.chartTip && this.chartTip.key === key); },
      // One wait for the kit, however many taps come meanwhile; a load that
      // fails is tried again at the next.
      wireChartTip(){
        return tipReady ||= (async () => {
          if (!window.PanelTip) await window.gh.load('kits/panel-tip.js', { retry: true });
          // A mark scrolls with the page, so a scroll closes even a pinned
          // panel, and leaving the mark does not close one the reader pinned.
          window.PanelTip.wire(this.$refs.chartTip, { onClose: () => this.closeChartTip(), except: ['[data-chart-tip]'], stale: 'geometry' });
        })().catch(e => { tipReady = null; window.__note?.(e, { where: WHERE, why: 'The panel of a chart mark did not open' }); });
      },
      showChartTip(key, el, body, pinned){
        if (!window.PanelTip) return;
        // Centred under the mark where it fits, else over it; where neither
        // side holds it whole, as a group's long list may not, the roomier
        // side, scrolling inside, so it never covers the mark that opened it.
        // The rule is the kit's (PanelTip.place); the centring is this chart's.
        const at = (t) => { const p = window.PanelTip.place(el, t, { width: innerWidth >= 768 ? 360 : 320, maxHeight: Math.min(innerHeight * 0.7, 512), align: 'center', gutter: 8, gap: 6 });
          return { w: p.width, x: p.left, y: p.top, maxH: p.maxHeight }; };
        this.chartTip = { key, body, pinned, ...at(null) };
        this.$nextTick(() => {
          const t = this.$refs.chartTip;
          if (t && this.chartTip && el.isConnected) Object.assign(this.chartTip, at(t));
        });
      },
      async toggleChartTip(key, el, body){
        clearTimeout(tipT);
        await this.wireChartTip();
        if (this.chartTipIs(key) && this.chartTip.pinned) return this.closeChartTip();
        this.showChartTip(key, el, body, true);
      },
      hoverChartTip(key, el, body){
        if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return;
        if (this.chartTip?.pinned) return;
        clearTimeout(tipT);
        tipT = setTimeout(async () => { await this.wireChartTip(); this.showChartTip(key, el, body, false); }, 160);
      },
      holdChartTip(){ clearTimeout(tipT); },
      leaveChartTip(){
        clearTimeout(tipT);
        if (!this.chartTip || this.chartTip.pinned) return;
        tipT = setTimeout(() => this.closeChartTip(), 240);
      },
      closeChartTip(){ clearTimeout(tipT); this.chartTip = null; },
      // A row of the panel, tapped: its file opens in the deck.
      openTipItem(it){
        const p = this.chartTip?.body?.program;
        this.closeChartTip();
        if (p && it?.file) this.openFile(p, it.file, it.name);
      },

      // What the app drawer's About tab shows for the program in view
      // (kits/fab-inspect.js, pageAbout): its name, its scope, the declaration and the
      // charter it reads, and the charter as the subject a note addresses.
      get about(){
        const p = this.page;
        if (!p) return null;
        const src = (path, role) => ({ path, role, note: '', repo: p.repo, ref: p.ref || 'main',
          addr: p.repo + '@' + (p.ref || 'main') + ':' + path, href: this.peekHref(p, path),
          open: path === p.charter ? () => this.openCharter(p) : () => window.open(this.peekHref(p, path), '_blank', 'noopener') });
        return {
          title: p.label,
          subject: p.charter ? { about: p.repo + ':' + p.charter, label: p.label } : null,
          lede: p.scope ? [{ t: p.scope }] : [],
          sources: [src('.web-tools.json', 'Declaration'), p.charter && src(p.charter, 'Charter')].filter(Boolean),
          notes: [], sections: [], links: [{ label: 'Every program', run: () => this.openList() }],
        };
      },
    };
    return window.viewParts(own, WHERE, PROGRAM_PARTS, { HUB, PROGRAM_HEAT_WEEKS, RAIL_STEP, pc, wash, PART_SEAT, job, keep, memoPanel, dayWords, textOf, charterText });
  });
});
