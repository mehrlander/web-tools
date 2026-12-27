// kits/fab-search.js: the floor panel's Files tab, a search over the estate and the folders it covers (window.FabSearch).
// One box over files, sessions, chats, policies, lists and pull requests; empty,
// it lists a repository's folder.
//
// A part of the launcher (alpineComponents/fab.js, FAB_KITS, which says when it
// loads): these members become the launcher's own, so `this` is the launcher.
// Its markup runs on a page that booted the hub (lib/entry.js), whose theme
// registration makes daisyUI's colours resolve in any utility family.

// This tab's anatomy (FLOOR_ANATOMY in alpineComponents/fab.js says what an entry holds).
const FLOOR_ANATOMY = {
  search: {
    template: 'SEARCH_BODY', pattern: 'list',
    departs: 'A fixed head (group select, search box, repo, branch and folder crumb) over the list, the one part that scrolls; with the box empty the list is the scope\'s folder, typed it is the search\'s hits, and a row opens in the page area above.',
    loaders: ['floorSearchRun', '_fsBrowse'],
    parts: [
      { part: 'List', fields: [
        { field: 'hit count', kind: 'derived', from: 'the hits' },
        { field: 'folder', kind: 'browser', from: 'memory:the repository and branch the page shows, or the ones chosen here' },
        { field: 'folders and files', kind: 'endpoint', from: 'GET /repos/{owner}/{repo}/git/trees/{branch}?recursive=1' },
      ] },
      { part: 'Item', fields: [
        { field: 'name hits', kind: 'file', from: 'mehrlander/web-tools-private:state/files.json', key: 'repos.{repo}.dirs.{dir}[]' },
        { field: 'content hits', kind: 'file', from: 'mehrlander/web-tools-private:state/content-index.json', key: 'repos.{repo}.shards[]' },
        { field: 'content hits: the words', kind: 'file', from: 'mehrlander/web-tools-private:state/content-index/{owner}.{repo}.{group}.{n}.json' },
        { field: 'line a content hit quotes', kind: 'file', from: '{owner}/{repo}:{path}', key: 'first line that holds the word' },
        { field: 'Sessions: sessions', kind: 'file', from: 'mehrlander/web-tools-private:state/sessions.json', key: 'rows[].{id,day,title,ask}' },
        { field: 'Sessions: what was said', kind: 'file', from: 'mehrlander/web-tools-private:state/sessions-index/{YYYY-MM}.json', key: 'the month\'s words' },
        { field: 'Sessions: records in the archive', kind: 'endpoint', from: 'GET /repos/mehrlander/session-histories/git/trees/main?recursive=1', key: 'tree[].path' },
        { field: 'Sessions: which show, from Activity', kind: 'browser', from: 'memory:the sessions the Activity view handed over' },
        { field: 'Sessions: titles', kind: 'file', from: 'mehrlander/web-tools-private:state/session-topics.json', key: 'sessions.{short}.title, on the background branch' },
        { field: 'Chats: chats', kind: 'file', from: 'mehrlander/chat-histories:annotations/catalog/by-month/{YYYY-MM}.json', key: 'titles and dates' },
        { field: 'Chats: summaries', kind: 'file', from: 'mehrlander/chat-histories:annotations/summaries/by-month/{YYYY-MM}.json', key: 'summaries' },
        { field: 'Policies: policies', kind: 'file', from: 'mehrlander/web-tools:docs/house-policies.md', key: '### headings' },
        { field: 'Lists: lists and their items', kind: 'file', from: 'mehrlander/web-tools-private:lists/{list}.json', key: 'title, items[]' },
        { field: 'Lists: prompts', kind: 'file', from: 'mehrlander/web-tools-private:lists/prompts.json', key: 'items[]' },
        { field: 'Lists: questions', kind: 'file', from: 'mehrlander/web-tools-private:lists/questions.json', key: 'items[]' },
        { field: 'Lists: this repository\'s lists', kind: 'file', from: 'mehrlander/web-tools:lists/{list}.json', key: 'title, items[]' },
        { field: 'Pull requests: open pull requests', kind: 'file', from: 'mehrlander/web-tools-private:state/activity.json', key: 'repos.{repo}.openPRs[].{number,title,head,draft}' },
        { field: 'repositories searched', kind: 'file', from: 'mehrlander/web-tools-private:state/configs.json', key: 'repos, less the hidden ones, through the app\'s estate list' },
      ] },
      { part: 'Title', fields: [
        { field: 'file name', kind: 'derived', from: 'the hit\'s path' },
      ] },
      { part: 'Meta', fields: [
        { field: 'kind icon', kind: 'derived', from: 'the hit\'s extension' },
        { field: 'repo', kind: 'derived', from: 'the hit\'s repository' },
        { field: 'where it opens', kind: 'derived', from: 'the file\'s kind in FLOOR_HOMES' },
        { field: 'size or file count', kind: 'derived', from: 'the tree entry' },
      ] },
      { part: 'Summary', fields: [
        { field: 'folder', kind: 'derived', from: 'the hit\'s path' },
      ] },
    ],
    models: [
      { row: 'One file whose name or text matches the words typed.',
        key: 'the repository, branch and file path',
        base: ['mehrlander/web-tools-private:state/files.json', 'mehrlander/web-tools-private:state/content-index/{owner}.{repo}.{group}.{n}.json', 'GET /repos/{owner}/{repo}/git/trees/{branch}?recursive=1'],
        joined: {
          'mehrlander/web-tools-private:state/configs.json': 'repository',
          '{owner}/{repo}:{path}': 'repository and file path',
        },
      },
      { list: 'folder', label: 'Files, nothing typed',
        row: 'One folder or file in the folder shown.',
        key: 'the path in the repository and branch chosen',
        base: ['GET /repos/{owner}/{repo}/git/trees/{branch}?recursive=1'],
      },
      { list: 'sessions', label: 'Sessions',
        row: 'One session that matches the words typed.',
        key: 'the short session id',
        base: ['mehrlander/web-tools-private:state/sessions.json', 'mehrlander/web-tools-private:state/session-topics.json', 'GET /repos/mehrlander/session-histories/git/trees/main?recursive=1'],
        joined: {
          'mehrlander/web-tools-private:state/sessions-index/{YYYY-MM}.json': 'short session id',
          'memory:the sessions the Activity view handed over': 'short session id',
        },
        note: {
          'mehrlander/web-tools-private:state/session-topics.json': 'a row for each session state/sessions.json no longer lists, and the title, topics and summary of the rest; on the background branch',
          'GET /repos/mehrlander/session-histories/git/trees/main?recursive=1': 'read only when a matched session is in neither file',
          'memory:the sessions the Activity view handed over': 'when its Sessions pane opened the search: which sessions show, and in what order',
        },
      },
      { list: 'chats', label: 'Chats',
        row: 'One chat with Claude, ChatGPT or Gemini that matches the words typed.',
        key: 'the chat address',
        base: ['mehrlander/chat-histories:annotations/catalog/by-month/{YYYY-MM}.json', 'mehrlander/chat-histories:annotations/summaries/by-month/{YYYY-MM}.json'],
        note: { 'mehrlander/chat-histories:annotations/catalog/by-month/{YYYY-MM}.json': 'its entry wins where both files hold a chat' },
      },
      { list: 'policies', label: 'Policies',
        row: 'One house policy that matches the words typed.',
        key: 'the first h: name on its heading',
        base: ['mehrlander/web-tools:docs/house-policies.md'],
      },
      { list: 'lists', label: 'Lists',
        row: 'One list, or one item of a list, that matches the words typed.',
        key: 'the list path, with the item id for an item',
        base: ['mehrlander/web-tools-private:lists/{list}.json', 'mehrlander/web-tools-private:lists/prompts.json', 'mehrlander/web-tools-private:lists/questions.json', 'mehrlander/web-tools:lists/{list}.json'],
      },
      { list: 'prs', label: 'Pull requests',
        row: 'One open pull request whose title matches the words typed.',
        key: 'the repository and pull request number',
        base: ['mehrlander/web-tools-private:state/activity.json'],
      },
    ],
    outside: {
      'memory:the repository and branch the page shows, or the ones chosen here': 'the scope of the list',
      'mehrlander/web-tools-private:state/content-index.json': 'the names of the word index\'s files, and its age',
    },
  },
}; // FLOOR_ANATOMY end

