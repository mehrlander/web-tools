// alpineComponents/quick-find.js — the sidebar's always-ready finder.
//
// One input at the top of the sidebar, sitting ready on desktop and one drawer
// tap away on a phone. It is a DISPATCHER over what the app already holds, not
// a search engine: every lane resolves from client-side state or a cached
// read, and nothing is indexed or committed anywhere. The query's shape picks
// the lane:
//
//   #123 or 123     a PR in ANY state, estate-wide (the activity cache's
//                   openPRs plus its any-state branchPRs index), the row
//                   marked merged / closed / draft / ready; `#` alone lists
//                   the OPEN ones, since that question is "what is in
//                   flight". Opens the branch-detail takeover, the same
//                   reader an Open row's name opens.
//   @               repo-then-file NAVIGATION, the mention picker's reading
//                   of the trigger: `@` lists the estate repos, picking one
//                   completes to `@repo/` and lists that repo's root, folders
//                   complete deeper, a file opens. Typing past the slash
//                   filters the current folder AND fuzzy-matches the whole
//                   tree, so `@web-tools/ghapi` lands on lib/gh-api.js
//                   without walking. One recursive tree call per repo, cached
//                   (the stage's Browse/Search share this economy).
//   owner/repo[@ref]:path   a pasted address (RepoAddress, the estate's one
//                   grammar) opens the file; the repo half accepts the short
//                   name when exactly one estate repo matches. `repo@branch`
//                   opens that branch's takeover. PASTE-ONLY lanes: they
//                   resolve exactly and suggest nothing, because nobody types
//                   a branch name from memory hoping for IntelliSense
//                   (measured: the suggestion lists were noise).
//                   A query of that shape that resolves to nothing (no such
//                   repo, no path) is read as plain text instead, so the box
//                   still offers the deeper passes and the jot.
//   skill:name      every file of one kind, from FILE_KINDS' prefixes:
//                   `skill:` lists every skill, `skill:sa` narrows by name;
//                   also agent:, inquiry:, call:, singular or plural.
//   h:name          a house policy by its name: `h:` lists them all, `h:sa`
//                   narrows to the names holding `sa`. A bare `h` lists them
//                   too, under the repos and views it matches. A row opens the Map's
//                   Policy tab on that entry (shell.goPolicy), the address a
//                   `h:name` citation links. A leading slash is accepted, so
//                   the slash command `/h:salt` pastes as itself.
//   list:name       the Lists view's lists: `list:` names every list,
//                   `list:pe` narrows by title and then matches item text.
//   pages:word      a VIEW by prefix (its declaration, kits/view-declarations.js): one row opens the view
//                   with what follows typed into its own filter (seedView),
//                   for every view that has a filter box. `session:` also
//                   answers in place: three characters or more run the
//                   session grep (EstateSearch.sessions) as the Sessions
//                   pass does, and a session id names its session.
//                   Inquiry view-search-9l12tr, question 4. A kind lane's
//                   "All …" row and the h: lane's "All policies" row seed
//                   their tab's filter the same way.
//   +idea           an explicit jot: the one row adds it to the Jot list.
//   3485aecb        a SESSION ID heads the plain answer with the session it
//                   names: a short id or its prefix, a Codex thread id or its
//                   prefix (a user call's `session`), or a claude.ai session
//                   link (EstateSearch.sessionsById, one cached read).
//                   A sha-shaped query also offers "Commit <sha>": a tap reads
//                   the commit in every estate repo and names the session its
//                   Claude-Session trailer names (EstateSearch.commitSessions).
//   ?               the guide: every lane and every search group the box can
//                   show, read from LANES, GROUPS and FILE_KINDS below, so it
//                   cannot drift from what the box does. "How search works",
//                   the panel's sticky footer under any plain query, types it.
//   anything else   substring match over estate repos, the app's nav
//                   (estateNav + appNav), FILE NAMES in every estate repo, and
//                   open PR titles. File names come from the registry's index
//                   (state/files.json, lib/kits/file-index.js), read once on
//                   first focus, so every repo answers on the first keystroke
//                   with no tree read. A registry with no index yet falls back
//                   to the trees already cached (the open repo's loads on first
//                   use) behind a "File names, every repo" tap.
//                   LISTS answer under their own group: a list whose title
//                   holds the query first, then the items whose text does,
//                   from every list the Lists view draws (kits/lists.js: the
//                   built-in four and the titled files in the registry's and
//                   the hub's lists/) and the owner's prompts and questions,
//                   read once on first focus. A row opens the list's tab in
//                   the Lists view; Prompts and Questions open in the floor
//                   panel, and one of theirs at its turn in its session.
//                   RECOGNIZED KINDS get their own heading instead of
//                   sitting among Files. Policies are matched on name and
//                   title, from the hub's docs/house-policies.md headings
//                   (EstateSearch.policies, one read on first focus). A file
//                   hit whose path says what it is moves under that kind's
//                   heading with the kind's own label: FILE_KINDS below, an
//                   ordered table, today Agents, Skills, Inquiries, Tasks and
//                   User calls. Adding a kind is adding a row there; a row
//                   with `go` opens the kind's own view instead of the file.
//                   ENTER, on the "List results in the floor panel" row
//                   heading the plain answer, opens the floor panel's Search
//                   page with the query (shell.goSearch): the panel is the
//                   list and the page area above it the detail (inquiry
//                   floor-consolidation-i43015, question 2). An EMPTY box
//                   drops down the search groups (kits/search-groups.js),
//                   one row each, opening the floor on that group.
//                   Two DEEPER passes ride a tap gate. "Words in
//                   files" opens the floor's Files group the same way, which
//                   is where the content index's coverage is stated.
//                   "Sessions" greps the captured records in place
//                   (EstateSearch.sessions: search.py's --grep in the
//                   browser, hits opening the Sessions pane's reader via
//                   web-tools:open-session). A ran search's rows replace the
//                   lanes while the query stays put, under a clear row that
//                   dismisses them; editing a character falls back. Every
//                   fetch and cache is lib/kits/estate-search.js, shared with the
//                   floor panel's Search page, so neither surface pays twice.
//
// RESULTS ARE GROUPED AND REPLACE THE SIDEBAR LIST. Each kind of answer sits
// under its own heading, a SEARCH GROUP to the reader, with its count (Repos,
// Views, Lists, Policies, the FILE_KINDS headings, Files, Pull requests,
// Search further), the shape the budget-drs sidebar search settled on, because
// a file, a PR, a route out and a jot are each a different click and a flat
// list left the reader to learn the icons. While a query has rows the panel
// takes the sidebar's height and the repo list under it hides (the `finder`
// store), rather than a dropdown floating over it at 60% of the screen.
//
// Under the groups sits 'Add "<query>" to Jot' (token-gated): a query that
// found nothing is usually an idea, and the Jot list (lists/jot.json in the
// registry) is where an idea waits. The label says what the tap does, which
// "Jot this" under a "Keep" heading left the reader to guess. "How search
// works" is the panel's sticky footer, outside every group (`foot` below).
//
// PR rows resolve through the activity cache (state/activity.json,
// lib/kits/repo-activity-cache.js), drawn from the page's copy from the first
// focus on (ensureActivity). Opening a branch dispatches
// web-tools:open-branch-detail, which the estate consumes exactly like a
// &detail= deep link: switch to the Open list, open the takeover, tolerate a
// row the cache does not carry.
//
// THE KEY THAT REACHES THIS BOX IS NOT REGISTERED HERE: the shell's
// wireAppTypeahead routes every bare printable key, `/` among them, to a search
// box, and finds this one by its id, `quick-find-input`. A page that mounts
// quickFind outside that shell wires its own.
//
// Results are a flat keyboard list (down/up/enter, escape clears then closes);
// completion rows rewrite the input and keep focus instead of acting, which is
// what makes the @ walk a walk.
//
// Reads the shell through window.__app (raw, untracked — fine here, since
// every render is driven by the local `q`, `act_`, and `trees_`, all
// reactive) and mounts by the crumb-bar idiom: template injected in init,
// then Alpine.initTree.

