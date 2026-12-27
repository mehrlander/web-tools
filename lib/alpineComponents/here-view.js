// here-view.js — This browser, the Web Tools app's view at ?view=here.
//
// One page for what the app keeps in THIS browser, for THIS origin
// (mehrlander.github.io): the GitHub token, a note naming the browser, and an
// inventory of localStorage and IndexedDB. Browser storage is filed by origin
// and kept per browser, per profile and, on iOS, per home-screen app, so every
// line here is true of this pairing only. Other websites keep their own
// storage, which no page on this origin can read.
//
// It is also where a failed GitHub read lands. gh-auth.js hands a 401 or 403
// to the app's onFail handler, the shell routes here (routeAuthFail), and the
// failure is explained beside the token it concerns: which read failed, what
// GitHub said, and what the token's own record shows. ?next= is the address
// to return to. The view never makes a read that could fail back into itself:
// its one GitHub call is a plain fetch, outside GH.prototype.req, which is the
// only path gh-auth watches.
//
// The browser note is a name the reader gives this browser (wt:browserNote).
// It is unverified by design. Beyond this view it goes one place, chosen by the
// owner on 2026-10-17: the traffic log's files carry it beside the browser's
// kind (lib/kits/traffic-log.js), so a reading of those logs can tell the
// reader's browsers apart by the names the reader gave them. Because it is set
// on purpose,
// its absence is evidence: no note and no token means this storage is new or
// was cleared, while a note with no token means the token alone was removed.
//
// The inventory is read-only. Browsing records and deleting stay in
// popups/idb-nav.html, which this view links to. Registered as
// Alpine.data('hereView').
//
// THE PAGE TAB is the one exception to "this origin only". When the courier
// bookmark opened this window from another site (bookmarklets/courier-stage.js),
// the page it was tapped on can be asked to read ITS OWN storage and say what
// it found: kits/page-storage.js is the code that runs there, sent through the
// Stage's link (window.__courier, kits/stage-errands.js courierLink). The tab shows the same
// list and cards as Stored here, filled from those answers, and appears only
// while such a page is on the line (shell.courierHost). Nothing it reads is
// staged or sent; the values travel from the page into this window and stop.
document.addEventListener('alpine:init', function () {
  Alpine.data('hereView', function () {

    const NOTE_KEY = window.BrowserKind ? window.BrowserKind.NOTE_KEY : 'wt:browserNote';
    const SAVED_KEY = 'wt:tokenJustSaved';
    const read = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };

    // The kind of browser, and the reader's name for it, are lib/kits/
    // browser-kind.js's, which the Traffic pane and the traffic log read too.
    const BK = () => window.BrowserKind;
    const detectContext = () => BK() ? BK().detect() : { browser: '', os: '', standalone: false, touch: false };

    function tokenKind(t) {
      if (/^github_pat_/.test(t)) return 'fine-grained token';
      if (/^ghp_/.test(t)) return 'classic token';
      if (/^gho_/.test(t)) return 'OAuth token';
      if (/^gh[usr]_/.test(t)) return 'GitHub App token';
      if (/^[a-f0-9]{40}$/.test(t)) return 'classic token, older format';
      return 'unrecognized format';
    }

    // Who writes each key, where the code says so: what it holds, in a few
    // words, and the file that writes it, which heads its keys in the list. A
    // key matching nothing is shown without a label rather than called unknown:
    // some keys are built at runtime, and a missing label is not a claim that
    // nothing writes it.
    const APP = 'app/index.html', KIT = 'lib/kits/', COMP = 'lib/alpineComponents/';
    const LS_OWNERS = [
      [/^ghToken$/, 'GitHub token', 'lib/gh-auth.js'],
      [/^wt:tokenMeta$/, 'Saved, last accepted', 'lib/gh-auth.js'],
      [/^wt:kept$/, 'Kept files: token', KIT + 'kept-files.js'],
      [/^wt:browserNote$/, 'Browser name', COMP + 'here-view.js'],
      [/^wt:navHistory$/, 'Navigation history', APP],
      [/^wt:(config|activity|sessions)/, 'Cache last checked', KIT + 'shell-crawls.js'],
      [/^wt:dictate-handoff$/, 'Dictation between pages', KIT + 'dictate-handoff.js'],
      [/^wt:stage-handoff$/, 'Paste for the Stage', KIT + 'stage-handoff.js'],
      [/^fab:ring$/, 'Launcher ring', KIT + 'fab-ring.js'],
      [/^(fab:|__fabDrawer$)/, 'Launcher state', COMP + 'fab.js'],
      [/^deckDock/, 'Deck docking', APP],
      [/^stageAsidePct$/, 'Stage layout', COMP + 'stage.js'],
      [/^reviewDiffView$/, 'Review layout', COMP + 'file-review.js'],
      [/^pageReport:/, 'Page report', KIT + 'page-report.js'],
      [/^traffic:quarters$/, 'Calls by quarter hour, 1 day', KIT + 'traffic-log.js'],
      [/^traffic:hours$/, 'Calls by hour, 7 days', KIT + 'traffic-log.js'],
      [/^traffic:counter$/, 'Calls used, by minute', KIT + 'traffic-log.js'],
      [/^traffic:flags$/, 'Warnings, 1 day', KIT + 'traffic-log.js'],
      [/^trafficLog:seen$/, 'Findings filed lately', KIT + 'traffic-log.js'],
      [/^trafficLog:off$/, 'Log switched off', KIT + 'traffic-log.js'],
      [/^loadTiming:days$/, 'Failures and slow openings, 7 days', 'lib/gh-boot.js'],
      [/^loadTiming:filed$/, 'Last day of load times filed', KIT + 'traffic-log.js'],
      [/^loadTiming:browser$/, 'Name on filed load times', KIT + 'traffic-log.js'],
      [/^diffTool\.v2$/, 'Diff tool', 'pages/diff-tool.html'],
      [/^diff_url[AB]$/, 'Diff tool', 'pages/drop/diff-tool.html'],
      [/^links:/, 'Links board edits, not saved', 'pages/links.html'],
      [/^audit:edits$/, 'Audit edits, not saved, 14 days', 'pages/audit-render.html'],
      [/^wt:signedOut$/, 'Stores to delete after signing out', 'lib/gh-auth.js'],
      [/^(wt:(appViews|fullApps)|wt_bridge_url$)/, 'App state', APP],
      [/^wt:defaultFilesAt:/, 'Default skill versions', KIT + 'estate-sessions.js'],
      [/^findPill:/, 'Recent filters', COMP + 'find-pill.js'],
      [/^wt:fab-bottom-height/, 'Launcher height', KIT + 'fab-floor.js'],
      [/^wt:recentSeen$/, 'Recent files seen', KIT + 'fab-new.js'],
      [/^web-tools-inquiry-seen$/, 'Inquiries last opened', COMP + 'inquiry-brief.js'],
      [/^inquiries:shut$/, 'Inquiries layout', COMP + 'inquiries.js'],
      [/^web-tools:calls-split$/, 'Calls layout', COMP + 'waiting.js'],
      [/^wt-user-call-list-h$/, 'Calls layout', COMP + 'user-call-form.js'],
      [/^web-tools:sessions-layout$/, 'Sessions layout', KIT + 'estate-sessions.js'],
      [/^web-tools:docs-held:landed$/, 'Held documents landed', COMP + 'docs-held.js'],
      [/^wt:map:/, 'Map layout', COMP + 'map-themes.js'],
      [/^wt\.new-material\.reviewed$/, 'New material seen', KIT + 'new-material.js'],
      [/^mdEdit:studio$/, 'Markdown editor', KIT + 'md-edit-studio.js'],
      [/^mdEdit:/, 'Markdown editor', KIT + 'md-edit.js'],
      [/^json-explorer:/, 'JSON explorer layout', KIT + 'json-explorer.js'],
      [/^transform-workbench/, 'Transform workbench', COMP + 'transform-workbench.js'],
    ];
    const lsOwner = (k) => {
      const hit = LS_OWNERS.find(([re]) => re.test(k));
      return hit ? { label: hit[1], src: hit[2] } : null;
    };

    // The databases web-tools code opens, plus the two legacy shelves the data
    // shelf's importer reads. node/test/here-page.test.mjs holds the list to the
    // code. Those named web-tools- go when the token is removed.
    const IDB_OWNERS = {
      dataShelf: { label: 'Data shelf records', src: 'popups/data-shelf.html' },
      pdfInspect: { label: 'Saved views of the PDF inspector', src: 'pages/pdf-inspect.html' },
      'web-tools-kept-files': { label: 'Files read from GitHub, shown until they are read again', src: 'lib/kits/kept-files.js' },
      'web-tools-usage': { label: 'Usage extracts the Token usage tab has read', src: 'lib/alpineComponents/token-usage.js' },
      'web-tools-user-calls': { label: 'User calls', src: 'lib/kits/user-calls.js' },
      'web-tools-inquiry-records': { label: 'Inquiry records', src: 'lib/kits/inquiry-records.js' },
      'web-tools-doc-releases': { label: 'Held documents', src: 'lib/kits/doc-releases.js' },
      'web-tools-propositions': { label: 'Propositions', src: 'lib/kits/propositions.js' },
      'web-tools-matters': { label: 'Matters', src: 'lib/kits/matters.js' },
      'web-tools-errand-files': { label: 'Files errands name', src: 'lib/alpineComponents/lists-view.js' },
      'web-tools-traffic-store': { label: 'Stored traffic files', src: 'lib/kits/traffic-log.js' },
      'web-tools-load-timing': { label: 'Filed load times', src: 'lib/kits/filed-times.js' },
      'web-tools-looks': { label: 'Walkthroughs the Rendered view has read', src: 'lib/alpineComponents/looks.js' },
      'web-tools-shorter': { label: 'Texts being shortened, 60 days', src: 'pages/shorter.html' },
      'web-tools-errand-shots': { label: 'Screenshots for shortcut errands, not sent', src: 'pages/shortcut-errand.html' },
      'web-tools-thumbs': { label: 'Page thumbnails', src: 'lib/kits/page-thumbs.js' },
      'demo-persistence': { label: 'The persistence kit\'s page', src: 'lib/kits/demos/persistence.html' },
      DataJarDB: { label: 'DataJar, the older bookmarklet', legacy: true },
      DataShelfDB: { label: 'DataShelf version 1', legacy: true },
    };

    const fmtBytes = (n) => window.Traffic.fmtBytes(n, '');
    const fmtWhen = (ms) => {
      try { return new Date(ms).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }); }
      catch (e) { return new Date(ms).toISOString(); }
    };

    // What a stored value shows as in the deck: pretty JSON under a .json name,
    // so the viewer's own kind rule (ViewRegistry.READ_MODE) gives it a tree or
    // a table, and anything else as text. The saved token, and any value shaped
    // like a token, shows only its last four characters.
    const shown = (key, value) => {
      const v = String(value ?? '');
      if (key === 'ghToken' || window.ghAuth?.looksLikeToken?.(v.trim())) return { name: key + '.txt', content: '…' + v.trim().slice(-4) };
      try {
        const parsed = JSON.parse(v);
        if (parsed !== null && typeof parsed === 'object') return { name: key + '.json', content: JSON.stringify(parsed, null, 2) };
      } catch (e) {}
      return { name: key + '.txt', content: v };
    };
    const table = (it, rows) => ({ name: it.db + '.' + it.store + '.json', content: JSON.stringify(rows, null, 2) });
    const said = (e) => (e && e.message) || String(e);
    // Which cards hold a viewer, and each store's records once read, held
    // outside Alpine's reactive state: neither has any business in a proxy.
    const mounted = new Set();
    let storeCache = new Map();
    let built = {};         // listed()'s last list and what it was built from
    let readHere = false;   // whether this origin's storage has been read
    // One viewer in one host, handed one item, as the Stage reader mounts its
    // own (kits/stage-reader.js, _rRender). A card and a deck slide both come through here.
    const mountViewer = (host) => {
      const el = document.createElement('div');
      el.className = 'flex flex-col h-full w-full min-w-0 overflow-hidden';
      el.setAttribute('x-data', "viewer({ bindStore: false, fill: true, identify: false, "
        + "defaultMode: (f) => window.ViewRegistry.READ_MODE(f), modules: { tree: { stored: true }, table: { filtersFrom: 10 } } })");
      host.replaceChildren(el);
      window.Alpine.initTree(el);
      return el;
    };
    const entriesToRows = (entries, outOfLine) => entries.map(({ key, value }) => {
      const rec = value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype ? value : { value };
      return outOfLine ? { key, ...rec } : rec;
    });
    const lsSub = (r) => [r.size, r.owner && r.owner.label, r.owner && r.owner.src].filter(Boolean).join(' · ');
    // The most records of one store a courier's page sends (kits/page-storage.js).
    const PAGE_ROWS = 500;

    // The strip's driver (swipeDeck.strip) and the open deck with the item in
    // view there, outside Alpine's reactive state.
    let sd = null, deck = null, deckItem = '';
    // Which reading of storage is the newest: an older one that answers late
    // changes nothing.
    let asked = 0;

    return {
      description: 'This browser: the GitHub token and why a read failed, a name for the browser, what this origin stores in localStorage and IndexedDB, and, from the courier, what the page it was opened from stores',

      host: location.host || location.origin,
      ctx: detectContext(),

      saved: '',
      meta: null,
      check: { state: 'idle', login: '', scopes: null, rateRem: null, rateLimit: null, error: '' },
      tokenDraft: '',
      tokenMsg: '',
      justSaved: false,

      note: '',
      noteDraft: '',
      noteMsg: '',

      lsRows: [],
      lsErr: '',
      usage: null,
      quota: null,
      persisted: null,
      dbs: [],
      dbState: 'idle',   // idle | loading | ok | unlisted | error
      dbErr: '',
      // Whose storage the list holds: this origin's ('here') or the courier
      // page's ('page'). The two tabs share the list, the strip and the deck,
      // and switching tabs reloads them from the other source.
      source: '',
      srcHost: '',
      pageErr: '',

      template: `
        <div class="@container h-full flex flex-col gap-3">
          <div class="flex flex-wrap items-center gap-x-4 gap-y-2 shrink-0">
            <h1 class="text-lg font-semibold flex items-center gap-2">
              <i class="ph text-primary" :class="tab === 'state' ? 'ph-stack' : 'ph-browser'"></i>
              <span x-text="tab === 'state' ? 'Registry and this browser' : 'This browser'">This browser</span>
            </h1>
            <div class="flex items-center gap-0.5 rounded-lg bg-base-200/60 p-0.5 w-fit" role="tablist" data-slot="frame:tabs">
              <button role="tab" @click="setTab('token')" :aria-selected="tab === 'token'"
                      class="flex items-center gap-1.5 px-1.5 sm:px-2 md:px-3 py-1.5 rounded-md text-base font-medium transition-colors"
                      :class="tab === 'token' ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'">
                <i class="ph ph-key text-lg hidden md:inline-block"></i>Token</button>
              <button role="tab" @click="setTab('stored')" :aria-selected="tab === 'stored'"
                      class="flex items-center gap-1.5 px-1.5 sm:px-2 md:px-3 py-1.5 rounded-md text-base font-medium transition-colors"
                      :class="tab === 'stored' ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'">
                <i class="ph ph-database text-lg hidden md:inline-block"></i>Stored here<span x-show="source === 'here' && items.length" class="hidden sm:inline font-mono text-sm opacity-60" x-text="items.length"></span></button>
              <button role="tab" x-show="courierHost" x-cloak @click="setTab('page')" :aria-selected="tab === 'page'"
                      class="px-2 md:px-3 py-1 rounded-md flex items-center gap-1.5 transition-colors"
                      :class="tab === 'page' ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'"
                      :data-title-tip="'What ' + courierHost + ' stores in this browser, read through the courier'">
                <i class="ph ph-globe-simple text-lg hidden md:inline-block"></i><span class="max-w-[7.5rem] sm:max-w-[16rem] truncate" x-text="courierHost.replace(/^www\\./, '')"></span></button>
              <!-- State: the estate's derived caches and when this browser last
                   checked each. An Activity pill until 2026-12-24 (inquiry
                   activity-scope-51a6xp, question 1, recommendation C): it reads
                   the caches the work is drawn from, not the work. It keeps its
                   own address, ?view=state, so the shell's goState opens it. -->
              <button role="tab" data-at="here-state" @click="setTab('state')" :aria-selected="tab === 'state'"
                      class="flex items-center gap-1.5 px-1.5 sm:px-2 md:px-3 py-1.5 rounded-md text-base font-medium transition-colors"
                      :class="tab === 'state' ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'">
                <i class="ph ph-stack-simple text-lg hidden md:inline-block"></i>State</button>
            </div>
          </div>

          <!-- Mounted only while chosen, as it was under Activity: its own
               component (lib/alpineComponents/state-view.js) reads the state
               files on mount. -->
          <div x-show="tab === 'state'" class="flex-1 min-h-0 overflow-y-auto overscroll-contain">
            <template x-if="tab === 'state'">
              <div x-data="stateView()"></div>
            </template>
          </div>

          <div x-show="tab === 'token'" class="flex-1 min-h-0 overflow-y-auto overscroll-contain">
            <div class="max-w-5xl flex flex-col gap-3 pb-4" data-shown="content" data-pattern="fields">
              <!-- Left out where the live check below gives the same answer. -->
              <template x-if="fail && !failSaid">
                <div role="alert" class="-order-2 alert alert-warning items-start text-base">
                  <i class="ph ph-warning-circle text-xl shrink-0"></i>
                  <div class="flex flex-col gap-0.5 min-w-0">
                    <div class="font-semibold" x-text="failTitle"></div>
                    <div x-show="fail.detail" class="text-sm"><span class="opacity-70">GitHub said:</span> <span x-text="fail.detail"></span></div>
                  </div>
                </div>
              </template>
              <dl class="-order-2 grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-4 gap-y-1">
                <dt class="text-sm text-base-content/60 pt-0.5">Status</dt>
                <dd class="flex items-center gap-1.5"><i class="ph" :class="statusIcon"></i><span x-text="statusValue"></span></dd>
                <template x-if="cause">
                  <div class="contents">
                    <dt class="text-sm text-base-content/60 pt-0.5">Likely cause</dt>
                    <dd x-text="cause"></dd>
                  </div>
                </template>
              </dl>
              <a x-show="next" :href="backHref" class="btn btn-sm self-start max-w-full"
                 :class="justSaved && check.state === 'ok' && !missingRepoScope && !fail ? 'btn-success' : 'btn-ghost'">
                <i class="ph ph-arrow-left"></i><span class="truncate" x-text="'Back to ' + nextName"></span>
              </a>
              <dl class="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-4 gap-y-1">
                <!-- The failed request runs the full width under its label: a
                     path in the value column wrapped from the middle of the
                     pane. It breaks only after a slash, ? or &. -->
                <template x-if="failRequestParts.length">
                  <div class="contents">
                    <dt class="col-span-2 text-sm text-base-content/60 pt-2">Failed request</dt>
                    <dd class="col-span-2"><code class="block rounded-md bg-base-200 px-3 py-2 font-mono text-sm break-words"><template x-for="(s, i) in failRequestParts" :key="i"><span><span x-text="s"></span><wbr></span></template></code></dd>
                  </div>
                </template>
                <template x-if="saved">
                  <div class="contents">
                    <dt class="text-sm text-base-content/60 pt-0.5">Token</dt>
                    <dd class="flex flex-wrap items-center gap-x-1"><span class="font-mono" x-text="'…' + saved.slice(-4)"></span> · <span x-text="kind"></span>
                      <button class="btn btn-ghost btn-xs gap-1 font-normal text-error" @click="removeToken()"><i class="ph ph-trash text-sm"></i>Remove</button></dd>
                    <dt class="text-sm text-base-content/60 pt-0.5">Saved</dt>
                    <dd x-text="savedLine"></dd>
                    <dt class="text-sm text-base-content/60 pt-0.5">Last accepted</dt>
                    <dd x-text="acceptedLine"></dd>
                  </div>
                </template>
                <template x-if="scopesLine">
                  <div class="contents">
                    <dt class="text-sm text-base-content/60 pt-0.5">Scopes</dt>
                    <dd x-text="scopesLine"></dd>
                  </div>
                </template>
                <template x-if="check.rateLimit != null">
                  <div class="contents">
                    <dt class="text-sm text-base-content/60 pt-0.5">Requests left</dt>
                    <dd class="tabular-nums" x-text="rateLine"></dd>
                  </div>
                </template>
              </dl>
              <div class="flex flex-col gap-3" :class="needsToken ? '-order-1' : ''" data-token-box>
                <div class="flex flex-wrap gap-2">
                  <input type="password" x-model="tokenDraft" @keyup.enter="saveToken()"
                         :placeholder="saved ? 'New token' : 'GitHub token'"
                         autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"
                         class="input input-bordered input-sm flex-1 min-w-56 font-mono">
                  <button class="btn btn-sm btn-primary" @click="saveToken()" :disabled="!tokenDraft.trim()">Save</button>
                </div>
                <div class="text-sm text-warning" x-show="tokenMsg" x-text="tokenMsg"></div>
                <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                  <a href="https://github.com/settings/tokens/new?scopes=repo&description=web-tools"
                     target="_blank" rel="noopener" class="link link-primary flex items-center gap-1">
                    <i class="ph ph-arrow-square-out"></i>Get a token</a>
                </div>
              </div>
              <label class="input input-bordered input-sm flex items-center gap-2 w-full" data-browser-name>
                <span class="text-base-content/60">Browser name</span>
                <input type="text" x-model="noteDraft" @change="saveNote()" maxlength="120" :placeholder="suggestion" class="grow">
                <span class="text-success" x-show="noteMsg" x-text="noteMsg"></span>
                <span x-show="ctx.standalone" class="flex items-center gap-1 text-base-content/60" data-title-tip="A home-screen app keeps its own storage"><i class="ph ph-device-mobile"></i>Home-screen app</span>
              </label>
            </div>
          </div>

          <!-- STORED HERE: A LIST OVER A STRIP OF ITS CARDS, the Waiting view's
               arrangement (waiting.js) and before it the Budget DRS Funding
               tabs' (home, app/view/views/corpora.js, corpusSwiper). Two
               containers split the pane's height and the page does not scroll:
               the list up to 40% of it, the strip the rest. A swipe moves the
               list's selection, kept in view inside the list; a pick moves the
               strip. The expander opens the deck over the same items at the
               card in view, and closing it lands where the swipe left off. At
               @3xl the two sit side by side. -->
          <div x-show="tab === 'stored' || tab === 'page'" class="flex-1 min-h-0 flex flex-col gap-3 @3xl:flex-row @3xl:gap-4" data-pattern="linked-swiper">
            <section class="shrink-0 min-h-0 max-h-[40%] flex flex-col overflow-hidden rounded-box border border-base-300 bg-base-100
                            @3xl:max-h-none @3xl:w-[22rem]">
              <div class="flex items-center gap-2 shrink-0 pl-3 pr-1 py-1 border-b border-base-300 bg-base-200/60">
                <span class="grow min-w-0 truncate text-sm text-base-content/60" :data-title-tip="persisted == null ? null : persisted ? 'The browser keeps this storage until you clear it' : 'The browser may clear this storage on its own'">
                  <i x-show="persisted != null" class="ph" :class="persisted ? 'ph-lock-simple' : 'ph-lock-simple-open'"></i>
                  <span x-text="storageLine"></span></span>
                <button type="button" class="btn btn-ghost btn-xs btn-square text-base-content/50 shrink-0" @click="reload()"
                        :disabled="dbState === 'loading'" aria-label="Refresh"><i class="ph ph-arrows-clockwise text-base"></i></button>
              </div>
              <div x-show="source === 'page' && pageErr" class="shrink-0 text-sm text-warning px-3 py-2 break-words" x-text="pageErr"></div>
              <!-- A page that did not answer listed nothing, so the sections
                   would claim "none" for storage nobody read. -->
              <div x-ref="list" x-show="!(source === 'page' && pageErr)" class="min-h-0 overflow-y-auto overscroll-contain p-1" data-part="list"
                   @keydown.down.prevent="key(1)" @keydown.up.prevent="key(-1)">
                <div class="sticky -top-1 z-10 -mx-1 px-3 py-1 bg-base-100 flex items-center gap-2" data-list-head>
                  <h3 class="font-semibold">localStorage</h3>
                  <span class="text-sm text-base-content/60" x-text="lsSummary"></span>
                </div>
                <div class="text-sm text-warning px-2" x-show="lsErr" x-text="lsErr"></div>
                <ul class="divide-y divide-[var(--color-base-200)]">
                  <template x-for="r in lsRows" :key="r.key">
                    <li>
                      <div x-show="r.head" class="px-2 pt-2 pb-0.5 font-mono text-xs text-base-content/60 break-all" x-text="r.head"></div>
                      <button type="button" @click="pick('ls:' + r.key)" :data-id="'ls:' + r.key" data-part="item"
                              :aria-current="shownId === 'ls:' + r.key ? 'true' : null"
                              class="w-full text-left py-1.5 px-2 rounded flex items-start justify-between gap-3"
                              :class="shownId === 'ls:' + r.key ? 'bg-primary/10' : 'hover:bg-base-200'">
                        <div class="min-w-0 flex flex-wrap items-baseline gap-x-2">
                          <span class="font-mono break-all" x-text="r.key"></span>
                          <span class="text-sm text-base-content/60" x-show="r.owner" x-text="r.owner ? r.owner.label : ''"></span>
                        </div>
                        <span class="shrink-0 text-sm tabular-nums text-base-content/60" x-text="r.size"></span>
                      </button>
                    </li>
                  </template>
                </ul>

                <div class="sticky -top-1 z-10 -mx-1 px-3 py-1 mt-2 bg-base-100 flex items-center gap-2" data-list-head>
                  <h3 class="font-semibold">IndexedDB</h3>
                  <span class="text-sm text-base-content/60" x-text="dbSummary"></span>
                </div>
                <div class="text-sm text-warning px-2" x-show="dbState === 'error'" x-text="dbErr"></div>
                <template x-for="d in dbs" :key="d.name">
                  <div class="flex flex-col py-1.5 border-t border-[var(--color-base-200)] first:border-t-0">
                    <div class="flex items-start justify-between gap-3 px-2">
                      <span class="font-mono break-all" x-text="d.name"></span>
                      <span class="shrink-0 text-sm tabular-nums text-base-content/60"
                            x-text="window.plural(d.records, 'record')"></span>
                    </div>
                    <div class="text-sm text-base-content/60 px-2" x-show="d.owner"
                         x-text="d.owner ? d.owner.label + (d.owner.src ? ' · ' + d.owner.src : '') : ''"></div>
                    <div class="text-sm text-warning px-2" x-show="d.error" x-text="d.error"></div>
                    <a x-show="d.owner && d.owner.legacy" href="../popups/data-shelf.html" target="_blank" rel="noopener"
                       class="text-sm link link-primary w-fit flex items-center gap-1 px-2">
                      <i class="ph ph-tray-arrow-down"></i>Import to the data shelf</a>
                    <ul>
                      <template x-for="s in d.stores" :key="s.name">
                        <li>
                          <button type="button" @click="pick('idb:' + d.name + '/' + s.name)" :data-id="'idb:' + d.name + '/' + s.name" data-part="item"
                                  :aria-current="shownId === 'idb:' + d.name + '/' + s.name ? 'true' : null"
                                  class="w-full text-left py-1 pl-6 pr-2 rounded flex items-center justify-between gap-3"
                                  :class="shownId === 'idb:' + d.name + '/' + s.name ? 'bg-primary/10' : 'hover:bg-base-200'">
                            <span class="font-mono break-all" x-text="s.name"></span>
                            <span class="shrink-0 text-sm tabular-nums text-base-content/60" x-text="s.count"></span>
                          </button>
                        </li>
                      </template>
                    </ul>
                  </div>
                </template>

                <div x-show="source === 'here'" class="flex flex-wrap gap-x-4 gap-y-1 text-sm px-2 py-2">
                  <a href="../popups/idb-nav.html" target="_blank" rel="noopener" class="link link-primary flex items-center gap-1">
                    <i class="ph ph-arrow-square-out"></i>IndexedDB explorer</a>
                  <a href="../popups/data-shelf.html" target="_blank" rel="noopener" class="link link-primary flex items-center gap-1">
                    <i class="ph ph-arrow-square-out"></i>Data shelf</a>
                </div>
              </div>
            </section>

            <section data-strip-card data-part="detail" class="flex-1 min-h-0 min-w-0 flex flex-col overflow-hidden rounded-box border border-base-300 bg-base-100">
              <div class="flex items-center gap-1 shrink-0 min-h-12 pl-3 pr-1 py-1 border-b border-base-300 bg-base-200/60">
                <div x-show="items.length > 1" class="flex items-center shrink-0 sm:-ml-2">
                  <button type="button" class="btn btn-xs btn-ghost btn-square" @click="go(at - 1)"
                          :disabled="at <= 0" aria-label="Previous"><i class="ph ph-caret-left"></i></button>
                  <span class="font-mono text-xs opacity-60 tabular-nums px-1" x-text="(at + 1) + '/' + items.length"></span>
                  <button type="button" class="btn btn-xs btn-ghost btn-square" @click="go(at + 1)"
                          :disabled="at >= items.length - 1" aria-label="Next"><i class="ph ph-caret-right"></i></button>
                </div>
                <div class="grow min-w-0 pl-1">
                  <div class="font-mono font-semibold truncate" x-text="cur ? cur.title : ''"></div>
                  <div x-show="cur && cur.meta" class="text-sm text-base-content/60 truncate" x-text="cur ? cur.meta : ''"></div>
                </div>
                <button type="button" class="btn btn-sm btn-ghost btn-square shrink-0" @click="expand()" :disabled="!items.length"
                        aria-label="Swipe through these, full screen">
                  <i class="ph ph-cards-three text-lg"></i></button>
              </div>
              <!-- data-no-swipe: a sideways drag here is the strip's, never the
                   shell's view pager, even with one card and nothing to scroll. -->
              <div x-ref="strip" x-show="items.length > 0" data-no-swipe @scroll.passive="stripScroll()"
                   class="flex-1 min-h-0 flex snap-x snap-mandatory overflow-x-auto overflow-y-hidden overscroll-x-contain
                          [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                <template x-for="it in items" :key="it.id">
                  <div data-slide :data-id="it.id" class="w-full shrink-0 snap-center min-h-0 flex flex-col overflow-hidden p-2"></div>
                </template>
              </div>
            </section>
          </div>
        </div>`,

      init() {
        // THE VIEW'S DATA MODEL (kits/view-declarations.js): what one row is and
        // what the rows are built from, for the FAB sidebar's Data tab and
        // docs/view-models.csv. node/test/view-models.test.mjs holds it to this code.
        window.ViewDeclarations?.declare?.('here', { model: /* view-model */ {
          default: 'token',
          tabs: [
            { tab: 'stored',
              shape: 'collection', row: 'One localStorage key or IndexedDB object store.',
              key: 'the kind and name: ls:<key> or idb:<database>/<store>',
              sources: [
                { source: 'localStorage:*', kind: 'browser', role: 'base', note: 'every key this origin holds' },
                { source: 'indexedDB:*/*', kind: 'browser', role: 'base', note: 'every object store in every database this origin holds, with its record count' },
                { source: 'memory:LS_OWNERS', kind: 'browser', role: 'joined', on: 'the key, by pattern', note: 'the label of what writes the key; a table in the component, not stored data' },
              ],
            },
            { tab: 'page',
              shape: 'collection', row: 'One localStorage key or IndexedDB object store of the page the courier bookmark opened from.',
              key: 'the kind and name: ls:<key> or idb:<database>/<store>',
              sources: [
                { source: 'memory:the courier page\'s localStorage and IndexedDB inventory', kind: 'browser', role: 'base', note: 'read inside that page and returned over the courier link; nothing is read from this origin' },
              ],
            },
          ],
        } /* /view-model */ });
        // Storage is read AFTER the template is initialised, not beside it:
        // Alpine builds a component's $refs the first time they are read and
        // keeps that answer, so a read before initTree registers the template's
        // x-refs caches an empty set, and the strip and the list are never
        // found again.
        window.mountTemplate(this, this.template, () => {
          // Token, where a refused read lands, does not wait on the inventory.
          if (this.tab === 'page') this.loadPage(); else if (this.tab === 'stored') this.loadStorage();
          if (!window.swipeDeck && window.gh?.load) window.gh.load('kits/swipe-deck.js').then(() => this.jump()).catch(() => {});
        });
        this.note = read(NOTE_KEY) || '';
        this.noteDraft = this.note;
        let mark = null;
        try { mark = sessionStorage.getItem(SAVED_KEY); sessionStorage.removeItem(SAVED_KEY); } catch (e) {}
        this.justSaved = !!mark && mark === (window.ghAuth?.resolve?.() || '').slice(-4);
        this.checkToken();
        // One saved in another tab comes without a reload (lib/gh-auth.js), and the
        // failure shown here was the old one's.
        window.addEventListener('storage', (e) => {
          if (e.key !== 'ghToken' || !e.newValue) return;
          if (window.__app) window.__app.authFail = null;
          this.justSaved = true;
          this.checkToken();
        });
        // An item the address moves to (Back, a link) is shown by moving the
        // strip; a swipe moves the address the other way, in place.
        this.$watch(() => window.__app?.hereItem, () => this.$nextTick(() => { this.jump(); this.reveal(); }));
        this.$watch(() => window.__app?.hereTab, (t) => {
          if (t === 'page' && this.source !== 'page') return this.loadPage();
          if (t === 'stored' && (this.source !== 'here' || !readHere)) return this.loadStorage();
          if (t === 'stored' || t === 'page') this.$nextTick(() => { this.jump(); this.reveal(); });
        });
        // A page that speaks after this view mounted on its tab is read then.
        this.$watch(() => window.__app?.courierHost, (h) => { if (h && this.tab === 'page') this.loadPage(); });
      },

      // ── Where the reader came from ─────────────────────────────────────────
      get fail() { return window.__app?.authFail || null; },
      get next() { return window.__app?.hereNext || ''; },
      get backHref() { return /^[?#]/.test(this.next) ? location.pathname + this.next : '../' + this.next.replace(/^\.\.\//, ''); },

      // The way back named as the bar at the foot names a place: a view and its
      // tab, or a page by its file.
      get nextName() {
        const n = this.next;
        const words = (t) => t.replace(/[-_]+/g, ' ').replace(/^./, c => c.toUpperCase());
        if (!/^[?#]/.test(n)) return words(n.split(/[?#]/)[0].split('/').pop().replace(/\.html$/, ''));
        const q = new URLSearchParams(n.replace(/#.*$/, '')), view = q.get('view') || '';
        const label = view ? window.__app?.routeLabel?.(view) || view : '', tab = q.get('tab') || '';
        const parts = [(q.get('repo') || '').split('/').pop(), label && words(label), tab && words(tab)].filter(Boolean);
        return parts.join(' › ') || 'Web Tools';
      },
      // Whether Status already says what the failed read said: the saved token
      // is refused. While the check is out, it is waited for.
      get failSaid() {
        const f = this.fail, s = this.check.state;
        return !!f && f.status === 401 && f.hadToken && (s === 'rejected' || s === 'checking' || s === 'idle');
      },
      // A new token is what mends this, so its box leads.
      get needsToken() {
        const s = this.check.state;
        return !!this.fail || s === 'none' || s === 'rejected' || this.missingRepoScope;
      },

      get failTitle() {
        const f = this.fail;
        if (!f) return '';
        if (f.status === 401) return f.hadToken ? 'Saved token rejected (401)' : 'Request refused (401)';
        if (f.status === 403 && f.rateRemaining === 0) return f.hadToken ? 'Hourly limit reached (403)' : 'Anonymous hourly limit reached (403)';
        if (f.status === 403) return 'Request refused (403)';
        return 'Request refused';
      },
      // The request line as gh-api.js sent it, method and API path, cut after
      // each slash, ? and & so the template can offer a line break there.
      get failRequestParts() {
        const f = this.fail;
        if (!f || !f.path) return [];
        const p = f.path.replace(/^https:\/\/api\.github\.com/, '');
        const full = /^(https?:|\/)/.test(p) ? p : (f.repo ? '/repos/' + f.repo + '/' : '') + p;
        return ((f.method || 'GET') + ' ' + full).split(/(?<=[/?&])/);
      },

      // ── Identity: where this is, and the reader's name for it ──────────────
      get suggestion() { return BK() ? BK().kind(this.ctx) : ''; },

      // ── The token: each getter is one field's value ────────────────────────
      get kind() { return tokenKind(this.saved); },
      get savedLine() {
        const m = this.meta;
        return m && m.savedAt ? fmtWhen(m.savedAt) : 'not recorded';
      },
      get acceptedLine() {
        const m = this.meta;
        return m && m.okAt ? fmtWhen(m.okAt) + (m.login ? ' as ' + m.login : '') : 'not recorded';
      },
      get scopesLine() {
        const s = this.check.scopes;
        if (!this.saved || this.check.state !== 'ok') return '';
        if (/^github_pat_/.test(this.saved)) return 'not reported for fine-grained tokens';
        return s && s.length ? s.join(', ') : 'none';
      },
      get missingRepoScope() {
        return this.check.state === 'ok' && !!this.saved && !/^github_pat_/.test(this.saved)
          && Array.isArray(this.check.scopes) && !this.check.scopes.includes('repo');
      },
      get rateLine() {
        const c = this.check;
        if (c.rateLimit == null) return '';
        return (c.rateRem ?? '?').toLocaleString() + ' / ' + c.rateLimit.toLocaleString() + ' per hour';
      },
      get statusValue() {
        const c = this.check;
        switch (c.state) {
          case 'checking': return 'checking…';
          case 'ok': return 'accepted' + (c.login ? ' as ' + c.login : '');
          case 'rejected': return 'rejected (401)';
          case 'limited': return 'hourly limit reached';
          case 'none': return 'none saved';
          case 'error': return 'check failed: ' + c.error;
          default: return '';
        }
      },
      get statusIcon() {
        if (this.missingRepoScope) return 'ph-warning text-warning';
        return { ok: 'ph-shield-check text-success', rejected: 'ph-warning text-warning', limited: 'ph-hourglass text-warning',
                 none: 'ph-globe text-base-content/50', error: 'ph-wifi-slash text-warning' }[this.check.state]
          || 'ph-circle-notch animate-spin text-base-content/50';
      },
      // What the note and the token say together. The note is set on purpose,
      // so its presence or absence separates a token removed on its own from a
      // storage that was cleared or is new. A classic token that /user accepts
      // with no `repo` scope in x-oauth-scopes cannot read private repositories,
      // which GitHub hides as 404.
      get cause() {
        const s = this.check.state;
        if (s === 'idle' || s === 'checking') return '';
        if (!this.saved) return this.note ? 'token removed · browser name kept' : 'storage new or cleared · no browser name';
        if (s === 'rejected') return 'expired or revoked';
        if (this.missingRepoScope) return 'no repo scope · private repos will answer 404';
        return '';
      },

      // One plain fetch, deliberately outside GH.prototype.req: gh-auth watches
      // that path, and a check that failed into the failure handler would route
      // this view to itself. /rate_limit costs nothing against the limit, which
      // is why the no-token case asks it rather than /user.
      async checkToken() {
        this.saved = window.ghAuth?.resolve?.() || '';
        this.meta = window.ghAuth?.meta?.() || null;
        this.check = { state: 'checking', login: '', scopes: null, rateRem: null, rateLimit: null, error: '' };
        const c = { ...this.check };
        try {
          const headers = { Accept: 'application/vnd.github+json' };
          if (this.saved) headers.Authorization = 'Bearer ' + this.saved.trim();
          const ask = () => fetch('https://api.github.com/' + (this.saved ? 'user' : 'rate_limit'), { headers, cache: 'no-store' });
          const res = await window.GH.job('This browser: token check', 'arrival', ask);
          const num = (h) => { const v = res.headers.get(h); return v == null || v === '' ? null : Number(v); };
          c.rateRem = num('x-ratelimit-remaining');
          c.rateLimit = num('x-ratelimit-limit');
          const scopes = res.headers.get('x-oauth-scopes');
          c.scopes = scopes == null ? null : scopes.split(',').map(s => s.trim()).filter(Boolean);
          if (res.status === 401) c.state = 'rejected';
          else if (res.status === 403 && c.rateRem === 0) c.state = 'limited';
          else if (!res.ok) { c.state = 'error'; c.error = 'GitHub answered ' + res.status; }
          else if (this.saved) {
            c.login = (await res.json())?.login || '';
            c.state = 'ok';
            window.ghAuth?.noteAccepted?.(c.login, headers.Authorization);
            this.meta = window.ghAuth?.meta?.() || null;
          } else {
            const core = (await res.json())?.resources?.core;
            if (core) { c.rateRem = core.remaining; c.rateLimit = core.limit; }
            c.state = 'none';
          }
        } catch (e) {
          c.state = 'error';
          c.error = (e && e.message) || String(e);
        }
        this.check = c;
      },

      // Saving reloads, as repo.js and fab.js do: a token is an account
      // boundary, and half a page painted without one is not worth reconciling.
      // The reload stays on this view, where the new token is checked, and
      // Back turns green once GitHub accepts it and no read has failed since.
      // The tail left in sessionStorage is how the reloaded view knows a save
      // just happened.
      saveToken() {
        const t = this.tokenDraft.trim();
        if (!t) { this.tokenMsg = 'empty'; return; }
        if (!window.ghAuth?.looksLikeToken?.(t)) {
          this.tokenMsg = 'Not a token shape: ' + t.length + ' characters; expected ghp_, github_pat_ or 40 hex';
          return;
        }
        if (!window.ghAuth.save(t)) { this.tokenMsg = window.ghAuth.NOT_SAVED; return; }
        try { sessionStorage.setItem(SAVED_KEY, t.slice(-4)); } catch (e) {}
        this.tokenDraft = '';
        location.reload();
      },
      removeToken() {
        if (!window.ghAuth.signOut()) return;
        location.reload();
      },

      // ── The note ───────────────────────────────────────────────────────────
      saveNote() {
        const v = this.noteDraft.trim();
        if (v === this.note) return;
        try {
          if (v) localStorage.setItem(NOTE_KEY, v); else localStorage.removeItem(NOTE_KEY);
        } catch (e) { this.noteMsg = 'not saved: ' + ((e && e.message) || e); return; }
        this.note = v;
        this.noteDraft = v;
        this.noteMsg = v ? 'saved' : 'removed';
        setTimeout(() => { this.noteMsg = ''; }, 2000);
        if (this.tab === 'stored') this.loadStorage(); else readHere = false;
      },

      // ── What this origin stores ────────────────────────────────────────────
      get lsSummary() {
        if (!this.lsRows.length) return this.lsErr ? '' : 'none';
        const bytes = this.lsRows.reduce((n, r) => n + r.bytes, 0);
        return window.plural(this.lsRows.length, 'key') + ' · ' + fmtBytes(bytes);
      },
      get dbSummary() {
        if (this.dbState === 'loading') return 'reading…';
        if (this.dbState === 'unlisted') return 'not listed by this browser';
        if (this.dbState !== 'ok') return '';
        if (!this.dbs.length) return 'none';
        // The estimate covers IndexedDB and caches, never localStorage, which
        // lsSummary counts.
        return [window.plural(this.dbs.length, 'database'), this.quotaLine].filter(Boolean).join(' · ');
      },
      // Persistent is the browser's promise not to clear storage on its own.
      // Where it does not say, the site's name stands here.
      get storageLine() {
        return this.persisted == null ? (this.srcHost || this.host) : this.persisted ? 'Persistent' : 'Not persistent';
      },
      get quotaLine() {
        if (this.usage == null) return '';
        return fmtBytes(this.usage) + (this.quota ? ' / ' + fmtBytes(this.quota) : '');
      },

      // ── Tabs and the item in view, both part of the address ────────────────
      // Held on the shell (hereTab, hereItem) and stamped by its route row, so
      // ?view=here&tab=stored&item=ls:wt:navHistory names what is on screen. A tab is
      // a history entry; the item is written in place, since a swipe through
      // twenty cards is not twenty places to go Back to. An item id is
      // `ls:<key>` or `idb:<database>/<store>`.
      // State is the exception: its own view key (?view=state), opened and
      // left through the shell's goState and goHere.
      get tab() { return window.__app?.view === 'state' ? 'state' : (window.__app?.hereTab || 'token'); },
      setTab(t) {
        const sh = window.__app;
        if (!sh || this.tab === t) return;
        if (t === 'state') return sh.goState();
        if (sh.view === 'state') return sh.goHere('', null, t);
        sh.hereTab = t;
        sh.syncUrl();
      },
      get selId() { return window.__app?.hereItem || ''; },
      // What the detail shows: the item the address names when it still
      // exists, else the first in the list. The default is never written to
      // the address, so arriving does not add a history entry Back would land
      // on only to be sent forward again.
      get shownId() {
        const { list, at } = this.listed();
        return at.has(this.selId) ? this.selId : (list[0]?.id || '');
      },
      select(id) {
        const sh = window.__app;
        if (!sh || sh.hereItem === id) return;
        sh.hereItem = id || '';
        const restoring = sh._restoring;
        sh._restoring = true;            // syncUrl replaces in place while this is set
        try { sh.syncUrl(); } finally { sh._restoring = restoring; }
      },
      // The list's items in its own order, which is the strip's and the deck's,
      // built once per reading of the storage. Every row asks which item is
      // shown, so building the list at each ask cost the square of its length:
      // with 2,500 stored keys, over a minute and 4 GB, where Chrome ends the
      // tab. Read off the raw rows, so no row is tracked item by item.
      listed() {
        const ls = Alpine.raw(this.lsRows), dbs = Alpine.raw(this.dbs), source = this.source;
        if (built.ls === ls && built.dbs === dbs && built.source === source) return built;
        const list = [
          ...ls.map(r => ({ id: 'ls:' + r.key, title: r.key, meta: lsSub(r) })),
          ...dbs.flatMap(d => d.stores.map(st => ({
            id: 'idb:' + d.name + '/' + st.name, title: d.name + ' · ' + st.name,
            meta: source === 'page' && st.count > PAGE_ROWS ? PAGE_ROWS + ' / ' + st.count.toLocaleString('en-US') : '',
            db: d.name, store: st.name, keyPath: st.keyPath,
          }))),
        ];
        return built = { ls, dbs, source, list, at: new Map(list.map((it, i) => [it.id, i])) };
      },
      get items() { return this.listed().list; },
      get at() { return this.listed().at.get(this.shownId) ?? 0; },
      get cur() { return this.items[this.at] || null; },
      // What a card shows: a value as shown() names it, a store as its records
      // under a .json name, which READ_MODE lays out as a table when every
      // record is a plain object and as a tree otherwise. A page's store shows
      // its first records, the meta saying so when it holds more. What could
      // not be read is said in the card, and asked for again next time.
      async itemContent(it) {
        const cache = storeCache, page = this.source === 'page', key = it.id.startsWith('ls:') && it.id.slice(3), id = it.db + '/' + it.store;
        try {
          if (key) return shown(key, page ? (await this.askPage({ read: 'ls', key })).value : localStorage.getItem(key));
          if (!cache.has(id)) {
            const got = page ? await this.askPage({ read: 'store', db: it.db, store: it.store })
              : { entries: await window.persistence.idb.readEntries(it.db, it.store), keyPath: it.keyPath === '(key)' ? null : it.keyPath };
            cache.set(id, entriesToRows(got.entries || [], got.keyPath == null));
          }
          return table(it, cache.get(id));
        } catch (e) {
          window.__note?.(e, { where: 'alpineComponents/here-view.js', why: it.title + ' is not shown' });
          return { name: it.title + '.txt', content: (page ? 'The page did not answer: ' : 'Not readable: ') + said(e) };
        }
      },

      // ── The strip ──────────────────────────────────────────────────────────
      // A card mounts its viewer when the strip comes within one card of it and
      // then stays mounted, so swiping back is instant.
      panels() { return [...(this.$refs.strip?.querySelectorAll('[data-slide]') || [])]; },
      mountNear() {
        const panels = this.panels(), items = this.items;
        for (const i of [this.at, this.at + 1, this.at - 1]) {
          const it = items[i], host = panels[i];
          if (!it || !host || mounted.has(it.id)) continue;
          mounted.add(it.id);
          const el = mountViewer(host);
          this.itemContent(it).then(({ name, content }) => el.__viewer?.show(name, content, { local: true }));
        }
      },
      // The strip's machinery is swipe-deck's (swipeDeck.strip): the card
      // nearest its left edge, measured, read once a frame, a go() in flight
      // held until it lands, a landing that waits for the strip to have a
      // width, and the strip put back on its card when that width changes.
      strip() {
        if (!sd && window.swipeDeck?.strip) {
          sd = window.swipeDeck.strip({
            el: () => this.$refs.strip, at: () => this.at,
            onSlide: (i) => { if (this.items[i]) { this.select(this.items[i].id); this.reveal(); } this.mountNear(); },
            onArrive: () => this.mountNear(),
          });
          // Left and Right step the strip while the pointer or focus is in its
          // card, head row included (swipeDeck.keys); Up and Down stay the
          // list's.
          window.swipeDeck.keys?.(this.$el.querySelector('[data-strip-card]'), (d) => this.go(this.at + d), () => this.items.length);
        }
        return sd;
      },
      stripScroll() { this.strip()?.scrolled(); },
      // Move to item i: the selection at once, the strip after it. `instant`
      // for a pick in the list, where animating past twenty cards is noise.
      go(i, instant = false) {
        const items = this.items;
        if (!items.length) return;
        i = Math.max(0, Math.min(items.length - 1, i));
        this.select(items[i].id);
        this.reveal();
        this.strip()?.go(i, instant);
      },
      pick(id) {
        const i = this.items.findIndex(it => it.id === id);
        if (i >= 0) this.go(i, true);
      },
      // Be on the selected card, without travelling to it.
      jump() { this.strip()?.jump(this.at); },
      // Up and down in the list step the selection, the strip following.
      key(d) {
        this.go(this.at + d, true);
        this.$nextTick(() => this.rowEl()?.focus({ preventScroll: true }));
      },
      rowEl() {
        const id = this.cur?.id;
        return id ? this.$refs.list?.querySelector('[data-id="' + CSS.escape(id) + '"]') : null;
      },
      // Keep the selected row in view INSIDE THE LIST, never by scrolling the
      // page: a swipe through the cards walks the selection down rows the
      // reader may have scrolled away from.
      reveal() {
        this.$nextTick(() => {
          const list = this.$refs.list, row = this.rowEl();
          if (!list || !row || !list.clientHeight) return;
          const box = list.getBoundingClientRect(), r = row.getBoundingClientRect();
          // The section heading holds at the list's top, over the rows.
          const top = box.top + 4 + (list.querySelector('[data-list-head]')?.offsetHeight || 0);
          if (r.top < top) list.scrollTop -= top - r.top;
          else if (r.bottom > box.bottom - 4) list.scrollTop += r.bottom - box.bottom + 4;
        });
      },

      // ── The expander: the deck takeover over the same items ────────────────
      // Opened on the card in view; a swipe in the deck moves the selection,
      // and closing it lands the strip and the list where the swipe left off.
      async expand() {
        const items = this.items.slice();
        if (!items.length || deck) return;
        await window.gh.load('kits/swipe-deck.js');
        deck = window.swipeDeck.open({
          count: items.length, start: this.at, icon: 'ph-hard-drives',
          title: items[this.at].title, subtitle: items[this.at].meta,
          index: (n) => ({ title: items[n].title, subtitle: items[n].meta }),
          render: (n, slide) => {
            const host = document.createElement('div');
            host.className = 'flex flex-col h-full w-full min-w-0 overflow-hidden p-3';
            slide.append(host);
            const el = mountViewer(host);
            this.itemContent(items[n]).then(({ name, content }) => el.__viewer?.show(name, content, { local: true }));
          },
          slideScroll: false,
          innerClass: 'h-full w-full min-w-0',
          immersive: true,
          release: (n, el) => { el.replaceChildren(); },
          // CLOSING IS A STEP BACK IN HISTORY (the kit pushed an entry when it
          // opened), and the shell restores the address that step lands on,
          // which still names the item the deck opened on. So the deck keeps
          // its own place while open and hands it to the list only once the
          // shell has finished restoring.
          onClose: () => {
            const id = deckItem;
            deck = null; deckItem = '';
            const sh = window.__app;
            const land = (tries = 20) => {
              if (sh && sh._restoring && tries > 0) return setTimeout(() => land(tries - 1), 50);
              if (id) this.select(id);
              this.$nextTick(() => { this.jump(); this.reveal(); });
            };
            setTimeout(land, 60);
          },
        });
        deckItem = items[this.at].id;
        deck.deck.onSlide((n) => {
          if (!items[n]) return;
          deckItem = items[n].id;
          deck?.setTitle?.(items[n].title);
          deck?.setSubtitle?.(items[n].meta);
        });
      },

      reload() { return this.source === 'page' ? this.loadPage() : this.loadStorage(); },

      async loadStorage() {
        const n = ++asked;
        storeCache = new Map();
        mounted.clear();
        this.panels().forEach(p => p.replaceChildren());
        this.source = 'here';
        readHere = true;
        this.srcHost = this.host;
        const rows = [];
        this.lsErr = '';
        try {
          for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i);
            const v = localStorage.getItem(k) || '';
            const bytes = (k.length + v.length) * 2;   // UTF-16 code units, as Traffic counts them
            rows.push({ key: k, bytes, size: fmtBytes(bytes), owner: lsOwner(k) });
          }
        } catch (e) { this.lsErr = 'not readable: ' + said(e); }
        // By the file that writes them, each named once above its keys; the
        // keys nothing here names come last.
        const src = (r) => r.owner ? r.owner.src : '\uffff';
        rows.sort((a, b) => (src(a) < src(b) ? -1 : src(a) > src(b) ? 1 : 0) || a.key.localeCompare(b.key));
        rows.forEach((r, i) => { r.head = i && src(rows[i - 1]) === src(r) ? '' : r.owner ? r.owner.src : i ? 'Other keys' : ''; });
        this.lsRows = rows;

        this.dbState = 'loading';
        this.dbErr = '';
        const [est, persisted] = await Promise.all([navigator.storage?.estimate?.().catch(() => null), navigator.storage?.persisted?.().catch(() => null)]);
        if (n !== asked) return;
        this.usage = est?.usage ?? null; this.quota = est?.quota ?? null;
        this.persisted = persisted ?? null;

        try {
          if (typeof indexedDB === 'undefined' || typeof indexedDB.databases !== 'function') {
            this.dbs = []; this.dbState = 'unlisted';
            this.$nextTick(() => { this.jump(); this.reveal(); });
            return;
          }
          await window.gh.load('kits/persistence.js');
          const idb = window.persistence.idb;
          const list = (await idb.databases()).filter(d => d && d.name)
            .sort((a, b) => a.name.localeCompare(b.name));
          const out = [];
          for (const d of list) {
            if (n !== asked) return;
            const row = { name: d.name, stores: [], records: 0, error: '', owner: IDB_OWNERS[d.name] || null };
            try {
              row.stores = await idb.storesDetail(d.name);
              row.records = row.stores.reduce((n, s) => n + (s.count || 0), 0);
            } catch (e) { row.error = 'not opened: ' + said(e); }
            out.push(row);
          }
          if (n !== asked) return;
          this.dbs = out;
          this.dbState = 'ok';
        } catch (e) {
          if (n !== asked) return;
          this.dbs = [];
          this.dbState = 'error';
          this.dbErr = 'not readable: ' + said(e);
        }
        // The strip's cards exist once the list does: land on the item in
        // view and mount it and its neighbours.
        this.$nextTick(() => { this.jump(); this.reveal(); });
      },

      // ── What the courier's page stores ─────────────────────────────────────
      get courierHost() { return window.__app?.courierHost || ''; },
      // One request to the page, answered as parsed JSON. kits/page-storage.js
      // is what runs there, read through the Stage's link.
      async askPage(request) {
        const link = window.__courier;
        if (!link) throw new Error('no page is on the line: tap the courier bookmark on a page to open this window from it');
        await window.gh.load('kits/page-storage.js');
        return JSON.parse(await link.ask(window.PageStorage.script(), request));
      },
      async loadPage() {
        const n = ++asked;
        storeCache = new Map();
        mounted.clear();
        this.panels().forEach(p => p.replaceChildren());
        this.source = 'page';
        this.srcHost = this.courierHost;
        this.pageErr = '';
        this.lsRows = []; this.lsErr = '';
        this.dbs = []; this.dbErr = '';
        this.usage = null; this.quota = null; this.persisted = null;
        this.dbState = 'loading';
        let inv;
        try { inv = await this.askPage({ read: 'inventory' }); }
        catch (e) {
          if (n !== asked) return;
          this.dbState = 'idle';
          // The policy case leads with the reason in plain words; the
          // browser's own sentence follows for the directive it names.
          const why = said(e);
          this.pageErr = /eval|Content Security/i.test(why)
            ? this.courierHost + "'s Content Security Policy refuses code sent to the page, so its storage cannot be read from here. The browser said: " + why
            : 'The page did not answer: ' + why;
          return;
        }
        if (n !== asked) return;    // the reader switched tabs while the page was answering
        this.srcHost = inv.host || this.courierHost;
        this.lsErr = inv.lsErr || '';
        this.lsRows = (inv.ls || []).map(r => ({ key: r.key, bytes: r.bytes, size: fmtBytes(r.bytes), owner: null }))
          .sort((a, b) => a.key.localeCompare(b.key));
        this.usage = inv.usage ?? null; this.quota = inv.quota ?? null; this.persisted = inv.persisted ?? null;
        this.dbs = (inv.dbs || []).map(d => ({ ...d, owner: null })).sort((a, b) => a.name.localeCompare(b.name));
        this.dbState = inv.dbState || 'ok';
        this.dbErr = inv.dbErr || '';
        this.$nextTick(() => { this.jump(); this.reveal(); });
      },
    };
  });
});