// THE FILES PAGE, Files and Search in one (inquiry floor-consolidation-i43015,
// questions 1 and 2; the owner, 2026-12-16: "we could imagine a search box on
// the files tab that would allow you to search within the designated scope").
// The panel is the list and the page area above it the detail, so a tap opens
// the item above and the list stays. The head holds still and only the list
// scrolls ("scroll should just be for the list").
//
// The head: a group select (kits/search-groups.js, the table the sidebar
// finder's dropdown reads too) beside one search box, then, for Files, the
// scope: a repo, a branch and a folder crumb. With the box empty the list is
// the scope's folder, a level at a time, a folder row walking in and a crumb
// walking out. Typed and entered, the box searches that scope: the file names
// and the words in files together, each row marked by what matched; "Every
// repo" in the select searches the whole estate. Another group hides the
// scope. Under the controls, one line says what the list covers, finished
// from what the indexes reported. A search hit's tree button lists its folder
// with the file ringed; clearing the box lists the folder again.
const SEARCH_BODY = `
  <div class="shrink-0 px-2 pt-2" data-fab-search-head data-at="floor-search-head">
    <div class="flex flex-wrap items-center gap-x-3 min-w-0">
    <form @submit.prevent="floorSearchRun()" class="flex items-center gap-1.5 min-w-0 flex-[1_1_18rem] pb-1.5" data-fab-search-form>
      <select @change="floorSearchGroupSet($event.target.value)" aria-label="What to search" :data-title-tip="floorSearchGroupDef.covers"
              class="select select-sm w-auto max-w-[8.5rem] shrink-0" data-fab-search-group-select data-at="floor-search-groups">
        <template x-for="g in floorSearchGroups" :key="g.key">
          <option :value="g.key" :selected="g.key === floorSearchGroup" x-text="g.label" :data-fab-search-group="g.key"></option>
        </template>
      </select>
      <label class="input input-sm flex-1 min-w-0">
        <i class="ph ph-magnifying-glass text-base text-base-content/60"></i>
        <input type="search" x-ref="floorSearchInput" x-model="floorSearchQ" @input="floorSearchCleared()" enterkeyhint="search" autocomplete="off" spellcheck="false"
               class="min-w-0" :placeholder="floorSearchPlaceholder" data-fab-search-q>
        <span x-show="floorSearchBusy" class="loading loading-spinner loading-xs shrink-0 text-base-content/50"></span>
      </label>
    </form>
    <div x-show="floorSearchGroup === 'files'" class="flex items-center gap-1.5 min-w-0 flex-[1_1_14rem] pb-1.5" data-fab-search-scope data-at="floor-search-scope">
      <select @change="floorSearchRepoSet($event.target.value)" aria-label="Repo" class="select select-xs w-auto max-w-[9rem] shrink-0" data-fab-search-repo>
        <option value="" :selected="!floorSearchRepo">Every repo</option>
        <template x-for="r in floorSearchRepoList" :key="r"><option :value="r" x-text="r.split('/').pop()" :selected="r === floorSearchRepo"></option></template>
      </select>
      <input type="text" x-show="floorSearchRepo" x-model.lazy="floorSearchRef" @change="floorSearchRun()" aria-label="Branch"
             placeholder="branch" autocomplete="off" spellcheck="false" class="input input-xs w-20 shrink-0 font-mono" data-fab-search-ref>
      <nav x-show="floorSearchRepo &amp;&amp; floorSearchPath" aria-label="Folder" class="flex items-center gap-0.5 min-w-0 flex-1 overflow-x-auto font-mono text-xs [scrollbar-width:none]" data-fab-search-crumbs>
        <template x-for="(c, i) in floorSearchCrumbs" :key="c.path + ':' + i">
          <span class="flex items-center gap-0.5 shrink-0">
            <span x-show="i" class="text-base-content/40">/</span>
            <button type="button" @click="floorSearchScopeTo(c.path)" :aria-current="c.path === floorSearchPath ? 'location' : null"
                    class="rounded px-1 py-0.5 cursor-pointer hover:bg-base-200 hover:text-primary" :class="c.path === floorSearchPath ? 'text-base-content font-semibold' : 'text-base-content/60'"
                    x-text="c.label" :data-fab-search-crumb="c.path"></button>
          </span>
        </template>
      </nav>
    </div>
    </div>
    <div x-show="floorSearchScoped" class="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0 px-1 pb-1.5" data-fab-search-session-scope data-at="floor-search-session-scope">
      <span class="flex items-center gap-1 min-w-0 rounded-full px-2 py-0.5 text-xs bg-primary/15 text-primary" data-fab-search-session-scope-count>
        <i class="ph ph-funnel text-sm shrink-0"></i><span class="truncate" x-text="floorSearchScopeCount"></span>
      </span>
      <span class="min-w-0 truncate text-xs text-base-content/60" x-text="'Activity' + (floorSearchSessionScope ? ' · ' + floorSearchSessionScope : '')"
            :data-title-tip="'The sessions the Activity view\\'s Sessions pane showed' + (floorSearchSessionScope ? ': ' + floorSearchSessionScope : '')" data-fab-search-session-scope-words></span>
      <button type="button" @click="floorSearchSessionsWiden()" class="btn btn-ghost btn-xs gap-1 font-normal ml-auto cursor-pointer hover:text-primary"
              aria-label="Search every session" data-title-tip="Ask the same words of every session" data-fab-search-session-widen data-at="floor-search-session-widen">
        <i class="ph ph-arrows-out-line-horizontal text-sm"></i><span>Every session</span>
      </button>
    </div>
    <p class="flex items-start gap-1 text-xs leading-snug text-base-content/60 px-1 pb-1.5" data-fab-search-covers-line data-at="floor-search-covers">
      <span class="min-w-0 line-clamp-2" x-text="floorSearchCovers" :data-title-tip="floorSearchCovers" data-fab-search-covers></span>
      <button type="button" x-show="floorSearchStatement" @click="floorSearchStatementOpen = !floorSearchStatementOpen" :aria-expanded="floorSearchStatementOpen ? 'true' : 'false'"
              class="shrink-0 inline-flex items-center text-base-content/50 hover:text-primary cursor-pointer" aria-label="What the word index covers, in full" data-title-tip="What the word index covers, in full" data-fab-search-statement-toggle>
        <i class="ph ph-info text-sm"></i>
      </button>
    </p>
    <div x-show="floorSearchKinds.length > 1 &amp;&amp; !floorSearchBrowsing" class="flex items-center gap-1 min-w-0 overflow-x-auto pb-1.5 [scrollbar-width:none]" data-fab-search-kinds>
      <template x-for="k in floorSearchKinds" :key="k.id">
        <button type="button" @click="floorSearchKind = floorSearchKind === k.id ? '' : k.id" :aria-pressed="floorSearchKind === k.id ? 'true' : 'false'" :data-fab-search-kind="k.id"
                class="shrink-0 flex items-center gap-1 rounded-full px-2 py-0.5 text-xs cursor-pointer" :class="floorSearchKind === k.id ? 'bg-primary/15 text-primary' : 'bg-base-200 text-base-content/60 hover:text-base-content'">
          <i class="ph text-sm" :class="k.icon"></i><span x-text="k.title"></span><span class="font-mono tabular-nums" x-text="k.n"></span>
        </button>
      </template>
    </div>
  </div>
  <div class="flex-1 min-h-0 overflow-y-auto overscroll-y-contain px-2 border-t border-base-300" data-fab-search-scroll data-at="floor-search-list">
    <p x-show="floorSearchStatement &amp;&amp; floorSearchStatementOpen" class="text-xs leading-snug text-base-content/60 my-1.5 pl-2 border-l-2 border-base-300" x-text="floorSearchStatement" data-fab-search-statement></p>
    <div :data-shown="/^Could not/.test(floorSearchNote) ? 'failed' : null" x-show="floorSearchNote" class="text-sm text-base-content/60 px-1 py-1" x-text="floorSearchNote" :data-title-tip="floorSearchNoteTip || null" data-fab-search-note></div>
    <div x-show="floorSearchBusy &amp;&amp; !floorSearchHits.length" class="text-sm text-base-content/50 px-1 py-2" x-text="floorSearchProgress || (floorSearchBrowsing ? 'Reading the folder…' : 'Searching…')"></div>
    <div x-show="!floorSearchRan &amp;&amp; !floorSearchBusy &amp;&amp; !floorSearchNote" class="text-sm text-base-content/50 px-1 py-2" data-fab-search-hint x-text="floorSearchHint"></div>
    <div data-shown="empty" x-show="floorSearchRan &amp;&amp; !floorSearchBusy &amp;&amp; !floorSearchHits.length &amp;&amp; !floorSearchNote" class="text-sm text-base-content/50 px-1 py-2" data-fab-search-empty
         x-text="floorSearchBrowsing ? 'This folder is empty.' : 'No ' + (floorSearchGroupDef.label || 'result').toLowerCase() + ' found.'"></div>
    <div x-show="floorSearchHits.length &amp;&amp; !floorSearchBrowsing" class="flex items-center gap-1.5 px-1 pt-1.5 pb-0.5 text-xs font-semibold uppercase tracking-wide text-base-content/60">
      <span x-text="floorSearchGroupDef.label"></span><span class="font-mono tabular-nums" x-text="floorSearchCount" data-fab-search-count></span>
      <span x-show="floorSearchSplit &amp;&amp; !floorSearchKind" class="min-w-0 truncate font-normal normal-case tracking-normal text-base-content/50" x-text="floorSearchSplit" data-fab-search-split></span>
    </div>
    <ul class="flex flex-col divide-y divide-base-300" data-fab-search-list>
      <template x-for="h in floorSearchHits" :key="h.key">
        <li class="flex items-start gap-1 min-w-0" data-fab-search-hit :data-key="h.key" :data-kind="h.kind" :data-path="h.path || ''">
          <button type="button" @click="floorSearchGo(h)" :data-title-tip="h.tip"
                  class="flex-1 flex flex-col gap-0.5 rounded px-1 py-1 hover:bg-base-200 min-w-0 text-left cursor-pointer"
                  :class="(floorSearchBrowsing ? h.kind === 'file' &amp;&amp; floorSearchSel === h.path : recentOpened === h.key) ? 'ring-1 ring-primary bg-base-200' : ''">
            <span class="flex items-center gap-2 min-w-0 w-full">
              <i class="ph text-base shrink-0" :class="[h.icon, h.tint || 'text-info']"></i>
              <span class="min-w-0 truncate text-sm" :class="h.mono ? 'font-mono' : ''" x-text="h.label"></span>
              <span x-show="h.match" class="shrink-0 rounded px-1 text-[0.65rem] font-semibold uppercase tracking-wide bg-base-200 text-base-content/60" x-text="h.match" data-fab-search-match></span>
              <span x-show="h.home" class="shrink-0 rounded px-1 text-[0.65rem] font-semibold uppercase tracking-wide bg-base-200 text-base-content/60" x-text="h.home" data-fab-search-home></span>
              <span class="ml-auto min-w-0 shrink-[4] truncate font-mono text-xs text-base-content/60" x-text="h.sub" :data-title-tip="h.subTip || ''"></span>
            </span>
            <span x-show="h.dir" class="min-w-0 truncate pl-6 font-mono text-xs text-base-content/60" x-text="h.dir"></span>
            <span x-show="floorSearchQuotes[h.key] || h.note" class="min-w-0 pl-6 text-xs text-base-content/60 line-clamp-2 break-words" x-text="floorSearchQuotes[h.key] || h.note" data-fab-search-quote></span>
          </button>
          <button type="button" x-show="h.kind === 'file' &amp;&amp; !floorSearchBrowsing" @click="floorSearchWhere(h)" aria-label="Show where it sits"
                  data-title-tip="Show where it sits: its folder listed here, the file ringed"
                  class="btn btn-ghost btn-xs btn-square shrink-0 mt-0.5 cursor-pointer text-base-content/60" data-fab-search-where>
            <i class="ph ph-tree-structure text-base"></i>
          </button>
        </li>
      </template>
    </ul>
    <button type="button" x-show="floorSearchHits.length &amp;&amp; floorSearchTotal > floorSearchHits.length &amp;&amp; !floorSearchBusy &amp;&amp; !floorSearchKind" @click="floorSearchMore()"
            class="btn btn-ghost btn-sm w-full mt-1 cursor-pointer" data-fab-search-more>Show more</button>
    <button type="button" x-show="floorSearchRan &amp;&amp; !floorSearchBusy &amp;&amp; floorSearchReach" @click="floorSearchOlder = !floorSearchOlder; floorSearchRun()"
            class="btn btn-ghost btn-sm w-full mt-1 cursor-pointer" x-text="floorSearchReach" data-fab-search-reach></button>
    <button type="button" x-show="floorSearchRan &amp;&amp; !floorSearchBusy &amp;&amp; floorSearchGroup === 'files' &amp;&amp; floorSearchWiden" @click="floorSearchEveryKind = true; floorSearchRun()"
            class="btn btn-ghost btn-sm w-full mt-1 cursor-pointer" x-text="floorSearchWiden" data-fab-search-widen></button>
    <div class="h-16" aria-hidden="true"></div>
  </div>
`;