document.addEventListener('alpine:init', function () {
  // Whether the finder's results are showing, for the shell's sidebar list to
  // step aside. One flag, written by the finder alone.
  if (!Alpine.store('finder')) Alpine.store('finder', { open: false });
  const WHERE = 'alpineComponents/quick-find.js';
  Alpine.data('quickFind', function () {
    const JOT_PATH = 'lists/jot.json';
    const CAP = 8;                    // rows per lane, so the panel stays a panel
    const FILES_SHOWN = 6;            // file rows before "+N more"
    const FILES_MORE = 30;            // file rows after it; past this, the floor panel
    const KIND_SCAN = 500;            // file hits read before they are split by kind
    const KIND_ALL = 1000;            // rows a kind: lane lists (689 user calls, 2026-12-02)
    const short = (repo) => String(repo || '').split('/')[1] || repo;
    const hubRepo = () => window.PortableAlign?.HUB || 'mehrlander/web-tools';
    // A policy's generated skill file in the hub (node/build/policy-skills.mjs
    // writes one per entry). The Policies section answers for these, so the
    // file lane drops them rather than listing each policy twice.
    const POLICY_FILE = /^plugins\/h\/skills\/([^/]+)\/SKILL\.md$/;
    // File hits whose PATH says what they are. The first test that matches
    // wins; `label` is what the row reads as, from the match. A hit matching
    // none stays under Files.
    // `about` is the kind's line in the `?` guide.
    // `go` is where a hit opens when it is the kind's own record, and `owns`
    // says which hits are: a hub skill is a card on the Map's Skills tab, but
    // a skill another repo commits may be on no roster at all. A hit `owns`
    // turns down opens as the file it is (openAddr), which the kind's view
    // would have shown only as a link to the same file.
    // The kind's id, title, icon and path test are kits/doc-kinds.js's, the
    // one table every surface that names a file's kind reads; what follows is
    // this finder's own part of each kind it lists, in the order it lists them.
    const QF_KINDS = {
      agents: { prefix: ['agent', 'agents'],
        all: { label: 'All agents', sub: 'Map →', go: (S) => S.goMap?.('agents'), seed: true },
        go: (S, m) => S.goMapItem?.('agents', m[1]),
        owns: (h, at) => h.repo === at.hub && /^skills\/agents\/[^/]+\.md$/.test(h.path),
        about: 'subagent definitions: skills/agents/, .claude/agents/, a plugin\'s agents/; the hub\'s open on the Map\'s Agents tab' },
      skills: { prefix: ['skill', 'skills'],
        all: { label: 'All skills', sub: 'Map →', go: (S) => S.goMap?.('skills'), seed: true },
        go: (S, m) => S.goMapItem?.('skills', m[1]),
        owns: (h, at) => h.repo === at.hub && /^(?:archive\/)?skills\/[^/]+\/SKILL\.md$/i.test(h.path),
        about: 'a skill\'s SKILL.md, named by its folder; the hub\'s open on the Map\'s Skills tab' },
      inquiries: { prefix: ['inquiry', 'inquiries'],
        all: { label: 'All inquiries', sub: 'Inquiries →', go: (S) => S.goInquiries?.({}), seed: true },
        go: (S, m) => S.goInquiries?.({ item: m[1] }), owns: (h, at) => h.repo === at.registry,
        about: 'inquiries/ records in the registry, opened in the Inquiries view' },
      calls: { prefix: ['call', 'calls'],
        all: { label: 'All user calls', sub: 'Calls →', go: (S) => S.goWaiting?.() },
        go: (S, m) => S.goWaiting?.(m[1]), owns: (h, at) => h.repo === at.registry,
        about: 'user-calls/ in the registry, named <session>-<slug>, opened in the Calls view' },
    };
    // A path the shared table gives a kind this finder does not list (a
    // README, a plain document) stays under Files, so a hit is tested against
    // the whole table, first match winning, and kept only when its kind is
    // listed here.
    const FILE_KINDS = Object.entries(QF_KINDS).map(([id, own]) => {
      const k = window.DocKinds.byId(id);
      return { id, title: k.title, icon: k.icon, test: k.test, label: k.name, ...own };
    });
    const kindOf = (path) => {
      const d = window.DocKinds.of(path);
      return d ? FILE_KINDS.find(k => k.id === d.kind.id) || null : null;
    };
    // A kind's row for one hit: a file row, opening the kind's view where the
    // kind owns the hit.
    const kindRow = (S, k, h, m, base) => ({
      ...base, icon: k.icon,
      ...(k.go && (!k.owns || k.owns(h, { hub: hubRepo(), registry: S.REGISTRY_REPO }))
        ? { kind: 'go', go: () => k.go(S, m, h) } : {}),
    });
    // Files the reader (viewer.js) has no mode for: archives, fonts, media,
    // databases. They open in the Files view, which offers the raw file.
    const BROWSE_ONLY = /\.(?:zip|gz|tgz|bz2|xz|7z|rar|tar|woff2?|ttf|otf|eot|mp3|mp4|m4a|mov|wav|webm|ogg|flac|exe|dll|so|bin|wasm|sqlite|db|pkl|parquet|jar)$/i;
    // A query shaped like a session id: eight or more hex characters with at
    // least one letter (bare digits are the PR lane's), a Codex thread id with
    // its dashes, or a claude.ai session link. EstateSearch.sessionsById says
    // which spellings resolve.
    const SESSION_ID = /^(?=[0-9a-f-]*[a-f])[0-9a-f]{8}[0-9a-f-]*$|session_[A-Za-z0-9]{6,}/i;
    // The lanes the query's shape picks, in the order the dispatcher tries
    // them, for the `?` guide. `ex` is what the row types when tapped.
    const LANES = [
      { ex: '#', about: 'open pull requests; #123 or 123 finds one in any state' },
      { ex: '@', about: 'walk repo, then folder, then file' },
      { ex: 'h:', about: 'house policies by name; policy: too' },
      { ex: 'skill:', about: 'every skill, narrowed by what follows; also agent:, inquiry:, call:' },
      { ex: 'list:', about: 'every list in the Lists view, and your prompts and questions, narrowed by title, then by item text' },
      { ex: '+', about: 'add an idea to the Jot list' },
      { ex: 'owner/repo:path', about: 'a pasted address opens the file or branch' },
      { ex: '3485aecb', about: 'a session id, Codex thread id or claude.ai link opens that session' },
      { ex: '729ffa2', about: 'a commit sha: a tap finds the commit in every repo and the session that made it' },
      { ex: 'pages:', about: 'a view by name, opened with what follows in its filter; session: also lists matching sessions here' },
      { ex: 'text', about: 'names: repos, views, lists and their items, policies, files by kind, PR titles' },
    ];
    // The search groups a plain query can answer under that are not file
    // kinds, in the order they show, for the `?` guide. FILE_KINDS follow
    // them there, then TAIL_GROUPS.
    const GROUPS = [
      { id: 'repos', title: 'Repos', icon: 'ph-folder', about: 'estate repositories by name; opens one in the sidebar' },
      { id: 'views', title: 'Views', icon: 'ph-square', about: 'the app\'s views by name' },
      { id: 'lists', title: 'Lists', icon: 'ph-list-bullets', about: 'the Lists view\'s lists by title, then their items by text, your prompts and questions among them; opens the list, or the turn a prompt was sent in' },
      { id: 'policies', title: 'Policies', icon: 'ph-tree-structure', about: 'house policies by name or title; opens the Map\'s Policy tab' },
    ];
    const TAIL_GROUPS = [
      { id: 'files', title: 'Files', icon: 'ph-file', about: 'file names in every estate repo, opened in the reader' },
      { id: 'prs', title: 'Pull requests', icon: 'ph-git-pull-request', about: 'open pull requests by title' },
    ];
    // The Lists view's built-in tabs (lists-view.js, LIST_TABS): a created list
    // whose slug is one of them opens at <slug>-list, as lists-view.js's listKey
    // names it.
    const LIST_TABS = ['to-do', 'jot', 'pin', 'snag', 'ping', 'note'];
    const listTab = (l) => {
      const name = String(l.path).replace(/^lists\//, '').replace(/\.json$/, '');
      if (l.builtIn) return name;
      const k = window.Lists ? window.Lists.slug(name) : name;
      return LIST_TABS.includes(k) ? k + '-list' : k;
    };
    // A view by prefix, read from the views' declarations
    // (kits/view-declarations.js; the app's table is kits/app-views.js).
    // Each row is { id, ...search }: `go` opens the view; seedView then types
    // the query into its box.
    // The kinds with a lane of their own (skill:, agent:, inquiry:, h:) keep
    // it, and their "All …" row seeds the tab instead. A prefix that is also
    // an estate repo's short name is left to the address lane.
    const viewPrefixes = () => (window.ViewDeclarations?.prefixed() || []).map(v => ({ id: v.id, ...v.search }));
    // The grouped answer for one query, kept OUTSIDE the reactive object: the
    // template asks for it several times a render (sections, rows, the active
    // key), and an index search per ask would repeat the same work. `rev_`
    // moves whenever an input it cannot see changes.
    let memo = null;
    // What this finder reads, each in a job of its own, and the words said of
    // what it could not.
    const job = (what, fn, cause = 'tap') => window.GH.job('Find: ' + what, cause, fn);
    const note = (e, why) => window.__note?.(e, { where: WHERE, why });
    const RETRY_MS = 60000;   // a failed read is asked for again after this
    let deck = null, refreshed = null, stopActivity = null, typing = 0;
    // The latest session search and commit lookup: an older one's answer is dropped.
    let sessRun = 0, cmtRun = 0;

    return {
      description: 'Sidebar finder: #PR, @ repo-then-file navigation, h: house policies, list: lists, pasted addresses, ? for its guide, and name search in groups (lists, policies, agents, skills, inquiries, user calls, files), with an add-to-Jot fallback',

      template: `
        <div class="flex flex-col min-h-0 h-full" @click.outside="open = false"
             x-effect="$store.finder.open = open && rows.length > 0">
          <div class="flex items-center gap-2 h-9 px-2.5 rounded-lg border border-base-300 bg-base-200/50 focus-within:border-primary/50 focus-within:bg-base-100 transition-colors shrink-0">
            <i class="ph ph-magnifying-glass text-base leading-none text-base-content/40 shrink-0"></i>
            <input x-ref="box" id="quick-find-input" x-model="q" type="text" autocomplete="off" autocapitalize="off" spellcheck="false"
                   placeholder="Find: #PR, @repo/file, h:policy, name"
                   aria-label="Find" role="combobox" :aria-expanded="open" aria-controls="quick-find-results"
                   class="grow min-w-0 appearance-none border-0 bg-transparent outline-none text-base placeholder:text-base-content/30"
                   @focus="onFocus()" @input="onInput()"
                   @keydown.down.prevent="move(1)" @keydown.up.prevent="move(-1)"
                   @keydown.enter.prevent="go()" @keydown.escape="onEscape($event)">
            <kbd x-show="!q" class="kbd kbd-xs hidden lg:inline-flex opacity-50">/</kbd>
            <button type="button" x-show="q" @click="q = ''; $refs.box.focus()" tabindex="-1"
                    class="shrink-0 text-base-content/30 hover:text-base-content/70 transition-colors" data-title-tip="Clear">
              <i class="ph ph-x text-sm leading-none"></i>
            </button>
          </div>
          <!-- In the sidebar's flow rather than floating over it: the repo list
               below steps aside while this shows (the finder store), so the
               answer gets the sidebar's whole height. No transition: the panel
               opens per keystroke, and Alpine rejects a cancelled transition's
               promise, which a fast open/close toggle (typing) does routinely. -->
          <section x-cloak x-show="open && rows.length"
                   id="quick-find-results" role="listbox"
                   class="-mx-3 mt-1 flex-1 min-h-0 overflow-y-auto flex flex-col">
            <template x-for="s in sections.filter(s => !s.foot)" :key="s.id">
              <div class="flex flex-col">
                <!-- A group with no heading (the add-to-Jot row) is set off by
                     a rule, so it does not read as the group above's last row. -->
                <div x-show="!s.title && s.rule" class="mx-5 mt-3 mb-1 h-px bg-base-300"></div>
                <!-- A heading per kind of answer, in the sidebar's own heading
                     type, with the count of what it found rather than of what
                     it shows. -->
                <div x-show="s.title" class="flex items-center gap-2 px-5 pt-3 pb-1">
                  <span class="text-sm font-mono uppercase tracking-widest text-base-content/40" x-text="s.title"></span>
                  <span class="h-px grow bg-base-300"></span>
                  <span x-show="s.total > 1" class="text-sm font-mono tabular-nums text-base-content/35" x-text="s.total.toLocaleString()"></span>
                </div>
                <template x-for="r in s.rows" :key="r.key">
                  <button type="button" role="option" :aria-selected="activeKey === r.key"
                          @click="act(r)" @mouseenter="active = indexOf(r.key)" :data-title-tip="r.tip || null"
                          class="w-full min-h-10 flex flex-col justify-center px-5 py-1.5 text-left text-base transition-colors"
                          :class="activeKey === r.key ? 'bg-base-200' : ''">
                    <span class="flex items-center gap-2.5 w-full">
                      <i class="ph shrink-0 text-lg text-base-content/50"
                         :class="[r.icon, r.spin && 'animate-spin']"></i>
                      <!-- A tail-marked label (a path) truncates from the LEFT:
                           the filename is the informative end, and clipping from
                           the right on a phone left every path reading the same.
                           (No backticks in this comment: the markup is a JS
                           template literal.) -->
                      <span class="min-w-0 flex-1"
                            :class="[r.wrap ? 'break-words' : 'truncate', r.mono && 'font-mono', r.tail && '[direction:rtl] text-left', r.dim && 'text-base-content/50']"
                            x-text="r.label"></span>
                      <span x-show="r.sub" class="shrink-0 max-w-[45%] truncate text-sm text-base-content/40" x-text="r.sub"></span>
                    </span>
                    <!-- The matched fragment, when a row carries one (a content
                         or session hit): one dim line under the label. -->
                    <span x-show="r.note" class="w-full truncate pl-[1.9rem] text-sm text-base-content/40" x-text="r.note"></span>
                  </button>
                </template>
              </div>
            </template>
            <!-- The footer: "How search works", outside every group and pinned
                 to the panel's bottom edge while the groups scroll. -->
            <template x-for="r in footRows" :key="r.key">
              <button type="button" role="option" :aria-selected="activeKey === r.key"
                      @click="act(r)" @mouseenter="active = indexOf(r.key)"
                      class="sticky bottom-0 mt-auto w-full min-h-10 flex items-center gap-2.5 px-5 py-1.5 text-left text-base border-t border-base-300 transition-colors"
                      :class="activeKey === r.key ? 'bg-base-200' : 'bg-base-100'">
                <i class="ph shrink-0 text-lg text-base-content/50" :class="r.icon"></i>
                <span class="min-w-0 flex-1 truncate text-base-content/50" x-text="r.label"></span>
                <span x-show="r.sub" class="shrink-0 max-w-[45%] truncate text-sm text-base-content/40" x-text="r.sub"></span>
              </button>
            </template>
          </section>
        </div>`,

      q: '',
      open: false,
      active: 0,
      act_: {},            // activity cache, repos map; reactive so rows recompute when it lands
      actLeft_: '',        // why it could not be read
      _actNext: 0,         // when it may be read next; Infinity once it has been
      trees_: {},          // repo -> { paths: [blob paths], truncated }; the walk and file lanes
      treeLeft_: {},       // repo -> why its tree could not be read
      _treeLoading: {},
      deepLoading: false,
      sess_: null,         // { q, hits, loading, error }: the last session search
      sid_: null,          // { q, hits }: the sessions an id-shaped query names
      cmt_: null,          // { q, hits, loading }: the commits a sha names, after a tap
      idx_: null,          // the registry's file index; false when it has none
      idxLeft_: '',        // why it could not be read
      _idxAsked: false,
      pol_: null,          // the house policies' names and titles, once read
      _polAsked: false,
      lists_: null,        // [{ path, repo, title, icon, builtIn, items }]: the Lists view's lists, once read
      listsLeft_: null,    // { text, tip }: what to say of the lists that did not read
      _listsNext: 0,       // when the lists may be read next; Infinity once every one has been
      rev_: 0,             // moves when an input the grouped answer reads changes
      expanded_: {},       // section id -> true once its "+N more" was tapped

      init() {
        window.mountTemplate(this);
        this.$watch('q', () => { this.active = 0; this.expanded_ = {}; this.open = !!this.q.trim() || this.$refs.box === document.activeElement; });
        // The crawl that refreshed activity may also have rewritten the file
        // index (it is a leg of the same crawl and hands its write to
        // EstateSearch), so the next focus asks for it again.
        refreshed = () => { this._idxAsked = false; };
        document.addEventListener('web-tools:activity-refreshed', refreshed);
      },
      destroy() {
        clearTimeout(typing);
        stopActivity?.();
        document.removeEventListener('web-tools:activity-refreshed', refreshed);
      },

      // A focus opens the panel: the groups when the box is empty, the
      // answer when it holds a query.
      onFocus() { this.ensureActivity(); this.ensureIndex(); this.ensurePolicies(); this.ensureLists(); this.open = true; },
      // The fetch side-effects live here, not in the rows getter: a getter
      // runs on every render and must stay pure. Each is one-shot per key and
      // cheap to re-request.
      onInput() {
        this.ensureActivity();
        this.ensureIndex();
        this.ensurePolicies();
        this.ensureLists();
        const q = this.q.trim();
        if (SESSION_ID.test(q)) this.lookupSession(q);
        const vp = this.viewPrefix(q, window.__app);
        if (vp?.v.inline && vp.frag) {
          if (SESSION_ID.test(vp.frag)) this.lookupSession(vp.frag);
          clearTimeout(typing);
          if (vp.frag.length >= 3 && window.__app?.hasToken?.()) {
            typing = setTimeout(() => { if (this.viewPrefix(this.q.trim(), window.__app)?.frag === vp.frag) this.searchSessions(vp.frag); }, 350);
          }
        }
        const walk = this.parseWalk(q);
        if (walk?.repo) this.ensureTree(walk.repo);
        else if (!this.idx_ && !/^[#+@]/.test(q) && q.length >= 2) {
          const open = window.Alpine?.store?.('browser')?.repo;
          if (open) this.ensureTree(open);
        }
      },
      onEscape(e) {
        if (this.q) { this.q = ''; e.stopPropagation(); }
        else { this.open = false; this.$refs.box?.blur(); }
      },
      get activeKey() { return this.rows[this.active]?.key || ''; },
      indexOf(key) { return this.rows.findIndex(r => r.key === key); },
      move(d) {
        const n = this.rows.length;
        if (!n) return;
        this.active = ((this.active + d) % n + n) % n;
      },
      go() {
        const r = this.rows[this.active];
        if (r) this.act(r);
      },

      // The page's copy of the registry's activity cache, the same the estate's
      // Open list renders from (kits/state-files.js): at once as last read, and
      // again as it changes, checked at most once a minute as the box is used.
      // Token-gated; a signed-out viewer keeps the repo/view lanes and simply
      // has no PR rows to match.
      async ensureActivity() {
        const S = window.__app;
        if (this._actNext > Date.now() || !S?.hasToken?.()) return;
        this._actNext = Date.now() + RETRY_MS;
        try {
          if (!window.StateFiles) await window.gh.load('kits/state-files.js');
          const reg = new window.GH({ token: window.TOKEN, repo: S.REGISTRY_REPO, ref: 'main' }), path = 'state/activity.json';
          stopActivity?.();
          stopActivity = window.StateFiles.watch(reg, path, (doc) => { this.act_ = doc?.repos || {}; this.rev_++; }, ({ at, why }) => {
            this.actLeft_ = !why ? '' : (at ? 'Pull requests are as of ' + window.GH.ago(at) : 'Pull requests could not be read') + ': ' + why;
            this.rev_++;
          });
          await job('pull requests', () => window.StateFiles.read(reg, path));
        } catch (e) { note(e, 'The finder answers with the pull requests it last read, if any'); }
      },

      // The registry's file index, once per page through the shared core
      // (EstateSearch.fileIndex), which also holds whatever this page's own
      // crawl last wrote. `false` is a registry with no index yet, which keeps
      // the tree-read fallback and its tap gate in play; one that could not be
      // read is said, and asked for again.
      async ensureIndex() {
        const S = window.__app;
        if (this._idxAsked || !S?.hasToken?.() || !window.EstateSearch?.fileIndex) return;
        this._idxAsked = true;
        const doc = await window.EstateSearch.fileIndex({ registry: S.REGISTRY_REPO, token: window.TOKEN });
        this.idx_ = doc && window.FileIndex ? doc : false;
        const why = doc ? '' : window.EstateSearch.stats().fileIndexError;
        this.idxLeft_ = why ? 'The index of file names could not be read: ' + why : '';
        if (why) this._idxAsked = false;
        this.rev_++;
      },

      // The lists, read once per page through the kit the Lists view reads
      // them with (kits/lists.js, all): the built-in four in the registry,
      // then every titled list in the registry's and the hub's lists/, the
      // owner's prompts and questions too. What did not read is named in `listsLeft_` and asked for again
      // a minute on, at the next focus or key.
      async ensureLists() {
        const S = window.__app;
        if (this._listsNext > Date.now() || !S?.hasToken?.()) return;
        this._listsNext = Infinity;
        try {
          if (!window.Lists && window.gh?.load) await window.gh.load('kits/lists.js');
          const got = await job('lists', () => window.Lists.all((repo) => new window.GH({ token: window.TOKEN, repo, ref: 'main' }), S.REGISTRY_REPO, S.DEFAULT_REPO || hubRepo()));
          this.lists_ = got;
          this.listsLeft_ = window.GH.leftOut(got.unread);
          if (got.unread) this._listsNext = Date.now() + RETRY_MS;
        } catch (e) {
          this._listsNext = Date.now() + RETRY_MS;
          this.listsLeft_ = { text: 'The lists could not be read', tip: e?.message || String(e) };
          note(e, 'The finder answers without the lists');
        }
        this.rev_++;
      },
      // The house policies, once per page through the shared core. The hub is
      // public, so this read needs no token. A failed read leaves `pol_` null
      // and the next focus asks again; policyPool then answers from the file
      // index, names only.
      async ensurePolicies() {
        if (this._polAsked || !window.EstateSearch?.policies) return;
        this._polAsked = true;
        const list = await window.EstateSearch.policies({ hub: hubRepo(), token: window.TOKEN });
        if (list) this.pol_ = list; else this._polAsked = false;
        this.rev_++;
      },
      // Every policy the finder can name: the doc's entries when they are in
      // hand, else the names of the hub's generated policy skills in the file
      // index, which carry no title.
      policyPool() {
        if (this.pol_) return this.pol_;
        const dirs = this.idx_?.repos?.[hubRepo()]?.dirs || {};
        return Object.keys(dirs).map(d => (d + '/SKILL.md').match(POLICY_FILE))
          .filter(Boolean).map(m => ({ id: m[1], names: [m[1]], title: '', group: '' }));
      },

      // One recursive tree call per repo, from the shared cache
      // (EstateSearch.tree; the stage's Browse/Search economy). The result is
      // copied into local reactive state so the rows getter recomputes; a
      // FAILED fetch caches nothing here, so the lane recovers after the
      // core's brief backoff instead of staying dead until reload.
      async ensureTree(repo) {
        if (!repo || this.trees_[repo] || this._treeLoading[repo]) return;
        if (!window.__app?.hasToken?.()) return;
        this._treeLoading[repo] = true;
        try { this.trees_[repo] = await job('files of ' + short(repo), () => window.EstateSearch.tree(repo, 'HEAD', window.TOKEN)); delete this.treeLeft_[repo]; }
        catch (e) {
          // Asked again on the next key; within TREE_RETRY_MS the core answers
          // from memory, and the reason said stays the first one.
          if (!this.treeLeft_[repo]) note(e, 'The finder lists no file of ' + repo);
          this.treeLeft_[repo] ||= 'The files of ' + short(repo) + ' could not be read: ' + window.GH.why(e);
        }
        finally { this._treeLoading[repo] = false; this.rev_++; }
      },
      // The estate-wide pass, gated behind a tap (the "search every repo" row):
      // load whatever trees are still missing, then the file lane simply sees
      // more. The stage's loadAllTrees is this same move.
      async loadAllTrees() {
        const S = window.__app;
        if (this.deepLoading || !S?.hasToken?.()) return;
        this.deepLoading = true;
        this.rev_++;
        try { await Promise.all((S.estateRepos || []).map(r => this.ensureTree(r.repo))); }
        finally { this.deepLoading = false; this.rev_++; }
      },
      get treesMissing() {
        return (window.__app?.estateRepos || []).some(r => !this.trees_[r.repo]);
      },

      // The declared view prefix a query opens with, and the words after it.
      viewPrefix(q, S) {
        const m = String(q || '').match(/^\/?([a-z]+):(.*)$/i);
        if (!m) return null;
        const p = m[1].toLowerCase();
        const v = viewPrefixes().find(x => x.prefix.includes(p));
        if (!v || (S?.estateRepos || []).some(r => short(r.repo).toLowerCase() === p)) return null;
        return { v, frag: m[2].trim() };
      },
      // Type `q` into the view's own filter once the view is on screen: the
      // visible [data-find-input] box, or a hoisted one whose search slot is
      // live (find-pill.js's test), and dispatch `input` so the
      // view's x-model, filtering and URL stamp run as if typed there. Retried,
      // since a view mounts its component on first visit.
      seedView(q) {
        const shown = (el) => !!el && el.getClientRects().length > 0;
        const row = (el) => { let n = el.parentElement; while (n && getComputedStyle(n).display === 'contents') n = n.parentElement; return n; };
        const live = (el) => {
          if (shown(el)) return true;
          const lab = el.closest('label');
          return !!lab && lab.matches('[data-slot="frame:search"]') && lab.style.display !== 'none' && shown(row(lab));
        };
        let done = false;
        for (const ms of [80, 250, 600, 1200, 2500]) {
          setTimeout(() => {
            if (done) return;
            const box = [...document.querySelectorAll('[data-find-input]')].find(live);
            if (!box) return;
            done = true;
            box.value = q;
            box.dispatchEvent(new Event('input', { bubbles: true }));
          }, ms);
        }
      },

      // ── Session search: the shared core's grep, kept in-panel ────────────
      // The corpus is small and the reader (the Sessions pane's paged
      // conversation) is one event away, so this pass pays off without a
      // parameter surface. Contents search is the one that routed out.
      // What a pass could not read, as the row beside its hits: `text`, and
      // `tip` for the reasons. Nothing where it read everything.
      leftRow(key, text, tip) { return text ? [{ key, icon: 'ph-warning', kind: 'noop', wrap: true, label: text, tip: tip || '' }] : []; },
      // Before a lane has what it reads: a spinner while a read is under way,
      // else why there is none.
      waitRow(key, label, left) {
        return left ? this.leftRow(key, left) : window.__app?.hasToken?.()
          ? [{ key, icon: 'ph-circle-notch', kind: 'noop', spin: true, dim: true, label }]
          : [{ key, icon: 'ph-key', kind: 'noop', dim: true, label: 'This needs a GitHub token' }];
      },
      // The session a typed or pasted id names, read from the session cache
      // the Sessions pass also reads (one fetch, then cached). The latest
      // query wins; an answer for an older one is dropped. A failed read is
      // said, and asked again when the id is typed again.
      async lookupSession(q) {
        if (this.sid_?.q === q || !window.EstateSearch?.sessionsById) return;
        this.sid_ = { q, hits: [] };
        try {
          const hits = await job('a session id', () => window.EstateSearch.sessionsById(
            { id: q, registry: window.__app?.REGISTRY_REPO, token: window.TOKEN }));
          if (this.sid_?.q === q) { this.sid_ = { q, hits }; this.rev_++; }
        } catch (e) {
          note(e, 'The finder does not say which session ' + q + ' names');
          if (this.sid_?.q === q) { this.sid_ = { q: '', of: q, hits: [], err: 'The list of sessions could not be read: ' + window.GH.why(e) }; this.rev_++; }
        }
      },
      sidLeft(q) { return this.sid_?.of === q ? this.leftRow('sid:left', this.sid_.err) : []; },
      // The commit a sha names, in every estate repo, and the session that
      // made it (EstateSearch.commitSessions). Behind a tap: it costs one
      // read per repo.
      async lookupCommit(q) {
        const run = ++cmtRun;
        let got;
        this.cmt_ = { q, hits: [], loading: true };
        this.rev_++;
        try {
          const repos = (window.__app?.estateRepos || []).map(r => r.repo);
          const { hits, unread } = await window.EstateSearch.commitSessions(
            { sha: q, repos, registry: window.__app?.REGISTRY_REPO, token: window.TOKEN });
          got = { q, hits, left: window.GH.leftOut(unread), loading: false };
        } catch (e) { got = { q, hits: [], left: { text: 'The commit could not be looked up: ' + window.GH.why(e) }, loading: false }; note(e, 'The finder does not say where commit ' + q + ' is'); }
        if (run === cmtRun) { this.cmt_ = got; this.rev_++; }
      },
      async searchSessions(q) {
        const run = ++sessRun;
        let got;
        this.sess_ = { q, hits: [], loading: true };
        this.rev_++;
        try {
          const S = window.__app;
          // The index kit, loaded on the tap that asks for it.
          if (!window.SessionIndex) await window.gh?.load?.('kits/session-index.js');
          const r = await window.EstateSearch.sessions(
            { q, registry: S.REGISTRY_REPO, token: window.TOKEN, hidden: S.estateHidden });
          got = { q, hits: r.hits, loading: false, note: r.note, noteTip: r.noteTip };
        } catch (e) { got = { q, hits: [], loading: false, error: window.GH.why(e) }; note(e, 'The finder found no session for ' + q); }
        if (run === sessRun) { this.sess_ = got; this.rev_++; }
      },

      get prRows() {
        const out = [];
        for (const [repo, e] of Object.entries(this.act_)) {
          for (const p of (e.openPRs || [])) {
            if (!p.head) continue;
            out.push({ repo, number: p.number, title: p.title || '', draft: !!p.draft,
                       head: p.head, state: 'open' });
          }
        }
        return out;
      },

      // Every PR the cache knows of, in any state: the open rows above plus
      // the crawl's any-state index (`branchPRs`), deduped by repo and number
      // with the open row winning, since it carries the session and the body.
      //
      // Why this exists beside prRows rather than replacing it: the two lanes
      // want different sets. Typing a NUMBER is a lookup, and #425 meaning
      // nothing because the PR merged last week is the finder failing at the
      // one thing a number can ask. Typing WORDS is discovery, competing for
      // three slots against file and session hits, and a hundred merged PRs
      // per repo would crowd it with history. So the number lane reads this
      // and the text lane keeps to what is open.
      get prAllRows() {
        const out = [...this.prRows];
        const seen = new Set(out.map(p => p.repo + '#' + p.number));
        for (const [repo, e] of Object.entries(this.act_)) {
          for (const p of (e.branchPRs || [])) {
            if (!p.head || seen.has(repo + '#' + p.number)) continue;
            out.push({ repo, number: p.number, title: p.title || '', draft: !!p.draft,
                       head: p.head, state: p.state || '' });
          }
        }
        return out;
      },

      // `@…` split into { repoFrag } (still choosing a repo) or { repo, path }
      // (inside one). The first slash is the boundary; repo is matched on the
      // estate short name, exactly, so the walk never guesses.
      parseWalk(q) {
        if (!q.startsWith('@')) return null;
        const rest = q.slice(1);
        const i = rest.indexOf('/');
        if (i < 0) return { repoFrag: rest };
        const frag = rest.slice(0, i).toLowerCase();
        const hit = (window.__app?.estateRepos || []).find(r => short(r.repo).toLowerCase() === frag);
        return hit ? { repo: hit.repo, path: rest.slice(i + 1) } : { repoFrag: frag };
      },
      // The immediate children of `dir` in a flat path list: folders first.
      listDir(paths, dir) {
        const seen = new Map();
        const p = dir ? dir + '/' : '';
        for (const path of paths) {
          if (!path.startsWith(p)) continue;
          const rest = path.slice(p.length);
          const i = rest.indexOf('/');
          if (i < 0) seen.set(rest, false);
          else if (!seen.has(rest.slice(0, i))) seen.set(rest.slice(0, i), true);
        }
        return [...seen.entries()].map(([name, isDir]) => ({ name, isDir }))
          .sort((a, b) => (b.isDir - a.isDir) || a.name.localeCompare(b.name));
      },

      // The dispatcher. Lanes are exclusive by query shape; the Jot fallback
      // rides every non-empty query. Each lane answers as SECTIONS, a heading
      // over its rows with the count of what it found; `rows` is their rows in
      // order, which is what the keyboard walks.
      get sections() {
        const S = window.__app;
        const q = this.q.trim();
        if (!S) return [];
        if (!q) return this.open ? this.groupSections() : [];
        const openRepo = window.Alpine?.store?.('browser')?.repo || '';
        const key = [q, this.rev_, Object.keys(this.expanded_).join(','), openRepo,
                     (S.estateRepos || []).length, S.hasToken?.() ? 1 : 0].join('|');
        if (memo?.key === key) return memo.val;
        const val = this.compute(S, q, openRepo);
        memo = { key, val };
        return val;
      },
      get rows() { return this.sections.flatMap(s => s.rows); },
      // THE EMPTY BOX'S DROPDOWN: the search groups (kits/search-groups.js,
      // the floor panel's Search pills), each opening the floor on that group
      // with the box's focus given up, so a phone's keyboard goes down. The
      // same table names both, so the two lists cannot differ.
      groupSections() {
        const G = window.SearchGroups?.GROUPS || [];
        if (!G.length) return [];
        return [{ id: 'groups', title: 'Search groups', total: 0, rows: G.map(g => ({
          key: 'g:' + g.key, icon: g.icon, kind: 'group', group: g.key, label: g.label, note: g.covers,
        })) }];
      },
      get footRows() { return this.sections.filter(s => s.foot).flatMap(s => s.rows); },

      compute(S, q, openRepo) {
        const ql = q.toLowerCase();
        const secs = [];
        // A section shows only when it has rows; `total` is what it found,
        // which can exceed what it shows.
        const sec = (id, title, rows, total = rows.length, extra = {}) => {
          if (rows.length) secs.push({ id, title, rows, total, ...extra });
        };

        // A PR's state decides its mark and its sub, so a merged row is not
        // mistaken for live work at a glance. The row still opens the BRANCH,
        // which is why a merged PR is worth finding at all: its branch is
        // still there, and the takeover is where you read it.
        const PR_STATE = {
          merged: { icon: 'ph-git-merge', word: 'merged' },
          closed: { icon: 'ph-x-circle', word: 'closed' },
        };
        const prRow = (p) => {
          const st = PR_STATE[p.state] || { icon: 'ph-git-pull-request', word: p.draft ? 'draft' : 'ready' };
          return {
            key: 'p:' + p.repo + '#' + p.number, icon: st.icon,
            label: '#' + p.number + ' ' + (p.title || p.head),
            sub: short(p.repo) + ' · ' + st.word,
            kind: 'branch', repo: p.repo, name: p.head,
          };
        };
        // `tail` marks a label whose informative end is its END (a path), so
        // the template truncates it from the left and the filename survives a
        // phone's width.
        const fileRow = (repo, path, sub, label) => ({
          key: 'f:' + repo + ':' + path, icon: 'ph-file', mono: true, tail: !label,
          label: label || path, kind: 'file', repo, path, sub: sub ?? short(repo),
        });
        const repoWalkRow = (r) => ({
          key: 'wr:' + r.repo, icon: r.icon || 'ph-folder', mono: true,
          label: short(r.repo), sub: 'open ▸', kind: 'complete', to: '@' + short(r.repo) + '/',
        });
        // Open-repo hits first; within a rank, the caller's order stands.
        const homeFirst = (list, repoOf) =>
          [...list].sort((a, b) => (repoOf(a) === openRepo ? 0 : 1) - (repoOf(b) === openRepo ? 0 : 1));
        // A session a search hit, and one an id names.
        const sessionRow = (h, find) => ({
          key: 's:' + h.id, icon: 'ph-chat-circle-text',
          label: h.ask ? String(h.ask).replace(/\s+/g, ' ').slice(0, 80) : h.id,
          sub: h.day, note: h.frag, kind: 'session', id: h.id, day: h.day, find,
        });
        const idRow = (h) => ({
          key: 'sid:' + h.id, icon: 'ph-chat-circle-text', mono: true,
          label: h.id, sub: h.day || '', note: h.title || '', kind: 'session', id: h.id, day: h.day,
        });
        // The way to the rest of a list this one cuts short.
        const restRow = (n, to) => ({ key: 'rest', icon: 'ph-rows', kind: 'go', dim: true,
          label: n.toLocaleString() + ' more in the floor panel', go: () => { this.$refs.box?.blur(); S.goSearch?.(to); } });
        const policyRow = (p) => ({
          key: 'h:' + p.id, icon: 'ph-tree-structure', mono: true,
          label: 'h:' + p.id, sub: p.title, kind: 'policy', id: p.id,
        });
        // Policies whose name or title holds `frag`: an exact name first, then
        // a name that starts with it, then one that contains it, then a title.
        const policyHits = (frag) => this.policyPool()
          .map(p => {
            const names = p.names.map(n => n.toLowerCase());
            const rank = names.includes(frag) ? 0 : names.some(n => n.startsWith(frag)) ? 1
              : names.some(n => n.includes(frag)) ? 2 : p.title.toLowerCase().includes(frag) ? 3 : -1;
            return { p, rank };
          })
          .filter(x => x.rank >= 0).sort((a, b) => a.rank - b.rank).map(x => x.p);
        // The row says what a tap does: the text goes to the Jot list.
        const jotRow = (text) => ({ key: 'jot', icon: 'ph-note-pencil', kind: 'jot', text,
          label: 'Add "' + (text.length > 40 ? text.slice(0, 40) + '…' : text) + '" to Jot' });
        // Lists whose title holds `frag`, then items whose text does: a title
        // that starts with it before one that contains it, the same for an
        // item. An empty `frag` names every list and no item. Items are
        // capped; lists are few enough to show whole.
        const listHits = (frag) => {
          if (!this.lists_) return { rows: [], total: 0 };
          const at = (s) => { const i = String(s || '').toLowerCase().indexOf(frag); return i < 0 ? -1 : i === 0 ? 0 : 1; };
          const lists = this.lists_.map(l => ({ l, rank: at(l.title) }))
            .filter(x => x.rank >= 0).sort((a, b) => a.rank - b.rank).map(x => x.l);
          const items = [];
          if (frag) for (const l of this.lists_) for (const it of l.items) {
            const text = String(it?.text || it?.name || it?.title || '').replace(/\s+/g, ' ').trim();
            const rank = Math.min(...[it?.text, it?.name, it?.title].map(at).map(r => r < 0 ? 9 : r));
            if (text && rank < 9) items.push({ l, it, text, rank });
          }
          items.sort((a, b) => a.rank - b.rank);
          const listRow = (l) => ({
            key: 'l:' + l.repo + ':' + l.path, icon: 'ph-' + l.icon, label: l.title,
            sub: window.plural(l.items.length, 'item'),
            kind: 'list', tab: listTab(l), floor: window.Lists.floorOf(l),
          });
          const itemRow = ({ l, it, text }) => ({
            key: 'li:' + l.repo + ':' + l.path + ':' + (it.id ?? it.created_at ?? text), icon: 'ph-' + l.icon,
            label: text, sub: l.title, kind: 'list', tab: listTab(l), floor: window.Lists.floorOf(l), turn: window.Lists.turnOf(l, it),
          });
          return { rows: [...lists.map(listRow), ...items.slice(0, CAP).map(itemRow)], total: lists.length + items.length };
        };

        // The lists that did not read, as a row under the ones that did.
        const listsLeft = this.leftRow('lists-unread', this.listsLeft_?.text, this.listsLeft_?.tip);

        // ── +idea: an explicit jot, the one-row lane ──────────────────────
        if (q.startsWith('+')) {
          const text = q.slice(1).trim();
          if (text && S.hasToken?.()) sec('jot', '', [jotRow(text)]);
          return secs;
        }

        // ── ?: the guide, read from the tables that drive the box ─────────
        if (q === '?') {
          sec('guide-lanes', 'What to type', LANES.map(l => ({
            key: 'gl:' + l.ex, icon: 'ph-keyboard', mono: true, dim: l.ex === 'text',
            label: l.ex, note: l.about,
            ...(l.ex.length <= 2 ? { kind: 'complete', to: l.ex } : { kind: 'noop' }),
          })));
          sec('guide-views', 'Views by prefix', viewPrefixes().map(v => ({
            key: 'gv:' + v.id, icon: v.icon, mono: true, kind: 'complete', to: v.prefix[0] + ':',
            label: v.prefix[0] + ':', note: (v.sub ? v.sub + ', ' : '') + v.title + (v.inline ? '; lists matching sessions here too' : ''),
          })));
          sec('guide-kinds', 'Search groups', [...GROUPS, ...FILE_KINDS, ...TAIL_GROUPS].map(k => ({
            key: 'gk:' + k.id, icon: k.icon, kind: 'noop', label: k.title, note: k.about,
          })));
          // The keys that reach a search box, as the shell's wireAppTypeahead
          // routes them (app/index.html).
          sec('guide-keys', 'Keys', [
            { key: 'gx:type', icon: 'ph-keyboard', kind: 'noop', mono: true, label: 'a letter, or /',
              note: 'types into the view\'s own filter where it shows one, else here' },
            { key: 'gx:ctrlf', icon: 'ph-keyboard', kind: 'noop', mono: true, label: 'Ctrl+F',
              note: 'the view\'s own filter; pressed again, the browser\'s find' },
            { key: 'gx:nav', icon: 'ph-keyboard', kind: 'noop', mono: true, label: '↑ ↓ Enter Esc',
              note: 'walk these rows, open one, clear then close' },
            { key: 'gx:enter', icon: 'ph-keyboard', kind: 'noop', mono: true, label: 'Enter on a word',
              note: 'lists every result in the floor panel; the empty box drops down its search groups' },
          ]);
          sec('guide-further', 'Search further', [
            { key: 'gf:contents', icon: 'ph-file-magnifying-glass', kind: 'noop', label: 'Words in files',
              note: 'the floor panel\'s Files group: file names and indexed words, default branches' },
            { key: 'gf:sessions', icon: 'ph-chat-circle-text', kind: 'noop', label: 'Sessions',
              note: 'captured session records, prompts and replies' },
          ]);
          return secs;
        }

        // ── view:words: a view by prefix, opened with its filter typed ─────
        const vp = this.viewPrefix(q, S);
        if (vp) {
          const frag = vp.frag, v = vp.v, rows = [];
          let more = 0;   // hits past the ones listed
          // session: answers in place too: an id names its session, and three
          // characters run the grep (onInput starts it) whose hits replace
          // the wait row.
          if (v.inline && frag) {
            rows.push(...this.sidLeft(frag));
            if (this.sid_?.q === frag) {
              rows.push(...this.sid_.hits.map(idRow));
            }
            const slot = this.sess_?.q === frag ? this.sess_ : null;
            if (slot?.loading || (!slot && frag.length >= 3 && S.hasToken?.())) {
              rows.push({ key: 'vs:load', icon: 'ph-circle-notch', kind: 'noop', spin: true, dim: true, label: 'Searching sessions…' });
            } else if (slot?.error) {
              rows.push({ key: 'vs:err', icon: 'ph-warning', kind: 'noop', label: 'Session search failed', note: slot.error });
            } else if (slot) {
              rows.push(...slot.hits.slice(0, FILES_MORE).map(h => sessionRow(h, slot.q)));
              if (slot.hits.length > FILES_MORE) { rows.push(restRow(slot.hits.length - FILES_MORE, { q: frag, group: 'sessions' })); more = slot.hits.length - FILES_MORE; }
              rows.push(...this.leftRow('vs:left', slot.note, slot.noteTip));
              if (!slot.hits.length && !slot.note) rows.push({ key: 'vs:none', icon: 'ph-chat-circle-text', kind: 'noop', dim: true, label: 'No session holds it' });
            }
          }
          rows.push({ key: 'vp:' + v.id, icon: 'ph-arrow-right', kind: 'view-seed', dim: rows.length > 0, vp: v, frag,
                      label: frag ? 'Filter ' + v.title + ' for "' + frag + '"' : 'Open ' + v.title,
                      sub: (v.sub ? v.sub + ' ' : '') + '→' });
          sec('view-' + v.id, v.title, rows, rows.filter(r => r.kind === 'session').length + more || rows.length);
          return secs;
        }

        // ── kind:name: every file of one kind ─────────────────────────────
        // `skill:` lists every skill in every estate repo, `skill:sa` narrows
        // to the names holding `sa`; the same for each FILE_KINDS row's
        // prefixes. Read from the file index, so it lists what the index
        // holds (a folder past FOLDER_CAP is a count, not names). Tried before
        // the address lane, which would otherwise read `skill:x` as a repo.
        const km = q.match(/^\/?([a-z]+):(.*)$/i);
        // ── list:name: the Lists view's lists ─────────────────────────────
        if (km && /^lists?$/i.test(km[1])) {
          const { rows, total } = listHits(km[2].trim().toLowerCase());
          sec('lists', 'Lists', [...rows, ...listsLeft,
            { key: 'lists-all', icon: 'ph-arrow-right', kind: 'go', dim: true,
              label: 'All lists', sub: 'Lists →', go: () => S.goLists?.() }], total);
          if (!this.lists_ && !this.listsLeft_) sec('lists-wait', '', this.waitRow('lists-wait', 'Reading the lists…'));
          return secs;
        }
        const kk = km && FILE_KINDS.find(k => k.prefix?.includes(km[1].toLowerCase()));
        if (kk) {
          const frag = km[2].trim().toLowerCase(), hub = hubRepo(), hits = [];
          const members = new Set((S.estateRepos || []).map(r => r.repo));
          for (const [repo, r] of Object.entries(this.idx_?.repos || {})) {
            if (members.size && !members.has(repo)) continue;
            for (const [dir, names] of Object.entries(r.dirs || {})) {
              if (!Array.isArray(names)) continue;
              for (const n of names) {
                const path = dir ? dir + '/' + n : n;
                if (repo === hub && POLICY_FILE.test(path)) continue;
                const m = path.match(kk.test);
                if (!m || (frag && !kk.label(m).toLowerCase().includes(frag))) continue;
                hits.push({ repo, path, m, label: kk.label(m) });
              }
            }
          }
          hits.sort((a, b) => a.label.localeCompare(b.label) || a.repo.localeCompare(b.repo));
          sec(kk.id, kk.title, [
            // Every one: asking for a kind is asking for the whole list.
            ...homeFirst(hits, h => h.repo).slice(0, KIND_ALL).map(h =>
              kindRow(S, kk, h, h.m, fileRow(h.repo, h.path, short(h.repo), h.label))),
            ...(kk.all ? [{ key: kk.id + '-all', icon: 'ph-arrow-right', kind: 'go', dim: true,
                            label: kk.all.label, sub: kk.all.sub,
                            go: () => { kk.all.go(S); if (kk.all.seed && frag) this.seedView(frag); } }] : []),
          ], hits.length);
          if (!this.idx_) sec('kind-wait', '', this.waitRow('kind-wait', 'Reading the file index…',
            this.idxLeft_ || (this.idx_ === false && 'The registry holds no index of file names')));
          return secs;
        }

        // ── h:name: a house policy ────────────────────────────────────────
        // Names only here; the plain lane also matches titles. The last row
        // opens the Policy tab itself, so a name that matches nothing still
        // leads somewhere.
        const hm = q.match(/^\/?(?:h|policy|policies):(.*)$/i);
        if (hm) {
          const frag = hm[1].trim().toLowerCase();
          const hits = policyHits(frag).filter(p => p.names.some(n => n.toLowerCase().includes(frag)));
          sec('policies', 'Policies', [
            ...hits.slice(0, FILES_MORE).map(policyRow),
            { key: 'h-all', icon: 'ph-arrow-right', kind: 'policies-tab', dim: true,
              label: 'All policies', sub: 'Map →', frag },
          ], hits.length);
          return secs;
        }

        // A pasted address, resolved exactly. Null when the query has that
        // shape but names nothing, and the plain lane then reads it as text.
        const address = () => {
          if (!/[@:]/.test(q)) return null;
          // Expand a short repo head ("home@x", "wt:lib/…") to owner/name when
          // exactly one estate repo matches; a full owner/repo passes through.
          const em = q.match(/^([\w.-]+)([@:].*)$/);
          let eq = q;
          if (em && !/^[\w.-]+\/[\w.-]+[@:]/.test(q)) {
            const m = (S.estateRepos || []).filter(r => short(r.repo).toLowerCase() === em[1].toLowerCase());
            if (m.length === 1) eq = m[0].repo + em[2];
          }
          const addr = window.RepoAddress?.parse(eq);
          if (addr) return { key: 'a:' + eq, icon: 'ph-file-code', mono: true, tail: true,
                             label: window.RepoAddress.fmt(addr), sub: 'open file', kind: 'addr', addr };
          const bm = eq.match(/^([\w.-]+\/[\w.-]+)@(.+)$/);
          return bm ? { key: 'b:' + bm[1] + '@' + bm[2], icon: 'ph-git-branch', mono: true,
                        label: short(bm[1]) + '@' + bm[2], sub: 'open branch',
                        kind: 'branch', repo: bm[1], name: bm[2] } : null;
        };
        let addrRow = null;

        // ── #123 / 123: a PR number, estate-wide ──────────────────────────
        const dm = q.match(/^#(\d*)$|^(\d+)$/);
        if (dm) {
          const digits = dm[1] ?? dm[2] ?? '';
          // `#` alone is a LIST and digits are a LOOKUP, which is why the two
          // read different sets. Bare `#` answers "what is in flight", where
          // every PR the estate ever had would bury the handful that are open;
          // a number is asking after one PR, and its state is the answer, not
          // the filter.
          const pool = digits ? this.prAllRows : this.prRows;
          const hits = pool.filter(p => String(p.number).startsWith(digits));
          sec('prs', digits ? 'Pull requests' : 'Open pull requests',
              [...homeFirst(hits, p => p.repo).slice(0, CAP).map(prRow), ...this.leftRow('prs-left', this.actLeft_)], hits.length);
        } else if (q.startsWith('@')) {
          // ── @: repo-then-file navigation ──────────────────────────────
          const w = this.parseWalk(q);
          const out = [];
          let found = 0;
          if (w.repo == null) {
            // Still choosing the repository.
            const fl = (w.repoFrag || '').toLowerCase();
            const repos = (S.estateRepos || []).filter(r => short(r.repo).toLowerCase().includes(fl));
            sec('walk', 'Repos', repos.slice(0, CAP).map(repoWalkRow), repos.length);
            return secs;
          } else if (!this.trees_[w.repo]) {
            out.push(...this.waitRow('load:' + w.repo, 'Loading ' + short(w.repo) + ' tree…', this.treeLeft_[w.repo]));
          } else {
            const { paths, truncated } = this.trees_[w.repo];
            const cut = w.path.lastIndexOf('/');
            const dir = cut < 0 ? '' : w.path.slice(0, cut);
            const rem = (cut < 0 ? w.path : w.path.slice(cut + 1)).toLowerCase();
            const base = '@' + short(w.repo) + '/' + (dir ? dir + '/' : '');
            const here = this.listDir(paths, dir).filter(e => e.name.toLowerCase().includes(rem));
            found = here.length;
            for (const e of here.slice(0, CAP)) {
              out.push(e.isDir
                ? { key: 'wd:' + w.repo + ':' + dir + '/' + e.name, icon: 'ph-folder', mono: true,
                    label: e.name + '/', sub: 'open ▸', kind: 'complete', to: base + e.name + '/' }
                : fileRow(w.repo, (dir ? dir + '/' : '') + e.name, '', e.name));
            }
            // The fuzzy layer: the whole tree, so a fragment lands without a
            // walk. Skipped for hits the listing already shows.
            if (rem.length >= 2) {
              const listed = new Set(here.map(e => (dir ? dir + '/' : '') + e.name));
              const frag = w.path.toLowerCase();
              const fz = paths.filter(p => p.toLowerCase().includes(frag) && !listed.has(p));
              out.push(...fz.slice(0, CAP).map(p => fileRow(w.repo, p, '')));
              found += fz.length;
            }
            if (found > out.length) out.push(restRow(found - out.length, { q: rem, group: 'files', repo: w.repo, path: dir }));
            if (truncated) out.push({ key: 'trunc', icon: 'ph-warning', kind: 'noop',
                                      label: 'Tree truncated by GitHub; deep paths may be missing' });
          }
          sec('walk', short(w.repo) + '/' + (w.path.lastIndexOf('/') > 0 ? w.path.slice(0, w.path.lastIndexOf('/')) : ''), out, found || out.length);
          return secs;
        } else if ((addrRow = address())) {
          // ── A pasted address: resolve exactly, suggest nothing ──────────
          sec('address', 'Address', [addrRow]);
          return secs;
        } else if (this.sess_ && this.sess_.q === q) {
          // ── Results mode: a ran session search for THIS query replaces the
          // lanes until the query changes or the clear row dismisses it.
          // Editing a character falls back; retyping the query returns the
          // cached hits, which is why the clear row exists.
          const slot = this.sess_;
          if (slot.loading) {
            sec('sessions', 'Sessions', [{ key: 'sess:load', icon: 'ph-circle-notch', kind: 'noop', spin: true,
                       label: 'Searching sessions…' }]);
          } else if (slot.error) {
            // The full error rides the fragment line, where there is room: a
            // truncated error is the one row that cannot be allowed to clip.
            sec('sessions', 'Sessions', [{ key: 'sess:err', icon: 'ph-warning', kind: 'clear',
                       label: 'Session search failed', sub: 'clear', note: slot.error }]);
          } else {
            sec('sessions', 'Sessions', [
              { key: 'sess:head', icon: 'ph-x-circle', kind: 'clear',
                label: window.plural(slot.hits.length, 'session hit'),
                sub: 'clear' },
              ...slot.hits.map(h => sessionRow(h, slot.q)),
              ...this.leftRow('sess:left', slot.note, slot.noteTip),
            ], slot.hits.length);
          }
        } else {
          // ── Plain text: where to go, file names, PR titles, deeper passes ─
          const pre = (s) => (s.toLowerCase().startsWith(ql) ? 0 : 1);
          // ENTER LISTS THE ANSWER IN THE FLOOR PANEL: this row heads the
          // plain answer, so it is the row Enter takes, and the arrows reach
          // the rows below it. The floor's Search page lists every group in
          // full, the page area above showing what a tap opens (inquiry
          // floor-consolidation-i43015, question 2). A session an id names
          // stays first, so Enter on an id still opens it.
          const floorRow = { key: 'floor', icon: 'ph-rows', kind: 'floor', label: 'List results in the floor panel', sub: 'Enter' };
          if (this.sid_?.q !== q || !this.sid_.hits.length) sec('floor', '', [floorRow]);
          sec('session-ids', 'Sessions', this.sidLeft(q));
          // An id-shaped query names a session: it heads the answer.
          if (this.sid_?.q === q) {
            sec('session-ids', 'Sessions', this.sid_.hits.map(idRow));
            if (this.sid_.hits.length) sec('floor', '', [floorRow]);
          }
          // A sha-shaped query may name a commit: a tap reads it in every
          // repo and names the session that made it.
          if (/^(?=[0-9]*[a-f])[0-9a-f]{7,40}$/.test(ql) && S.hasToken?.()) {
            const c = this.cmt_?.q === q ? this.cmt_ : null;
            sec('commits', 'Commits', c && !c.loading
              ? [...c.hits.map(h => h.session ? {
                  key: 'c:' + h.repo + h.sha, icon: 'ph-git-commit', mono: true,
                  label: short(h.repo) + '@' + h.sha.slice(0, 9), sub: h.session.id,
                  note: h.subject, kind: 'session', id: h.session.id, day: h.session.day,
                } : {
                  key: 'c:' + h.repo + h.sha, icon: 'ph-git-commit', mono: true,
                  label: short(h.repo) + '@' + h.sha.slice(0, 9), sub: h.sessionUnread ? 'session not read' : h.link ? 'session not on file' : 'no session trailer',
                  note: h.subject + (h.author ? ' · ' + h.author : ''), kind: 'url',
                  url: window.RepoAddress?.github.commit(h.repo, h.sha) || '',
                }), ...this.leftRow('c-left', c.left?.text, c.left?.tip),
                 ...(c.hits.length || c.left ? [] : [{ key: 'c-none', icon: 'ph-git-commit', kind: 'noop', dim: true, label: 'No repo has this commit' }])]
              : [{ key: 'c-gate', icon: c?.loading ? 'ph-circle-notch' : 'ph-git-commit', spin: !!c?.loading,
                   kind: c?.loading ? 'noop' : 'commit-gate', label: 'Commit ' + q.slice(0, 9),
                   sub: c?.loading ? 'reading every repo…' : 'find it and its session' }]);
          }
          const repos = (S.estateRepos || [])
            .filter(r => r.repo.toLowerCase().includes(ql))
            .sort((a, b) => pre(short(a.repo)) - pre(short(b.repo)));
          const views = [...(S.estateNav || []), ...(S.appNav || [])]
            .filter(v => (v.label || '').toLowerCase().includes(ql));
          // Repos and views each under their own heading, which says what a
          // row is, so the rows carry no "repo" or "view" beside the name.
          sec('repos', 'Repos', repos.slice(0, 4).map(r => ({
            key: 'r:' + r.repo, icon: r.icon || 'ph-folder', mono: true,
            label: short(r.repo), kind: 'repo', repo: r.repo,
          })), repos.length);
          sec('views', 'Views', views.slice(0, 4).map(v => ({
            key: 'v:' + (v.key || v.view) + ':' + v.label, icon: v.icon || 'ph-square',
            label: v.label, kind: 'view', go: v.go,
          })), views.length);
          if (ql.length >= 2) {
            const lh = listHits(ql);
            sec('lists', 'Lists', [...lh.rows, ...listsLeft], lh.total);
          }

          // A bare `h` is the start of `h:`, so it lists every policy, as `h:`
          // does. Any other single letter matches too much to be an answer.
          if (ql === 'h') {
            const pols = policyHits('');
            sec('policies', 'Policies', pols.slice(0, FILES_MORE).map(policyRow), pols.length);
          } else if (ql.length >= 2) {
            const pols = policyHits(ql);
            sec('policies', 'Policies', pols.slice(0, CAP).map(policyRow), pols.length);
          }

          const further = [];
          if (ql.length >= 2) {
            const members = new Set((S.estateRepos || []).map(r => r.repo));
            if (this.idx_ && window.FileIndex) {
              // Every estate repo at its default branch, from the registry's
              // index. Scoped to the sidebar's members, so a hidden repo stays
              // hidden here as it does everywhere else.
              const scoped = { repos: Object.fromEntries(Object.entries(this.idx_.repos || {})
                .filter(([r]) => !members.size || members.has(r))) };
              const res = window.FileIndex.search(scoped, q, { preferRepo: openRepo, cap: KIND_SCAN });
              // Split the hits by kind. A policy's skill file is dropped: the
              // Policies section above answers for it. Counts are exact while
              // the query matches at most KIND_SCAN files; past that, the
              // kinds count what was scanned and Files takes the remainder.
              const hub = hubRepo(), plain = [], byKind = new Map();
              for (const h of res.hits) {
                if (h.repo === hub && POLICY_FILE.test(h.path)) continue;
                const k = kindOf(h.path);
                if (!k) { plain.push(h); continue; }
                if (!byKind.has(k.id)) byKind.set(k.id, []);
                byKind.get(k.id).push(h);
              }
              for (const k of FILE_KINDS) {
                const hits = byKind.get(k.id) || [];
                sec(k.id, k.title, hits.slice(0, CAP).map(h => {
                  const m = h.path.match(k.test);
                  return kindRow(S, k, h, m, fileRow(h.repo, h.path, short(h.repo), k.label(m)));
                }), hits.length);
              }
              res.total -= res.hits.length - plain.length;
              const shown = this.expanded_.files ? FILES_MORE : FILES_SHOWN;
              const rows = plain.slice(0, shown).map(h => fileRow(h.repo, h.path));
              // A folder stored as its count (file-index.js, FOLDER_CAP) answers
              // as itself: the files in it are not listed, the folder is.
              rows.push(...res.folders.slice(0, 3).map(f => ({
                key: 'fd:' + f.repo + ':' + f.path, icon: 'ph-folder', mono: true, tail: true,
                label: f.path + '/', sub: short(f.repo) + ' · ' + f.count.toLocaleString() + ' files',
                kind: 'folder', repo: f.repo, path: f.path,
              })));
              if (res.total > shown && !this.expanded_.files) {
                rows.push({ key: 'more:files', icon: 'ph-caret-down', kind: 'more', sec: 'files', dim: true,
                            label: (res.total - shown).toLocaleString() + ' more' });
              } else if (res.total > shown) {
                rows.push({ key: 'all:files', icon: 'ph-rows', kind: 'search-names', dim: true,
                            label: 'All ' + res.total.toLocaleString() + ' in the floor panel' });
              }
              sec('files', 'Files', rows, res.total + res.folders.length);
            } else {
              // No index yet: the trees already cached, the open repo's first.
              const files = [];
              for (const [repo, t] of Object.entries(this.trees_)) {
                for (const p of t.paths) if (p.toLowerCase().includes(ql)) files.push({ repo, path: p });
              }
              const ranked = files.sort((a, b) =>
                   (a.repo === openRepo ? 0 : 1) - (b.repo === openRepo ? 0 : 1)
                || pre(a.path.split('/').pop()) - pre(b.path.split('/').pop()));
              sec('files', Object.keys(this.trees_).length === 1 && openRepo ? 'Files in ' + short(openRepo) : 'Files',
                  [...ranked.slice(0, CAP).map(f => fileRow(f.repo, f.path)), ...this.leftRow('idx-left', this.idxLeft_)], files.length);
              if (S.hasToken?.() && this.treesMissing) {
                further.push({ key: 'deep', icon: this.deepLoading ? 'ph-circle-notch' : 'ph-binoculars',
                               kind: this.deepLoading ? 'noop' : 'deep', spin: this.deepLoading,
                               label: this.deepLoading ? 'Loading estate trees…' : 'File names, every repo' });
              }
            }
          }

          const prs = this.prRows.filter(p => p.title.toLowerCase().includes(ql));
          sec('prs', 'Pull requests', [...homeFirst(prs, p => p.repo).slice(0, 3).map(prRow), ...(ql.length >= 2 ? this.leftRow('prs-left', this.actLeft_) : [])], prs.length);

          // The two deeper passes, each behind a tap: file CONTENTS through
          // the crawled Markdown index, and the captured SESSION records greped
          // client-side. Three characters before either offers, since a
          // shorter needle matches everything. NO gate repeats the query: it
          // is sitting in the input directly above, and on a phone the
          // repetition truncated every label to the same word (measured: four
          // rows all reading "Search…", indistinguishable). The label leads
          // with what is DIFFERENT about each pass.
          if (S.hasToken?.() && ql.length >= 3) {
            further.push({ key: 'code-gate', icon: 'ph-file-magnifying-glass', kind: 'code-gate',
                           label: 'Words in files', sub: 'floor panel' });
            further.push({ key: 'sess-gate', icon: 'ph-chat-circle-text', kind: 'sess-gate',
                           label: 'Sessions', sub: 'captured records' });
          }
          sec('further', 'Search further', further, 0);
        }

        // ── The floor: nothing typed here is lost ─────────────────────────
        // Plain text and #digits only: a walk in progress or a pasted address
        // is never an idea, so offering to jot it mid-walk is noise (both
        // returned above). Like the gates, it does not repeat the query.
        if (S.hasToken?.()) sec('jot', '', [jotRow(q)], 1, { rule: true });
        sec('about', '', [{ key: 'about', icon: 'ph-question', kind: 'complete', to: '?', dim: true,
                            label: 'How search works' }], 1, { foot: true });
        return secs;
      },

      act(r) {
        const S = window.__app;
        if (r.kind === 'noop') return;
        // Completion rows rewrite the input and keep the walk going; every
        // other kind acts and clears.
        if (r.kind === 'complete') {
          this.q = r.to;
          this.active = 0;
          this.$refs.box?.focus();
          const w = this.parseWalk(r.to);
          if (w?.repo) this.ensureTree(w.repo);
          return;
        }
        if (r.kind === 'deep') { this.loadAllTrees(); this.$refs.box?.focus(); return; }
        if (r.kind === 'more') { this.expanded_ = { ...this.expanded_, [r.sec]: true }; this.$refs.box?.focus(); return; }
        if (r.kind === 'commit-gate') { this.lookupCommit(this.q.trim()); this.$refs.box?.focus(); return; }
        if (r.kind === 'url') { window.open(r.url, '_blank', 'noopener'); return; }
        if (r.kind === 'sess-gate') { this.searchSessions(this.q.trim()); this.$refs.box?.focus(); return; }
        if (r.kind === 'clear') { this.sess_ = null; this.rev_++; this.$refs.box?.focus(); return; }
        // The floor panel's Search page takes the query, or the group picked
        // from the empty box's dropdown; the box gives up its focus, so a
        // phone's keyboard goes down over the list.
        if (r.kind === 'floor' || r.kind === 'code-gate' || r.kind === 'search-names' || r.kind === 'group') {
          const q = this.q.trim();
          this.q = ''; this.open = false; this.$refs.box?.blur();
          S?.goSearch?.(r.kind === 'group' ? { group: r.group } : { q, group: r.kind === 'floor' ? '' : 'files' });
          return;
        }
        // A folder the index holds as a count: the floor panel lists it, one
        // level, which is where a folder of thousands is readable at all.
        if (r.kind === 'folder') {
          this.q = ''; this.open = false; this.$refs.box?.blur();
          S?.goSearch?.({ q: '', group: 'files', repo: r.repo, path: r.path });
          return;
        }
        this.q = '';
        this.open = false;
        if (r.kind === 'repo') S?.openPinned?.(r.repo);
        else if (r.kind === 'view' || r.kind === 'go') r.go?.();
        else if (r.kind === 'policy') S?.goPolicy?.(r.id);
        else if (r.kind === 'policies-tab') { S?.goMap?.('policy'); if (r.frag) this.seedView(r.frag); }
        else if (r.kind === 'view-seed') { r.vp.go(S); if (r.frag) this.seedView(r.frag); }
        else if (r.kind === 'list' && r.turn) {
          // The build the app runs rides along, or the address would load another one.
          const use = new URLSearchParams(location.search).get('use');
          S?.openLinkRoute?.({ kind: 'app', here: true, href: '?' + new URLSearchParams({ ...r.turn, ...(use && { use }) }) });
        }
        else if (r.kind === 'list' && r.floor) S?._fabData?.()?.openFloor?.(r.floor);
        else if (r.kind === 'list') S?.goLists?.(r.tab);
        else if (r.kind === 'branch') {
          document.dispatchEvent(new CustomEvent('web-tools:open-branch-detail',
            { detail: { repo: r.repo, name: r.name } }));
        }
        else if (r.kind === 'session') {
          document.dispatchEvent(new CustomEvent('web-tools:open-session',
            { detail: { id: r.id, day: r.day, find: r.find || '' } }));
        }
        else if (r.kind === 'file') this.openAddr({ repo: r.repo, ref: '', path: r.path });
        else if (r.kind === 'addr') this.openAddr(r.addr);
        else if (r.kind === 'jot') this.jotThis(r.text);
      },

      // A file opens in the house reader: the shared viewer (viewer.js) in a
      // swipe-deck takeover over whatever view is showing, as the Program
      // view opens a charter. The deck's header offers the Files view for the
      // tree around it. A file the reader has no mode for (BROWSE_ONLY), or a
      // page without the deck kit, opens in the Files view.
      async openAddr(addr) {
        if (!BROWSE_ONLY.test(addr.path || '') && await this.readAddr(addr)) return;
        return this.browseAddr(addr);
      },
      // Browse the repo at the address's ref (unspecified falls through to
      // the default branch, RepoAddress's rule) and open the path.
      async browseAddr(addr) {
        const S = window.__app;
        if (!S) return;
        await S.ensureBrowser?.(addr.repo, addr.ref || undefined);
        S.openFile?.(addr.path);
      },
      // The deck, drilled from one already open so Back returns to it. False
      // when there is no deck to open, for the caller to fall back.
      async readAddr(addr) {
        if (!window.swipeDeck && window.gh?.load) { try { await window.gh.load('kits/swipe-deck.js'); } catch { /* fall back */ } }
        if (!window.swipeDeck || !window.Alpine) return false;
        const { repo, path } = addr, ref = addr.ref || '';
        const name = path.split('/').pop(), dir = path.slice(0, -name.length - 1);
        const where = short(repo) + (ref ? '@' + ref : '');
        const parent = window.swipeDeck.top?.() || null;
        const opts = {
          count: 1, start: 0, title: name, subtitle: [where, dir].filter(Boolean).join(' · '), icon: 'ph-file-text',
          // HEAD where the address names no ref: GitHub resolves it to the
          // default branch.
          link: { href: window.RepoAddress?.github?.blob(repo, ref || 'HEAD', path) || '',
                  icon: 'ph-github-logo', title: 'Open ' + path + ' on GitHub' },
          actions: [{ icon: 'ph-tree-structure', title: 'Open in the Files view',
                      onClick: () => { deck?.close?.(); this.browseAddr(addr); } }],
          index: () => ({ title: name, subtitle: path, icon: 'ph-file-text' }),
          render: (i, slide) => this.mountFile(addr, slide),
          release: (i, slide) => { slide.replaceChildren(); },
          slideScroll: false, innerClass: 'h-full w-full min-w-0', immersive: true,
          onClose: () => { deck = null; },
        };
        deck = parent ? window.swipeDeck.drill(parent, opts) : window.swipeDeck.open(opts);
        return true;
      },
      // One slide: the viewer, opened in the mode a chosen file reads in
      // (ViewRegistry.READ_MODE: Markdown rendered, JSON as a tree, CSV as a
      // table), with no header of its own, since the deck's names the file.
      mountFile(addr, slide) {
        const el = document.createElement('div');
        el.className = 'flex flex-col h-full w-full min-w-0 overflow-hidden';
        el.setAttribute('x-data', "viewer({ bindStore: false, fill: true, identify: false, defaultMode: (f) => window.ViewRegistry.READ_MODE(f) })");
        el.dataset.finderFile = addr.path;
        slide.append(el);
        window.Alpine.initTree(el);
        const repo = addr.repo, ref = addr.ref || '';
        (async () => {
          try {
            // With no ref named, the repository's own default branch, or the
            // branch a selection puts it on.
            const gh = new window.GH({ token: window.TOKEN, repo, ref: ref || window.GH.refFor?.(repo) || 'HEAD' });
            const res = await job('open ' + addr.path.split('/').pop(), () => gh.get(addr.path));
            if (el.isConnected) await el.__viewer?.show(addr.path, res.text, { repo, ref });
          } catch (e) {
            note(e, repo + ':' + addr.path + ' is not shown');
            if (!el.isConnected) return;
            el.remove();
            const said = document.createElement('p');
            said.className = 'text-base text-base-content/60 text-center py-16';
            said.textContent = 'Could not load it: ' + (e?.message || e);
            slide.append(said);
          }
        })();
      },

      // Append to the pile through kits/lists.js, which reads the file fresh,
      // since the Lists pane is a second writer. Text that was not saved goes
      // back in the box.
      async jotThis(text) {
        const S = window.__app;
        if (!text || !S?.hasToken?.()) return;
        const toast = window.Alpine?.store?.('toast');
        try {
          const reg = new window.GH({ token: window.TOKEN, repo: S.REGISTRY_REPO, ref: 'main' });
          if (typeof reg.save !== 'function' && window.gh?.load) await window.gh.load('gh-store.js');
          if (!window.Lists && window.gh?.load) await window.gh.load('kits/lists.js');
          const item = { id: window.Lists.newId('j'), text, created_at: new Date().toISOString() };
          const clip = text.length > 40 ? text.slice(0, 40) + '…' : text;
          await job('add a jot', () => window.Lists.append(reg, JOT_PATH, item, 'Jot "' + clip + '" via Web Tools'));
          toast?.('note-pencil', 'Jotted', 'alert-success', 2200);
        } catch (e) {
          toast?.('warning', 'Jot failed: ' + (e?.message || e), 'alert-error', 5600);
          note(e, 'A jot was not saved');
          if (!this.q) { this.q = '+' + text; this.open = true; }
        }
      },
    };
  });
});