window.FabSearch = {
  joined() {
    this.floorPartHandle('search', { refresh: () => { if (this.floorSearchBrowsing) this.floorSearchRun(); }, busy: () => this.floorSearchBusy });
    // The address held no search while this file was on its way.
    if (this.bottom === 'search') this._floorTell();
  },
  seats: () => ({ search: `
              <!-- THE FILES PAGE, SEARCH_BODY: Files and Search in one, a
                   fixed head (group, box, scope) over the one part that
                   scrolls, the list; a row opens above it. Its key stays
                   search, the one most addresses name; ?floor=files is
                   its alias. -->
                ${SEARCH_BODY}` }),
  members() {
    const floorHomeOf = window.FabParts.homeOf;
    return {
      // ── The Search page (SEARCH_BODY) ────────────────────────────────────
      // Every group asks through kits/estate-search.js, the calls and caches
      // the sidebar finder shares. FLOOR_SEARCH_STEP rows show at first and
      // Show more adds as many; a newer run makes an older one's answer
      // stale (_floorSearchSeq). The ran query, the group and the Files
      // scope are the panel's address (?floor=search&floor.q=…, the app's
      // floorParams), read back through floorSearchSpec.
      FLOOR_SEARCH_STEP: 50,
      // How far the Sessions and Chats groups read before Search older is
      // tapped: each month of either costs megabytes.
      FLOOR_SESSION_MONTHS: 1, FLOOR_CHAT_MONTHS: 3,
      // Quoted lines, one file read each, for the first text hits shown.
      FLOOR_QUOTES: 12,
      floorSearchGroups: [], floorSearchGroup: 'files',
      floorSearchQ: '', floorSearchRanQ: '', floorSearchAll: [], floorSearchTotal: 0,
      floorSearchBusy: false, floorSearchRan: false, floorSearchNote: '', floorSearchNoteTip: '', floorSearchCap: 50,
      floorSearchRepo: '', floorSearchRef: '', floorSearchPath: '',
      floorSearchKind: '', floorSearchQuotes: {}, floorSearchCover: '', floorSearchOlder: false,
      floorSearchReachText: '', floorSearchProgress: '', floorSearchSplit: '',
      floorSearchStatement: '', floorSearchStatementOpen: false,
      // The file ringed in a listed folder: the one last opened from it, or
      // the one a hit's tree button came to show.
      floorSearchSel: '',
      // Words in prose first (the content index's prose group: about 4.6 MB
      // gzipped on a first search, against 11.85 MB for every group), and in
      // code and data too once the row under the list is tapped.
      floorSearchEveryKind: false, floorSearchWiden: '',
      // THE SESSIONS GROUP'S SCOPE, from Enter on the Activity view's
      // Sessions pane (estate.js openSessionResults, through the app's
      // goSearch): the sessions that pane showed, in its order, or null for
      // every session; the words naming that scope; and the sessions the pane
      // matched on a branch's name, which the index cannot, kept for the
      // query they were gathered for (floorSearchSessionExtraQ). The marker
      // over the list says the answer is narrowed, and its button widens it
      // to every session (floorSearchSessionsWiden), keeping those matches.
      floorSearchSessionIds: null, floorSearchSessionScope: '',
      floorSearchSessionExtra: [], floorSearchSessionExtraQ: '',
      _floorSearchSeq: 0,
      get floorSearchGroupDef() { return this.floorSearchGroups.find(g => g.key === this.floorSearchGroup) || {}; },
      get floorSearchScoped() { return this.floorSearchGroup === 'sessions' && Array.isArray(this.floorSearchSessionIds); },
      get floorSearchScopeCount() {
        const n = (this.floorSearchSessionIds || []).length;
        return 'Only these ' + window.plural(n, 'session');
      },
      // Leaves the Sessions pane's scope, so the same query asks every
      // session; the pane's branch-name matches stay, since the pane
      // gathered them across every scope.
      floorSearchSessionsWiden() {
        this.floorSearchSessionIds = null; this.floorSearchSessionScope = '';
        return this.floorSearchRun();
      },
      _floorSearchUnscope() {
        this.floorSearchSessionIds = null; this.floorSearchSessionScope = '';
        this.floorSearchSessionExtra = []; this.floorSearchSessionExtraQ = '';
      },
      // Files with a repo and an empty box: the list is the scope's folder.
      get floorSearchBrowsing() { return this.floorSearchGroup === 'files' && !!this.floorSearchRepo && !this.floorSearchRanQ && !this.floorSearchQ.trim(); },
      get floorSearchCrumbs() {
        const short = String(this.floorSearchRepo || '').split('/').pop() || 'repo';
        const parts = this.floorSearchPath ? this.floorSearchPath.split('/') : [];
        return [{ label: short, path: '' }, ...parts.map((p, i) => ({ label: p, path: parts.slice(0, i + 1).join('/') }))];
      },
      get floorSearchPlaceholder() {
        if (this.floorSearchGroup !== 'files') return this.floorSearchGroupDef.placeholder || 'Search…';
        if (!this.floorSearchRepo) return 'Search every repo…';
        const short = String(this.floorSearchRepo).split('/').pop();
        return 'Search ' + (this.floorSearchPath ? this.floorSearchPath.split('/').pop() + '/' : short) + '…';
      },
      get floorSearchHint() {
        if (this.floorSearchGroup !== 'files') return 'Type and press Enter.';
        return this.floorSearchRepo ? 'Type and press Enter to search this folder.' : 'Pick a repo to list its folders, or type and press Enter to search every repo.';
      },
      get floorSearchRepoList() {
        const rows = window.__app?.estateRepos;
        const list = rows && rows.length ? rows.map(r => r.repo) : (this._floorSearchIndexed || []);
        return this.floorSearchRepo && !list.includes(this.floorSearchRepo) ? [this.floorSearchRepo, ...list] : list;
      },
      // The line under the pills: what the last answer reached, else what the
      // group covers before any answer is in.
      get floorSearchCovers() { return this.floorSearchCover || this.floorSearchGroupDef.covers || ''; },
      get floorSearchReach() { return this.floorSearchGroup === 'sessions' || this.floorSearchGroup === 'chats' ? this.floorSearchReachText : ''; },
      // The kinds of file the Files answer holds (DocKinds: skills, agents,
      // inquiries, tasks, user calls…), each a chip that narrows the list.
      get floorSearchKinds() {
        if (this.floorSearchGroup !== 'files' || this.floorSearchBrowsing) return [];
        const by = new Map();
        for (const h of this.floorSearchAll) {
          if (!h.kindId) continue;
          const k = by.get(h.kindId) || { id: h.kindId, title: h.kindTitle, icon: h.icon, n: 0 };
          k.n++; by.set(h.kindId, k);
        }
        const kinds = [...by.values()];
        const plain = this.floorSearchAll.filter(h => h.kind === 'file' && !h.kindId).length;
        return kinds.length && plain ? [...kinds, { id: 'plain', title: 'Other files', icon: 'ph-file', n: plain }] : kinds;
      },
      get floorSearchHits() {
        const k = this.floorSearchKind;
        if (!k) return this.floorSearchAll;
        return this.floorSearchAll.filter(h => k === 'plain' ? h.kind === 'file' && !h.kindId : h.kindId === k);
      },
      get floorSearchCount() {
        const n = this.floorSearchHits.length, t = this.floorSearchKind ? n : this.floorSearchTotal;
        return t > n ? n + ' of ' + t.toLocaleString() : String(n);
      },
      // What the app's address names: the ran query, the group and the scope.
      // Whether an address names what the tab already shows.
      floorSearchIs(search) {
        const ids = (v) => Array.isArray(v) ? v.join(',') : '~';
        const want = [search.q || '', search.group || 'files', search.repo || '', search.ref || '', search.path || '', search.file || '',
                      ids(search.sessionIds), search.sessionScope || '', ids(search.sessionExtraIds || [])].join('\n');
        const have = [this.floorSearchRanQ, this.floorSearchGroup, this.floorSearchRepo, this.floorSearchRef.trim(), this.floorSearchPath, this.floorSearchSel,
                      ids(this.floorSearchSessionIds), this.floorSearchSessionScope, ids(this.floorSearchSessionExtra)].join('\n');
        return want === have && this.floorSearchRan;
      },
      // The tab came into view.
      floorSearchShown() {
        if (this.bottom !== 'search' && this.floorDocked !== 'search') return;
        // The page opened bare: the page's own repository's root listed.
        if (!this.floorSearchRan && !this.floorSearchBusy && !this.floorSearchQ.trim() && this.floorSearchGroup === 'files') {
          if (!this.floorSearchRepo) this._floorSearchHome();
          this._floorSearchKit().then(() => { if (!this.floorSearchRan && !this.floorSearchBusy) this.floorSearchRun(); });
        }
        // The Search page takes typing at once with a mouse; on a touch
        // screen a focus would raise the keyboard over the panel unasked.
        this._floorSearchKit();
        if (this.bottom !== 'search') return;
        this._floorWhenDrawn('search', () => { try { if (matchMedia('(pointer: fine)').matches) this.$refs.floorSearchInput?.focus({ preventScroll: true }); } catch (e) {} });
      },
      get floorSearchSpec() {
        const files = this.floorSearchGroup === 'files';
        const spec = { q: this.floorSearchRanQ, group: this.floorSearchGroup, repo: this.floorSearchRepo,
                       ref: this.floorSearchRef.trim(), path: this.floorSearchPath, file: files ? this.floorSearchSel : '' };
        if (this.floorSearchGroup === 'sessions') {
          if (Array.isArray(this.floorSearchSessionIds)) {
            spec.sessionIds = [...this.floorSearchSessionIds];
            if (this.floorSearchSessionScope) spec.sessionScope = this.floorSearchSessionScope;
          }
          if (this.floorSearchSessionExtra.length) spec.sessionExtraIds = [...this.floorSearchSessionExtra];
        }
        return spec;
      },
      async _floorSearchKit() {
        if (!window.SearchGroups) await this._selfLoad('kits/search-groups.js', () => !!window.SearchGroups);
        if (window.SearchGroups && !this.floorSearchGroups.length) this.floorSearchGroups = window.SearchGroups.GROUPS;
      },
      // The panel opened on the page with a query, a group and a scope: the
      // app's goSearch (the sidebar finder's Enter and dropdown, every view's
      // hand-off), floorFilesOpen and an address. A query runs at once; Files
      // with an empty box lists the scope's folder, the page's own repository
      // when nothing names one. Sessions takes the Activity pane's scope
      // (sessionIds, sessionScope, sessionExtraIds); an opening without one
      // asks every session.
      async floorSearchOpen({ q = '', group = '', repo = '', ref = '', path = '', file = '',
                              sessionIds = null, sessionScope = '', sessionExtraIds = [] } = {}) {
        await this._floorSearchKit();
        const G = window.SearchGroups;
        if (group) this.floorSearchGroup = G && G.byKey(group) ? group : (G ? G.groupOf(group) : 'files');
        this.floorSearchQ = String(q || '');
        this._floorSearchUnscope();
        if (this.floorSearchGroup === 'sessions') {
          if (Array.isArray(sessionIds)) {
            this.floorSearchSessionIds = sessionIds.map(String);
            this.floorSearchSessionScope = String(sessionScope || '');
          }
          if (Array.isArray(sessionExtraIds) && sessionExtraIds.length) {
            this.floorSearchSessionExtra = sessionExtraIds.map(String);
            this.floorSearchSessionExtraQ = this.floorSearchQ.trim();
          }
        }
        this.floorSearchRepo = repo || ''; this.floorSearchRef = ref || ''; this.floorSearchPath = String(path || '').replace(/^\/+|\/+$/g, '');
        this.floorSearchSel = String(file || '');
        if (this.floorSearchGroup === 'files' && !this.floorSearchQ.trim() && !this.floorSearchRepo) this._floorSearchHome(this.floorSearchPath);
        this.floorSearchKind = ''; this.floorSearchOlder = false; this.floorSearchEveryKind = false;
        if (this.bottom !== 'search') this.openFloor('search');
        if (this.floorSearchQ.trim() || (this.floorSearchGroup === 'files' && this.floorSearchRepo)) await this.floorSearchRun();
        else { this._floorSearchReset(); this._floorTell(); }
        if (this.floorSearchSel) this._floorSearchRingInView();
      },
      // The repository and branch the page shows: the app's browsed repo and
      // ref, else the page's own repo (the FAB's data-repo), else the hub.
      _floorFilesHome() {
        const s = window.Alpine?.store?.('browser');
        if (window.__app && s?.repo) return { repo: s.repo, ref: s.ref || s.gh?.ref || '' };
        return { repo: this.repo || window.__app?.DEFAULT_REPO || 'mehrlander/web-tools', ref: '' };
      },
      _floorSearchHome(path = '') {
        const h = this._floorFilesHome();
        this.floorSearchRepo = h.repo; this.floorSearchRef = h.ref || ''; this.floorSearchPath = path;
      },
      _floorSearchRingInView() {
        this._floorWhenDrawn('search', () => {
          const row = [...(this.$root?.querySelectorAll?.('[data-fab-search-hit][data-kind="file"]') || [])].find(el => el.dataset.path === this.floorSearchSel);
          row?.scrollIntoView?.({ block: 'nearest' });
        });
      },
      _floorSearchReset() {
        ++this._floorSearchSeq;
        this.floorSearchAll = []; this.floorSearchTotal = 0; this.floorSearchRan = false; this.floorSearchNote = this.floorSearchNoteTip = '';
        this.floorSearchBusy = false; this.floorSearchCover = ''; this.floorSearchQuotes = {}; this.floorSearchRanQ = '';
        this.floorSearchReachText = ''; this.floorSearchProgress = ''; this.floorSearchSplit = ''; this.floorSearchStatement = '';
        this.floorSearchWiden = '';
      },
      floorSearchGroupSet(key) {
        if (key === this.floorSearchGroup) return;
        this.floorSearchGroup = key; this.floorSearchKind = ''; this.floorSearchOlder = false; this.floorSearchEveryKind = false;
        this._floorSearchUnscope();
        if (key === 'files' && !this.floorSearchQ.trim() && !this.floorSearchRepo) this._floorSearchHome();
        if (this.floorSearchQ.trim() || (key === 'files' && this.floorSearchRepo)) this.floorSearchRun();
        else { this._floorSearchReset(); this._floorTell(); }
      },
      // The repo select: a new repo starts at its root on its default branch.
      floorSearchRepoSet(repo) {
        this.floorSearchRepo = repo || ''; this.floorSearchRef = ''; this.floorSearchPath = ''; this.floorSearchSel = '';
        this.floorSearchRun();
      },
      // A box emptied after a search lists the scope's folder again.
      floorSearchCleared() {
        if (!this.floorSearchQ.trim() && this.floorSearchRanQ) this.floorSearchRun();
      },
      // A folder row, the crumb's clear, and `..`: the scope moves and the
      // list follows.
      floorSearchScopeTo(path) {
        this.floorSearchPath = String(path || '').replace(/^\/+|\/+$/g, '');
        this.floorSearchRun();
      },
      // A folder lists FLOOR_FILES_STEP rows at a time, a search
      // FLOOR_SEARCH_STEP; Show more adds as many again.
      _floorSearchStep() { return this.floorSearchBrowsing ? this.FLOOR_FILES_STEP : this.FLOOR_SEARCH_STEP; },
      floorSearchMore() { this.floorSearchRun(this.floorSearchCap + this._floorSearchStep()); },
      async floorSearchRun(more) {
        const q = this.floorSearchQ.trim(), group = this.floorSearchGroup;
        const browse = group === 'files' && !q && !!this.floorSearchRepo;
        if (!q && !browse) { this._floorSearchReset(); this._floorTell(); return; }
        const seq = ++this._floorSearchSeq, current = () => seq === this._floorSearchSeq;
        const fresh = typeof more !== 'number';
        const cap = fresh ? (browse ? this.FLOOR_FILES_STEP : this.FLOOR_SEARCH_STEP) : more;
        if (browse) this.floorSearchRanQ = '';
        this.floorSearchCap = cap;
        const token = this._savedToken();
        if (!token && group !== 'policies' && !browse) { this._floorSearchReset(); this.floorSearchNote = 'Save a GitHub token to search: the indexes are in a private repository.'; return; }
        this.floorSearchBusy = true; this.floorSearchNote = this.floorSearchNoteTip = ''; this.floorSearchProgress = '';
        if (fresh) { this.floorSearchAll = []; this.floorSearchQuotes = {}; this.floorSearchKind = ''; this.floorSearchSplit = ''; this.floorSearchWiden = ''; }
        try {
          await this._floorSearchKit();
          await this._need('kits/estate-search.js', 'EstateSearch');
          const run = browse ? this._fsBrowse : ({ files: this._fsFiles, sessions: this._fsSessions, chats: this._fsChats,
                                                  policies: this._fsPolicies, lists: this._fsLists, prs: this._fsPrs })[group];
          const res = await window.GH.job('Search: ' + (browse ? 'a folder' : group), 'tap', () => run.call(this, q, cap, token, current));
          if (!current()) return;
          this.floorSearchAll = res.rows; this.floorSearchTotal = res.total;
          this.floorSearchNote = res.note || ''; this.floorSearchNoteTip = res.noteTip || ''; this.floorSearchCover = res.cover || '';
          this.floorSearchReachText = res.reach || '';
          this.floorSearchSplit = res.split || '';
          this.floorSearchStatement = res.statement || '';
          this.floorSearchWiden = res.widen || '';
          this.floorSearchRanQ = q;
          if (group === 'files' && q) this._floorSearchQuote(q, current, token);
        } catch (e) {
          if (current()) { this.floorSearchAll = []; this.floorSearchTotal = 0; this.floorSearchNote = 'Could not search: ' + (e?.message || e); }
        } finally {
          if (current()) { this.floorSearchBusy = false; this.floorSearchRan = true; this.floorSearchProgress = ''; this._floorTell(); }
        }
      },
      _floorSearchRepos() {
        const rows = window.__app?.estateRepos;
        return rows && rows.length ? rows.map(r => r.repo) : null;
      },
      // A file row. `match` says which index answered: the file's name, the
      // words in it, or both. Its kind (DocKinds) gives its icon and chip.
      _floorSearchRow(h, match = '') {
        const i = h.path.lastIndexOf('/');
        const d = window.DocKinds?.of?.(h.path);
        const repoShort = String(h.repo || '').split('/').pop();
        return { key: 'search:' + h.repo + '@' + (h.ref || '') + ':' + h.path, kind: 'file', repo: h.repo, ref: h.ref || '', path: h.path,
                 label: h.path.slice(i + 1), name: h.path.slice(i + 1), dir: i > 0 ? h.path.slice(0, i) : '', mono: true,
                 sub: repoShort + (h.ref ? '@' + h.ref : ''), subTip: h.repo, repoShort, match,
                 icon: d ? d.kind.icon : this.floorSearchIcon(h.path), kindId: d ? d.kind.id : '', kindTitle: d ? d.kind.title : '',
                 tip: 'Opens in the page area above: ' + h.repo + ':' + h.path };
      },
      // A hit's icon by its extension: a page, a document, a table, code, or
      // any other file.
      floorSearchIcon(path) {
        const ext = (String(path).split('.').pop() || '').toLowerCase();
        if (/^html?$/.test(ext)) return 'ph-browser';
        if (/^(md|markdown|txt)$/.test(ext)) return 'ph-file-text';
        if (/^(csv|tsv|json|jsonl|xlsx)$/.test(ext)) return 'ph-table';
        if (/^(js|mjs|cjs|ts|py|sh|ps1|css)$/.test(ext)) return 'ph-file-code';
        return 'ph-file';
      },
      // What the content index's words cover, in the index's own terms: the
      // kinds its manifest states (coverage.kinds, labels by kind id), the
      // most-held first by coverage.byKind; Markdown where a manifest states
      // nothing, which is all an index without the statement held.
      _fsTextKinds(res) {
        const c = res && res.coverage;
        const labels = c && c.kinds && typeof c.kinds === 'object' ? c.kinds : null;
        if (!labels || !Object.keys(labels).length) return 'Markdown';
        const n = (k) => (c.byKind && c.byKind[k]) || 0;
        const names = Object.keys(labels).sort((a, b) => n(b) - n(a)).map(k => labels[k]);
        return names.length <= 3 ? names.join(', ') : names.slice(0, 3).join(', ') + ' and ' + (names.length - 3) + ' more kinds of';
      },
      // The older of the indexes' ages, as "indexed 8m ago".
      _fsAge(...isos) {
        const t = isos.map(i => Date.parse(i || '')).filter(Number.isFinite);
        return t.length ? 'indexed ' + window.GH.ago(Math.min(...t)) : '';
      },
      // Files: the names and the words, asked together. The words are the
      // content index's, which holds default branches alone, so a scope that
      // names a branch lists names only and says so.
      async _fsFiles(q, cap, token, current) {
        const ES = window.EstateSearch, repos = this._floorSearchRepos();
        const repo = this.floorSearchRepo, ref = this.floorSearchRef.trim(), under = this.floorSearchPath;
        const wantText = !ref;
        await this._need('kits/file-index.js', 'FileIndex');
        if (wantText) {
          await this._need('kits/session-index.js', 'SessionIndex');
          await this._need('kits/content-index.js', 'ContentIndex');
        }
        const registry = this.noteRegistry();
        // The prose kinds by the kit's own groups (Markdown and plain text
        // today); every kind once the reader asks for code and data too.
        const CI = window.ContentIndex;
        const prose = CI && CI.KINDS ? Object.keys(CI.KINDS).filter(k => CI.KINDS[k].group === 'prose') : [];
        const textKinds = this.floorSearchEveryKind || !prose.length ? null : prose;
        const [names, text] = await Promise.all([
          ES.files({ mode: 'names', q, repo, repos, ref, under, registry, token, cap: Infinity }),
          wantText ? ES.files({ mode: 'contents', q, repo, repos, under, registry, token, kinds: textKinds })
            .catch(e => ({ hits: [], total: 0, note: 'The words could not be searched: ' + (e?.message || e) })) : null,
        ]);
        if (!current()) return { rows: [], total: 0 };
        if (names.indexed && !this._floorSearchIndexed) this._floorSearchIndexed = names.indexed;
        const id = (h) => h.repo + ':' + h.path;
        const textSet = new Set((text?.hits || []).map(id));
        const nameRows = names.hits.slice(0, cap).map(h => this._floorSearchRow(h, textSet.has(id(h)) ? 'name + text' : 'name'));
        const nameSet = new Set(names.hits.map(id));
        const textOnly = (text?.hits || []).filter(h => !nameSet.has(id(h)));
        const rows = [...nameRows, ...textOnly.slice(0, cap).map(h => this._floorSearchRow(h, 'text'))];
        const short = (r) => String(r || '').split('/').pop();
        const live = repo || ref || under || !names.at;
        const nameCover = live
          ? 'Names in ' + (repo ? short(repo) : 'every repo') + (ref ? '@' + ref : '') + (under ? ':' + under + '/' : '') + ', read live'
          : 'Names of every file in ' + (names.indexed || []).length + ' repos';
        const kindsSaid = textKinds && CI ? textKinds.map(k => CI.KINDS[k].label).join(' and ') : this._fsTextKinds(text);
        const textCover = !wantText ? '; words not searched, since the content index holds default branches only.'
          : !text || text.indexed === false ? '; no content index yet for words.'
          : '; words in ' + kindsSaid + (/files?$/.test(kindsSaid) ? '' : ' files') + (textKinds ? ' (code and data not yet searched)' : '') + '.';
        const when = [ref ? '' : 'Default branches', this._fsAge(live ? '' : names.at, text ? text.at : '')].filter(Boolean).join(', ');
        const notes = [names.note, text && text.note].filter(Boolean);
        return { rows, total: names.total + textOnly.length, note: notes.join(' '),
                 split: names.total.toLocaleString() + ' by name, ' + textOnly.length.toLocaleString() + ' more by text',
                 statement: text && text.coverage && text.coverage.statement || '',
                 widen: wantText && textKinds && text && text.indexed !== false ? 'Search the words in code and data files too' : '',
                 cover: nameCover + textCover + (when ? ' ' + when + '.' : '') };
      },
      // Files with a repo and no query: one level of its tree, folders first,
      // a `..` back up while under a folder.
      async _fsBrowse(q, cap, token, current) {
        const repo = this.floorSearchRepo, ref = this.floorSearchRef.trim(), under = this.floorSearchPath;
        const res = await window.EstateSearch.level({ repo, ref, under, token });
        if (!current()) return { rows: [], total: 0 };
        const up = under ? [{ key: 'up', kind: 'dir', path: under.split('/').slice(0, -1).join('/'), label: '..', icon: 'ph-arrow-bend-left-up', tint: 'text-base-content/60', mono: true, tip: 'Up a folder' }] : [];
        const dirs = res.dirs.map(d => ({ key: 'dir:' + d.path, kind: 'dir', path: d.path, label: d.name + '/', icon: 'ph-folder', tint: 'text-warning', mono: true,
                                          sub: window.plural(d.n, 'file'), tip: 'Open ' + d.path + '/' }));
        const fmt = window.Traffic?.fmtBytes;
        // A file is marked by where it opens (FLOOR_HOMES): a page, a doc, a
        // table; code reads in the viewer and goes unmarked.
        const files = res.files.slice(0, cap).map(f => ({ ...this._floorSearchRow({ repo, ref, path: f.path }), dir: '', home: floorHomeOf(f.path).label,
                                                          sub: typeof f.size === 'number' && fmt ? fmt(f.size, '') : '' }));
        const short = String(repo).split('/').pop(), nd = dirs.length, nf = res.files.length;
        return { rows: [...up, ...dirs, ...files], total: up.length + dirs.length + res.files.length,
                 note: res.truncated ? 'GitHub truncated this tree; deep paths may be missing.' : '',
                 cover: short + (ref ? '@' + ref : '') + ':' + (under ? under + '/' : '/') + ' · ' + window.plural(nd, 'folder') + ', '
                   + window.plural(nf, 'file') + ', read live. Type to search it.' };
      },
      // The repositories the registry hides: the app's list, or, on another
      // page or before the app has read it, the registry's own config.
      async _fsHidden(token) {
        const S = window.__app;
        if (S?.estateHiddenReady) return S.estateHidden;
        try {
          this._fsHiddenRead ||= new window.GH({ token, repo: this.noteRegistry(), ref: 'main' }).get('.web-tools.json');
          return JSON.parse((await this._fsHiddenRead).text).hidden || [];
        } catch (e) {
          this._fsHiddenRead = null;
          if (e?.status !== 404) window.__note?.(e, { where: 'kits/fab-search.js', why: 'Sessions from hidden repositories may show in the results' });
          return [];
        }
      },
      // Sessions: what was said, from the monthly search index, with each
      // session's own row; the newest FLOOR_SESSION_MONTHS of talk until
      // Search older is tapped.
      // With the Activity pane's scope (floorSearchSessionIds) the answer
      // keeps only the sessions it showed, in its order; its branch-name
      // matches ride along as includeIds for the query they were found for.
      async _fsSessions(q, cap, token, current) {
        await this._need('kits/session-index.js', 'SessionIndex');
        const older = this.floorSearchOlder;
        if (this.floorSearchSessionExtra.length && q !== this.floorSearchSessionExtraQ) this.floorSearchSessionExtra = [];
        const res = await window.EstateSearch.sessions({
          q, registry: this.noteRegistry(), token, older, hidden: this._fsHidden(token), recent: older ? 0 : this.FLOOR_SESSION_MONTHS,
          includeIds: [...this.floorSearchSessionExtra],
          onProgress: (p) => { if (current() && p.total) this.floorSearchProgress = 'Reading the index: ' + p.done + ' of ' + p.total + ' months…'; },
        });
        if (!current()) return { rows: [], total: 0 };
        const ids = this.floorSearchSessionIds;
        const order = Array.isArray(ids) ? new Map(ids.map((id, i) => [id, i])) : null;
        const hits = order ? res.hits.filter(h => order.has(h.id)).sort((a, b) => order.get(a.id) - order.get(b.id)) : res.hits;
        const rows = hits.slice(0, cap).map(h => ({
          key: 's:' + h.id, kind: 'session', id: h.id, day: h.day, find: q, icon: 'ph-chat-circle-text', tint: 'text-secondary',
          label: h.title || (h.ask ? String(h.ask).replace(/\s+/g, ' ').slice(0, 100) : h.id),
          sub: h.day || '', note: h.frag || (h.onActivity ? 'A branch name matched, in Activity' : ''), tip: 'Opens in the Sessions view above: ' + h.id,
        }));
        // `months` counts the months of talk read; `searched` counts sessions.
        const months = res.months || 0;
        return { rows, total: hits.length,
                 note: !res.indexed ? 'No discussion index yet: session rows only.' : res.missing?.length ? 'Discussion index incomplete: ' + res.missing.join(', ') + '.' : '',
                 cover: 'Sessions: what was said in ' + (older ? 'every month' : 'the newest ' + (months === 1 ? 'month' : months + ' months')) + ' of captured talk, and every session\'s title and opening ask.',
                 reach: older ? 'Search the newest month only' : 'Search older months too' };
      },
      // Chats: the archive's catalog summaries, newest FLOOR_CHAT_MONTHS
      // months until Search older is tapped. A hit opens on its provider's
      // site, the one place the conversation itself is.
      async _fsChats(q, cap, token, current) {
        await this._need('kits/chat-archive.js', 'chatArchive');
        const older = this.floorSearchOlder;
        const res = await window.EstateSearch.chats({
          q, repo: window.__app?.CHATS_REPO || 'mehrlander/chat-histories', token, months: older ? 0 : this.FLOOR_CHAT_MONTHS,
          onProgress: (p) => { if (current() && p.total) this.floorSearchProgress = 'Reading the catalog: ' + p.done + ' of ' + p.total + ' months…'; },
        });
        if (!current()) return { rows: [], total: 0 };
        const rows = res.hits.slice(0, cap).map(h => ({
          key: 'h:' + h.url, kind: 'chat', url: h.url, open: h.open, icon: h.hand ? 'ph-pen-nib' : 'ph-chats-circle', tint: h.hand ? 'text-primary' : 'text-accent',
          label: h.title || h.url, sub: [h.date, h.provider].filter(Boolean).join(' · '), note: h.frag || '',
          tip: h.open ? 'Opens on the provider\'s site, in a new tab' : 'A Gemini session has no per-chat address',
        }));
        return { rows, total: res.total,
                 note: res.missing?.length ? 'No catalog shard for ' + res.missing.sort().reverse().join(', ') + '; those months were not searched.' : '',
                 cover: 'Chats: catalog summaries of Claude, ChatGPT and Gemini chats, the newest ' + res.months + ' of ' + res.of + ' months; not their full text.',
                 reach: older ? 'Search the newest ' + this.FLOOR_CHAT_MONTHS + ' months only' : 'Search all ' + res.of + ' months' };
      },
      // Policies: the hub's house policies by name and title.
      async _fsPolicies(q) {
        const hub = this.HUB;
        const list = await window.EstateSearch.policies({ hub, token: this._savedToken() });
        if (!list) throw new Error('docs/house-policies.md could not be read');
        const ql = q.toLowerCase();
        const hits = list.filter(p => p.names.some(n => n.toLowerCase().includes(ql)) || String(p.title).toLowerCase().includes(ql));
        return { rows: hits.map(p => ({ key: 'p:' + p.id, kind: 'policy', id: p.id, icon: 'ph-tree-structure', tint: 'text-primary', mono: true,
                                        label: 'h:' + p.id, sub: p.group || '', note: p.title, tip: 'Opens in the Docs view\'s Policy tab above' })),
                 total: hits.length };
      },
      // Lists: the Lists view's lists (kits/lists.js, all), read once per page,
      // or again a minute on where one did not read; a title match first, then
      // the items whose text holds the query. Prompts and Questions, which that view
      // does not draw, open here in the panel, and one of theirs at its turn.
      async _fsListsRead(token) {
        const got = this._floorLists;
        if (got && (!got.unread || Date.now() - this._floorListsAt < 60000)) return got;
        await this._need('kits/lists.js', 'Lists');
        this._floorListsAt = Date.now();
        return (this._floorLists = await window.Lists.all((repo) => new window.GH({ token, repo, ref: 'main' }), this.noteRegistry(), this.HUB));
      },
      _fsListTab(l) {
        const name = String(l.path).replace(/^lists\//, '').replace(/\.json$/, '');
        if (l.builtIn) return name;
        const k = window.Lists ? window.Lists.slug(name) : name;
        return ['to-do', 'jot', 'pin', 'snag', 'ping', 'note'].includes(k) ? k + '-list' : k;
      },
      async _fsLists(q, cap, token) {
        const lists = await this._fsListsRead(token), left = window.GH.leftOut(lists.unread), ql = q.toLowerCase(), rows = [];
        for (const l of lists) if (String(l.title || '').toLowerCase().includes(ql)) {
          rows.push({ key: 'l:' + l.repo + ':' + l.path, kind: 'list', tab: this._fsListTab(l), icon: 'ph-' + (l.icon || 'list-bullets'), tint: 'text-success',
                      label: l.title, sub: (l.items || []).length + ' items', floor: window.Lists.floorOf(l), tip: window.Lists.floorOf(l) ? 'Opens the list here in the panel' : 'Opens the list in the Lists view above' });
        }
        for (const l of lists) for (const it of (l.items || [])) {
          const text = String(it.text || it.title || ''), name = window.Lists.itemName(it);
          if (![text, name].some(s => s.toLowerCase().includes(ql))) continue;
          const turn = window.Lists.turnOf(l, it);
          rows.push({ key: 'li:' + l.path + ':' + (it.id || it.created_at || text.slice(0, 40)), kind: 'list', turn, tab: this._fsListTab(l), icon: 'ph-dot-outline', tint: 'text-base-content/50',
                      label: text.replace(/\s+/g, ' ').slice(0, 140), sub: l.title, tip: turn ? 'Opens the turn in its session above' : 'Opens ' + l.title + ' in the Lists view above' });
        }
        return { rows: rows.slice(0, cap), total: rows.length, note: left?.text, noteTip: left?.tip };
      },
      // Pull requests: the open ones of the activity cache New has read, by title.
      async _fsPrs(q, cap, token) {
        const repos = this._recentRepos || await this._recentActivity(token);
        if (!repos) throw new Error('kits/fab-new.js did not load');
        const ql = q.toLowerCase(), rows = [];
        for (const [repo, e] of Object.entries(repos)) for (const p of (e.openPRs || [])) {
          if (!p.head || !String(p.title || '').toLowerCase().includes(ql)) continue;
          rows.push({ key: 'pr:' + repo + '#' + p.number, kind: 'pr', repo, number: p.number, head: p.head, icon: 'ph-git-pull-request', tint: 'text-success',
                      label: '#' + p.number + ' ' + (p.title || p.head), sub: String(repo).split('/').pop() + (p.draft ? ' · draft' : ''),
                      tip: 'Opens the branch in the Activity view above' });
        }
        return { rows: rows.slice(0, cap), total: rows.length };
      },
      // The line each text hit quotes: its file read once, for the first
      // FLOOR_QUOTES text hits, four at a time.
      async _floorSearchQuote(q, current, token) {
        const todo = this.floorSearchAll.filter(h => h.kind === 'file' && /text/.test(h.match) && !(h.key in this.floorSearchQuotes)).slice(0, this.FLOOR_QUOTES);
        let i = 0;
        const worker = async () => {
          while (i < todo.length && current()) {
            const h = todo[i++];
            try {
              const line = await window.EstateSearch.snippet({ repo: h.repo, path: h.path, q, token });
              if (current() && line) this.floorSearchQuotes = { ...this.floorSearchQuotes, [h.key]: line };
            } catch (e) {}
          }
        };
        await Promise.all([worker(), worker(), worker(), worker()]);
      },
      // A hit opens in the page area above, the list staying: a file as a
      // New row does (openRecentRow); a session in the Sessions view; a
      // policy in the Docs view; a list in the Lists view, or where it is read; a pull request's
      // branch in the Activity takeover; a chat on its provider's site.
      async floorSearchGo(h) {
        if (!h) return;
        if (h.kind === 'dir') return this.floorSearchScopeTo(h.path);
        this.recentOpened = h.key;
        if (h.kind === 'file' && this.floorSearchBrowsing) { this.floorSearchSel = h.path; this._floorTell(); }
        if (h.kind === 'file') return this.openRecentRow({ key: h.key, repo: h.repo, branch: h.ref, path: h.path });
        if (h.kind === 'session') {
          if (this._appRouter()) { document.dispatchEvent(new CustomEvent('web-tools:open-session', { detail: { id: h.id, day: h.day, find: h.find || '' } })); return; }
          return this._floorSearchApp({ view: 'sessions', item: h.id });
        }
        if (h.kind === 'chat') {
          if (h.open) window.open(h.open, '_blank', 'noopener');
          else this.floorSearchNote = 'That is a Gemini session, which has no per-chat address to open.';
          return;
        }
        if (h.kind === 'policy') return this._floorSearchApp({ view: 'map', tab: 'policy', h: h.id });
        if (h.kind === 'list' && h.turn) return this._floorSearchApp(h.turn);
        if (h.kind === 'list' && h.floor) return this.openFloor(h.floor);
        if (h.kind === 'list') return this._floorSearchApp({ view: 'lists', tab: h.tab });
        if (h.kind === 'pr') {
          if (this._appRouter()) { document.dispatchEvent(new CustomEvent('web-tools:open-branch-detail', { detail: { repo: h.repo, name: h.head } })); return; }
          const url = window.RepoAddress?.github?.pull(h.repo, h.number);
          if (url) window.open(url, '_blank', 'noopener');
        }
      },
      // Where a file sits: the box emptied and its folder listed here, the
      // file ringed, the page above left as it is.
      floorSearchWhere(h) {
        if (!h || !h.path) return;
        this.recentOpened = h.key;
        return this.floorFilesOpen({ repo: h.repo, ref: h.ref || '', path: h.path.split('/').slice(0, -1).join('/'), file: h.path });
      },
      // A repository's folder listed, a file ringed in it: the app's
      // openFilesFloor and every older caller of the Files page, which is
      // this page with an empty box since 2026-12-16. ?floor=files is an
      // alias of ?floor=search (FLOOR_ALIAS).
      FLOOR_FILES_STEP: 200,
      floorFilesOpen({ repo = '', ref = '', path = '', file = '' } = {}) {
        const home = repo ? { repo, ref } : this._floorFilesHome();
        return this.floorSearchOpen({ q: '', group: 'files', repo: home.repo, ref: home.ref || '', path, file });
      },
      // An app address, opened through the app's router where there is one,
      // so the panel and its keys stay; elsewhere the app in this tab. The
      // build selection (?use=) rides along.
      _floorSearchApp(params) {
        const q = new URLSearchParams(params);
        const use = new URLSearchParams(location.search).get('use');
        if (use) q.set('use', use);
        const app = this._appRouter();
        if (app && typeof app.restoreFromUrl === 'function') {
          app.floorParams?.(q);
          history.pushState(null, '', location.pathname + '?' + q.toString().replace(/%2F/gi, '/').replace(/%3A/gi, ':'));
          app.restoreFromUrl();
          return;
        }
        location.assign(this.appBase + '?' + q.toString());
      },
    };
  },
};
