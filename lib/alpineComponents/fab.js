// Review asks carried to the stage alongside a page's fileset. The stage's
// Diff lens already renders a fixed panel of general asks; these are the ones
// specific to taking a page somewhere else for a second opinion, so they ride
// the link as its &prompts= commentary rather than living in the stage.
const BRIEF_PROMPTS = [
  { label: 'Reinterpret', ask: 'This is a working page plus the modules it loads. Propose a different concept for it: a reinterpretation, not a refactor. What is this page really for, and what would a better answer to that look like?' },
  { label: 'Focus one piece', ask: 'Pick the single weakest part of this page and go deep on just that. Ignore everything else. Say what is wrong and show a concrete alternative.' },
  { label: 'Fresh eyes', ask: 'You have never seen this codebase. Read this page and tell me what confused you, in the order it confused you.' },
  { label: 'Cut it down', ask: 'What could be removed from this page without losing anything a user relies on? Be specific and name the lines.' },
];

// A small rendering copy is cheaper to reveal than to explain. This is an
// estimate over the live page, its own modules, and known read() payloads; a
// large or unknown closure keeps the explicit Load control.
const TAKE_HTML_AUTO_BYTES = 1024 * 1024;

// ── The typed subject ────────────────────────────────────────────────────
//
// Everything this drawer describes is an OBJECT: a thing with a type,
// properties and verbs. The announcement record (repo, ref, path, route,
// label, type) is its properties; the page's `actions`, `toggles` and
// `menu` contracts are its verbs; the tabs are lenses on it; and the drawer
// is the object's inspector. docs/subjects.csv is the list of object types,
// and a type's page (a renderer for a file, a form for a branch or a
// session, the app for the estate) is where its verbs are declared.
//
// The layer strip's ROLE says where a row sits in the frame stack (app,
// renderer, page). Its TYPE says what the row IS, in the terms of
// docs/subjects.csv: the estate, a repo, a project, a branch, a session, a
// page, a file, data, a fileset. The two are different readings of one walk,
// and captioning a lone unframed layer "page" was the stack word standing in
// for the type word: on the deployed Web Tools app it read as one more file
// being rendered. The registry owns the detect rules and these glyphs;
// routes-manifest.test.mjs holds this literal to its icon column, the way
// ViewRegistry.KIND_VIEW is held to routes-kinds.
const SUBJECT_ICON = {
  estate: 'ph-toolbox', repo: 'ph-git-fork', project: 'ph-folder-notch', branch: 'ph-git-branch',
  session: 'ph-chats', page: 'ph-file-html', file: 'ph-file', data: 'ph-table', fileset: 'ph-files',
  topic: 'ph-hash', 'topic-area': 'ph-squares-four', turn: 'ph-chat-text', inquiry: 'ph-seal-question',
  'user-call': 'ph-scales', probe: 'ph-flask', program: 'ph-compass',
  list: 'ph-list-bullets', 'pin-group': 'ph-push-pin', jot: 'ph-note-pencil', 'repo-group': 'ph-stack',
};
// The ?view= keys whose subject is one repo rather than the estate: the rows
// docs/app-routes.csv files under group=repo, held to that column by the same
// test. Read only where the shell itself is not on the window to ask.
const REPO_VIEWS = ['landing', 'pages', 'atlas', 'config', 'files', 'project'];

// ── The Shortcuts bridge ─────────────────────────────────────────────────
//
// A home-screen web app on iOS gets its OWN storage partition: the token saved
// in Safari is not the token the installed app reads, and the app's own copy
// went missing overnight at least once (reported 2026-09-19). Why it went is
// not settled, and these rows do not depend on settling it. They make
// re-supplying the credential cost a tap and a paste instead of a trip to
// GitHub's token page on a phone, which is worth doing whatever the cause
// turns out to be.
//
// AN ANCHOR, NOT location.href. Handing a custom scheme to the system is a
// navigation a standalone web app does not come back from if iOS declines it,
// and an <a href> tapped by a finger is the form pages/shortcuts.html has used
// since before this file existed. Whether that form reaches Shortcuts FROM A
// HOME-SCREEN APP is the open question these rows were added to answer.
//
// SO THE FIRST ROW FILES ITS OWN ANSWER rather than asking for one. Log-Repo
// puts its input on the clipboard and commits it to shortcuts/log/ in
// web-tools-private, so a tap that reaches Shortcuts is legible from a
// checkout (shortcut-tools: python3 tools/log.py) and a tap that does not is
// legible as silence. The payload carries the browsing context because the log
// cannot learn that any other way, and the standalone/Safari split is the whole
// subject here.
const runShortcut = (name, text) =>
  'shortcuts://run-shortcut?name=' + encodeURIComponent(name)
  + (text == null ? '' : '&input=text&text=' + encodeURIComponent(text));

// The gesture router already on the device: one label in, that label's
// shortcut run on the clipboard, falling back to the back-tap dispatcher when
// the label is unknown (shortcut-tools workflows/route-gesture.json). Adding a
// route is one line in its table, so the web side can name its label now and
// the device side can learn it later. Until it does, this label is unknown and
// the tap raises the back-tap menu, which is a visible answer to the same
// question the bridge row answers silently.
const GESTURE_ROUTER = 'Route-Gesture';
const TOKEN_LABEL    = 'web-token';

// Every element the launcher's own subtree activates by a tap. holdTouch
// cancels touchstart across that subtree to hold a drag inside a sheet-
// presented in-app browser, and a cancelled touchstart takes the compatibility
// click AND an anchor's navigation with it, so anything left out of this
// selector is a control that does nothing on a phone and says nothing about
// why. Named once here because two places have to agree about it: the guard,
// and the test that reads the template back.
const TAPPABLE = 'button, a';

// THE RADIAL'S GEOMETRY, kept out of the component so a node test can hold
// it without a browser (node/test/fab-radial.test.mjs). Angles are screen
// degrees: 0 points right, 90 down.
const radialOffset = (deg, r) => {
  const a = deg * Math.PI / 180;
  return { dx: Math.round(Math.cos(a) * r), dy: Math.round(Math.sin(a) * r) };
};
// How far the launcher must step so every circle (30px, 6px clear of the
// window's edge) fits, given the disc's rect and the circles' offsets from
// its centre. Zero on an axis with room.
const radialFit = (rect, items, w, h, half = 15, gap = 6) => {
  const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
  const xs = items.map(i => i.dx), ys = items.map(i => i.dy);
  const lo = (v, m) => Math.max(0, m - v), hi = (v, m) => Math.min(0, m - v);
  const left = cx + Math.min(...xs) - half, right = cx + Math.max(...xs) + half;
  const top = cy + Math.min(...ys) - half, bottom = cy + Math.max(...ys) + half;
  const dx = Math.round(lo(left, gap) || hi(right, w - gap));
  const dy = Math.round(lo(top, gap) || hi(bottom, h - gap));
  return { dx, dy };
};

// ── A PAGE'S OWN DROP BUTTONS ─────────────────────────────────────────────
// The shape a page declares to add a button beside the launcher's two drop
// ears (Stage and Open here) while a link drag is in flight in the app
// (inquiries/drop-reception-ty6mwn.md in web-tools-private,
// question 4 (C)). One declaration is a plain object:
//
//   { id: 'pin', label: 'Pin to the board', icon: 'ph-push-pin' }
//
//   id     letters, digits, '.', '_' or '-', at most 40; the page's own name
//          for the button, handed back with the drop
//   label  the button's title and aria-label (the ears show no text)
//   icon   a Phosphor class, 'ph-…'; another value gets ph-lightning
//
// A page declares buttons either way, framed in the app or alone:
//   - on any element, as JSON:
//       <div hidden data-drop-button='{"id":"pin","label":"Pin to the board","icon":"ph-push-pin"}'></div>
//   - from a listener for the window event 'web-tools:drop-buttons', pushing
//     declarations onto e.detail.buttons (this is the route for buttons that
//     depend on the page's state).
// The launcher reads them when a link drag starts: its own document's
// directly, and each framed page's by postMessage ('web-tools:drop-buttons?'
// asks, 'web-tools:drop-buttons' answers), which this file answers inside
// any framed page that loads it (wireDropButtonFrame, below). At most four
// join the arc, after the built-ins, the first declaration of an id winning.
//
// A drop on a page's button reaches that page as the window event
// 'web-tools:drop-button', detail { id, uri, text }: the link and the drag's
// plain text. The page receives it the same way framed or alone.
const DROP_BUTTONS_ASK = 'web-tools:drop-buttons?';
const DROP_BUTTONS = 'web-tools:drop-buttons';
const DROP_BUTTON = 'web-tools:drop-button';
const DROP_BUILTIN = ['info', 'go', 'open', 'stage'];
const cleanDropButtons = (list) => {
  const seen = new Set(DROP_BUILTIN);
  return (Array.isArray(list) ? list : []).map(b => ({
    id: String(b?.id ?? '').trim(),
    label: String(b?.label ?? '').trim().slice(0, 80),
    icon: /^ph-[a-z0-9-]+$/.test(String(b?.icon ?? '')) ? b.icon : 'ph-lightning',
  })).filter(b => /^[\w.-]{1,40}$/.test(b.id) && b.label && !seen.has(b.id) && seen.add(b.id));
};
// The declarations a window's own page makes, by both routes.
const dropButtonsIn = (win) => {
  const out = [];
  try {
    win.document.querySelectorAll('[data-drop-button]').forEach(el => {
      try { out.push(JSON.parse(el.getAttribute('data-drop-button'))); } catch (e) { /* a malformed declaration is skipped */ }
    });
  } catch (e) {}
  try {
    const detail = { buttons: [] };
    win.dispatchEvent(new win.CustomEvent(DROP_BUTTONS, { detail }));
    out.push(...detail.buttons);
  } catch (e) {}
  return cleanDropButtons(out);
};
// Inside a framed page: answer the launcher's ask with this page's
// declarations, and hand a drop on one of them to the page as its event. A
// drop is taken only from the window that last asked, at its origin.
const wireDropButtonFrame = (win) => {
  let asker = null;
  try { if (win.top === win || win.__dropButtonsWired) return; } catch (e) { return; }
  win.__dropButtonsWired = true;
  win.addEventListener('message', (e) => {
    const d = e.data;
    if (!d || typeof d !== 'object' || !e.source) return;
    if (d.type === DROP_BUTTONS_ASK) {
      asker = { win: e.source, origin: e.origin };
      const buttons = dropButtonsIn(win);
      if (buttons.length) try { e.source.postMessage({ type: DROP_BUTTONS, buttons }, e.origin === 'null' ? '*' : e.origin); } catch (err) {}
      return;
    }
    if (d.type === DROP_BUTTON && asker && e.source === asker.win && e.origin === asker.origin)
      win.dispatchEvent(new win.CustomEvent(DROP_BUTTON, { detail: { id: String(d.id || ''), uri: String(d.uri || ''), text: String(d.text || '') } }));
  });
};
wireDropButtonFrame(window);
// Each framed window under `win`, nested frames included, cross-origin ones
// too: postMessage needs no access to the frame's document.
const framesUnder = (win, out = []) => {
  try {
    for (let i = 0; i < win.frames.length; i++) { const f = win.frames[i]; out.push(f); framesUnder(f, out); }
  } catch (e) {}
  return out;
};
// Where each declared button came from, by id: { win, origin }. Kept out of
// the component's reactive state, which would wrap a Window in a proxy.
const DROP_SOURCES = new Map();
// The declaration reader and the framed page's half, for node/test.
window.FabDropButtons = { cleanDropButtons, dropButtonsIn, wireDropButtonFrame };

// Registered at once when Alpine is already running (gh-boot loads this file
// after a page's own chain since 2026-09-02, so Alpine may have started), and
// on alpine:init otherwise. A component registered late is fine: gh-boot
// mounts the launcher with initTree after the registration lands.
// THE PAGES LIST'S BODY, one copy for two hosts: the floor panel's New
// page and the app's dock (app/index.html, DOCKS.recent), which mounts it
// against this component's own state so both read one list. Each host
// supplies the scrolling wrapper and its padding. Exposed on the component as
// `pagesBody`.
//
// ONE ROW PER CHANGE, since 2026-12-16: a pull request, open or merged, with
// the pages it changed as pills under it (the owner, 2026-12-16: one PR that
// touched eight views had made eight rows repeating its line). A page is
// something that renders at an address: an app view, a page of this app, or a
// page of another repo's app. Renderables only (the owner, 2026-12-08);
// documentation review lives in Docs. The rows come from the open pull
// requests (the activity cache, as Renders read it) and the pull requests
// merged in the last two weeks (GitHub's search, one query per repo the cache
// covers; _mergedLoad), shaped by kits/recent-renders.js changes(): a page
// changed by two pull requests is a pill under each. A row's first line is
// the change's "What this PR does" from its guide (RecentRenders.summary), or
// a headline citing the PR where the guide has none, beside its state: on
// main with the merge date, or on an open branch with its PR number. Its
// second line is a wrap of pills, one per page, coloured by kind
// (newsPillClass) and named where it is (pageLabel: a view's label, else the
// page's declared title or its repo-relative path, with the repo's short name
// first outside web-tools); a pill opens its page. Every pull request read is
// a row, one with no page and no Walkthrough included. A tap on the row opens
// the change's Walkthrough where its guide carries one, marked with footprints
// and a line saying where it opens and what it shows, else the pull request's
// diff on the branch page (RecentRenders.diffHref), marked "diff".
// The rows fall into the recency bands Renders used (pageBands: today,
// yesterday, this week, earlier). The check on a row, or a
// right-click (or a long press that raises one), marks the change reviewed
// in the New badge's review store (pageReviewed). Narrowed to one session by
// an address (&floor.session=, floorAddress), the list opens on a strip that
// says so, with an "All work" control that clears it.
// One row of the floor's Branches page, a branch `b` from floorSorted: a tap
// renders the page at that branch, as the ref bar's dropdown does. Pending
// and the older list draw the same row.
const FLOOR_BRANCH_ROW = `
                    <li class="min-w-0" data-fab-floor-branch>
                      <button type="button" @click="goToRef(b.name)" :disabled="b.name === viewingRef"
                              :aria-label="'Render this page at ' + b.name"
                              class="flex w-full min-w-0 flex-col gap-0.5 px-2.5 py-2 text-left hover:bg-base-200 disabled:cursor-default"
                              :class="b.name === viewingRef ? 'bg-warning/10' : ''">
                        <span class="flex items-center gap-1.5 min-w-0">
                          <i class="ph ph-git-branch shrink-0 text-sm text-base-content/50"></i>
                          <span class="min-w-0 truncate font-mono text-sm font-semibold" x-text="b.name"></span>
                          <span x-show="b.stranded" class="badge badge-xs badge-warning shrink-0" data-title-tip="Stranded: the Activity view's verdict, work that is not on the default branch and has gone quiet">stranded</span>
                          <span x-show="b.name === viewingRef" class="badge badge-xs badge-outline shrink-0">current</span>
                          <span x-show="b.ago" class="ml-auto shrink-0 text-xs text-base-content/50 whitespace-nowrap" x-text="b.ago" :data-title-tip="b.date"></span>
                        </span>
                        <span class="flex items-center gap-1.5 min-w-0 pl-5 text-xs">
                          <template x-if="b.prRow">
                            <span class="contents">
                              <span class="shrink-0 font-mono" x-text="'#' + b.prRow.number"></span>
                              <span class="badge badge-xs badge-soft shrink-0" :class="b.prRow.cls" x-text="b.prRow.label"></span>
                              <span class="min-w-0 truncate text-base-content/70" x-text="b.prRow.title"></span>
                            </span>
                          </template>
                          <span x-show="!b.prRow" class="text-base-content/50 italic">no pull request</span>
                        </span>
                      </button>
                    </li>
`;
const PAGES_BODY = `
  <!-- THE NEW BADGE (inquiry new-badge-k5o3y2, question 7): the header's
       sparkle counts these rows until each is marked reviewed, here or by a
       right-click on the row. A row's mark is keyed on its last change, so a
       later push or merge shows it again. -->
  <div x-show="pageRows.length" class="flex items-center gap-2 px-1 pb-1 text-sm min-w-0" data-fab-pages-review>
    <i class="ph ph-sparkle text-base shrink-0 text-info"></i>
    <span class="tabular-nums" x-text="pagesUnreviewed.length ? pagesUnreviewed.length + ' not yet reviewed' : 'All reviewed'"></span>
    <i x-show="newsKind" class="ph text-base text-base-content/40" :class="newsKind === 'shared' ? 'ph-cloud-check' : 'ph-browser'"
       :data-title-tip="newsKind === 'shared' ? 'Reviews are saved to the registry, for every device' : 'Reviews are saved in this browser only: no token'"></i>
    <button type="button" x-show="pagesUnreviewed.length > 1" @click="pagesReview(pagesUnreviewed)" :disabled="newsBusy"
            class="btn btn-ghost btn-xs ml-auto shrink-0 text-base-content/75 hover:text-primary" data-fab-pages-review-all>Mark all reviewed</button>
  </div>
  <div x-show="pagesSession" class="flex items-center gap-2 px-1 pb-1 text-sm min-w-0" data-fab-pages-filter>
    <i class="ph ph-funnel text-base shrink-0 text-base-content/60"></i>
    <span class="truncate min-w-0" x-text="pagesFilterLabel" :data-title-tip="pagesSession ? 'claude.ai session ' + pagesSession : ''"></span>
    <button type="button" @click="pagesFilterClear()" class="btn btn-ghost btn-xs gap-1 ml-auto shrink-0" data-fab-pages-filter-clear
            aria-label="Show every session's work" data-title-tip="Show every session's work"><i class="ph ph-x"></i>All work</button>
  </div>
  <div x-show="pagesError" class="text-sm text-base-content/60 px-1 py-2" x-text="pagesError"></div>
  <div x-show="!pagesError &amp;&amp; pagesLoading &amp;&amp; !pageRows.length" class="text-sm text-base-content/50 px-1 py-2"
       x-text="pagesSession ? 'Reading the activity cache and this session\\'s commits…' : 'Reading the activity cache and the merged pull requests…'"></div>
  <div x-show="!pagesError &amp;&amp; !pagesLoading &amp;&amp; pagesAt &amp;&amp; !pageRows.length" class="text-sm text-base-content/50 px-1 py-2"
       x-text="pagesSession ? 'This session has no open or merged pull request yet.' : 'No pull request is open or recently merged.'"></div>
  <div class="flex flex-col gap-2 min-w-0" data-fab-pages-list>
    <template x-for="b in pageBands" :key="b.key">
      <section class="flex flex-col min-w-0" :data-fab-pages-band="b.key">
        <h3 class="flex items-center gap-1.5 px-1 pb-0.5 text-xs font-semibold uppercase tracking-wide text-base-content/60">
          <span x-text="b.label"></span><span class="font-mono tabular-nums" x-text="b.rows.length"></span>
        </h3>
        <ul class="flex flex-col divide-y divide-base-300">
          <template x-for="r in b.rows" :key="r.key">
            <li class="min-w-0" data-fab-page-row :data-key="r.key" :data-state="r.state" :data-kind="r.kind" :data-fab-seen="r.seen ? 'yes' : 'no'"
                :data-fab-reviewed="pageReviewed(r) ? 'yes' : 'no'" :data-items="r.items.length"
                @contextmenu="$event.preventDefault(); pageReviewed(r) || pagesReview([r])">
              <div class="flex items-stretch gap-0.5 min-w-0">
              <div class="flex-1 flex flex-col min-w-0">
              <button type="button" @click="pagesGo(r)" :data-title-tip="pageWhere(r)"
                      class="flex flex-col gap-0.5 rounded px-1 py-1 hover:bg-base-200 min-w-0 text-left cursor-pointer border border-transparent"
                      :class="(recentOpened === r.key ? 'ring-1 ring-primary' : '') + (pageStays(r) ? '' : ' border-dashed !border-base-content/30')"
                      :data-fab-stays="pageStays(r) ? 'yes' : 'no'">
                <span class="flex items-center gap-2 min-w-0 w-full" :class="r.seen ? 'opacity-60' : ''">
                  <span class="min-w-0 flex-1 truncate text-sm text-base-content/90" data-fab-page-headline
                        :data-fab-page-line="r.summary ? 'summary' : r.headline ? 'headline' : 'title'" x-text="pageLabel(r)"></span>
                  <i x-show="!pageStays(r)" class="ph ph-arrow-up-right text-sm shrink-0" data-fab-recent-leaves></i>
                  <i x-show="r.walk &amp;&amp; !walkShapeOf(r)?.stops?.length" class="ph ph-footprints text-sm shrink-0 text-primary" data-fab-page-walk="yes"
                     aria-label="Opens its walkthrough" :data-title-tip="'Opens its walkthrough' + (walkWords(r) ? ': ' + walkWords(r) : '')"></i>
                  <span class="shrink-0 flex items-center gap-1 font-mono text-xs text-base-content/60 whitespace-nowrap" data-fab-page-state
                        :data-title-tip="r.state === 'open' ? 'On an open branch: ' + r.repo + '#' + r.number + ', pushed ' + r.at : 'On main: ' + r.repo + '#' + r.number + ', merged ' + r.at">
                    <i class="ph text-sm" :class="r.state === 'open' ? 'ph-git-pull-request text-primary' : 'ph-git-merge text-success'"></i>
                    <span x-text="r.state === 'open' ? pagePr(r) : pageDate(r.at)"></span>
                  </span>
                </span>
                <span class="flex items-center gap-2 min-w-0 w-full pl-1 text-xs text-base-content/70">
                  <span class="shrink-0 inline-flex items-center gap-0.5 font-medium" :class="pageDestClass(r)" data-fab-page-dest
                        :data-dest="pageDest(r).mark"><i class="ph text-sm" :class="pageDest(r).icon"></i><span x-text="pageDest(r).name"></span></span>
                  <span x-show="!r.walk" class="shrink-0 inline-flex items-center gap-0.5" data-fab-page-diff
                        :data-title-tip="'Opens the diff of ' + pagePr(r) + ' on the branch page'"><i class="ph ph-git-diff text-sm"></i><span>diff</span></span>
                  <template x-if="r.walk &amp;&amp; walkShapeOf(r)">
                    <span class="flex items-center gap-2 min-w-0" data-fab-walk-kinds :aria-label="walkWords(r)">
                      <span class="font-mono tabular-nums" data-fab-walk-steps
                            x-text="walkShapeOf(r).steps + (walkShapeOf(r).steps === 1 ? ' step' : ' steps')"></span>
                      <template x-for="k in walkShapeOf(r).kinds" :key="k.id">
                        <span class="inline-flex items-center gap-0.5 rounded-full bg-base-200 px-1.5 py-px" :data-fab-walk-kind="k.id"
                              :data-title-tip="walkKindWords(k)"><i class="ph text-sm" :class="k.icon"></i><span class="font-mono tabular-nums" x-text="k.n"></span></span>
                      </template>
                    </span>
                  </template>
                </span>
              </button>
              <ul x-show="r.items.length" class="flex flex-wrap gap-1 pl-2 pr-1 pb-1 min-w-0" data-fab-page-items>
                <template x-for="t in r.items" :key="t.key">
                  <li class="min-w-0 max-w-full">
                    <button type="button" @click="pagesGo(t)" :data-title-tip="pageWhere(t)" data-fab-page-pill :data-pill="t.kind" :data-key="t.key"
                            class="max-w-full rounded-full px-2 py-px text-xs font-medium inline-flex items-center gap-1 cursor-pointer border border-transparent"
                            :class="newsPillClass(t) + (recentOpened === t.key ? ' ring-1 ring-primary' : '') + (pageStays(t) ? '' : ' border-dashed !border-base-content/30')"
                            :data-fab-stays="pageStays(t) ? 'yes' : 'no'">
                      <i x-show="t.kind === 'doc'" class="ph text-sm shrink-0" :class="recentIcon(t.path)"></i>
                      <span class="truncate" x-text="pageLabel(t)"></span>
                      <i x-show="!pageStays(t)" class="ph ph-arrow-up-right text-sm shrink-0" data-fab-recent-leaves></i>
                    </button>
                  </li>
                </template>
              </ul>
              </div>
              <button type="button" @click="pageReviewed(r) || pagesReview([r])" :disabled="newsBusy &amp;&amp; !pageReviewed(r)"
                      class="shrink-0 flex items-center justify-center rounded px-1.5 cursor-pointer hover:bg-base-200" data-fab-page-review
                      :class="pageReviewed(r) ? 'text-success/70' : 'text-base-content/40 hover:text-primary'"
                      :aria-pressed="pageReviewed(r) ? 'true' : 'false'"
                      :aria-label="pageReviewed(r) ? 'Reviewed' : 'Mark reviewed'" :data-title-tip="pageReviewed(r) ? 'Reviewed' : 'Mark reviewed'">
                <i class="ph text-base" :class="pageReviewed(r) ? 'ph-fill ph-check-circle' : 'ph-check-circle'"></i>
              </button>
              <button type="button" x-show="walkShapeOf(r) &amp;&amp; walkShapeOf(r).stops &amp;&amp; walkShapeOf(r).stops.length" @click="walkToggle(r)"
                      class="shrink-0 flex flex-col items-center justify-center gap-0.5 rounded px-1.5 hover:bg-base-200 text-base-content/70 cursor-pointer" data-fab-walk-toggle
                      :aria-expanded="walkOpen[r.key] ? 'true' : 'false'"
                      :aria-label="(walkOpen[r.key] ? 'Hide' : 'Show') + ' the walkthrough\\'s stops'" :data-title-tip="(walkOpen[r.key] ? 'Hide' : 'Show') + ' the walkthrough\\'s stops'">
                <i class="ph ph-footprints text-sm text-primary"></i>
                <i class="ph text-sm" :class="walkOpen[r.key] ? 'ph-caret-up' : 'ph-caret-down'"></i>
              </button>
              </div>
              <template x-if="walkOpen[r.key] &amp;&amp; walkShapeOf(r)">
                <ol class="flex flex-wrap gap-1 pl-6 pr-1 pt-0.5 pb-1.5 min-w-0" data-fab-walk-stops>
                  <template x-for="(st, i) in walkShapeOf(r).stops" :key="i">
                    <li class="min-w-0 max-w-full">
                      <button type="button" @click="walkStopGo(r, i)" data-fab-walk-stop :data-stop="st.n"
                              class="max-w-full inline-flex items-center gap-1 rounded-full border border-base-300 bg-base-100 px-2 py-0.5 text-xs hover:bg-base-200 cursor-pointer"
                              :class="walkStopStays(r, i) ? '' : 'border-dashed'"
                              :data-title-tip="walkStopWhere(r, i, st)">
                        <span class="font-mono tabular-nums text-base-content/60" x-text="st.n"></span>
                        <i class="ph text-sm shrink-0" :class="(walkKindOf(st.kind) || {}).icon"></i>
                        <span class="truncate" x-text="st.label"></span>
                        <i x-show="!walkStopStays(r, i)" class="ph ph-arrow-up-right text-sm shrink-0"></i>
                      </button>
                    </li>
                  </template>
                </ol>
              </template>
            </li>
          </template>
        </ul>
      </section>
    </template>
  </div>
`;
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
    <div x-show="floorSearchNote" class="text-sm text-base-content/60 px-1 py-1" x-text="floorSearchNote" data-fab-search-note></div>
    <div x-show="floorSearchBusy &amp;&amp; !floorSearchHits.length" class="text-sm text-base-content/50 px-1 py-2" x-text="floorSearchProgress || (floorSearchBrowsing ? 'Reading the folder…' : 'Searching…')"></div>
    <div x-show="!floorSearchRan &amp;&amp; !floorSearchBusy &amp;&amp; !floorSearchNote" class="text-sm text-base-content/50 px-1 py-2" data-fab-search-hint x-text="floorSearchHint"></div>
    <div x-show="floorSearchRan &amp;&amp; !floorSearchBusy &amp;&amp; !floorSearchHits.length &amp;&amp; !floorSearchNote" class="text-sm text-base-content/50 px-1 py-2" data-fab-search-empty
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
// THE FLOOR PANEL HEADER'S PARTS. A pill is one named view, the one
// showing filled in the header's light color; `extra` is markup after the
// name (a count, a chip) and `attrs` more attributes. A button is one verb,
// an icon. A pill draws 18px tall, 20px on a touch screen, and a button 20 or
// 24px square; each takes taps across the header's full 22px height, and
// across 44px on a touch screen, through an invisible ::before that reaches
// past the 26px band.
const FLOOR_PILL = (tab, label, click, extra = '', attrs = '', face = '') => `
              <button type="button" role="tab" @click="${click}" :aria-selected="bottom === '${tab}' ? 'true' : 'false'" data-floor-key="${tab}" ${attrs}
                      class="relative shrink-0 my-auto px-1.5 pointer-coarse:px-2 rounded-full flex items-center gap-1 font-semibold leading-none whitespace-nowrap cursor-pointer transition-colors before:absolute before:inset-x-0 before:-inset-y-[2px] pointer-coarse:before:-inset-y-3 before:content-['']"
                      :class="${FOOTER_PILL} + (bottom === '${tab}' ? 'bg-blue-50 text-blue-900' : 'bg-blue-50/10 text-blue-100 hover:bg-blue-50/20 hover:text-blue-50') + (floorDock === '${tab}' ? ' ring-1 ring-inset ring-blue-200' : '')">
                ${face || `<span>${label}</span>`}${extra}
              </button>`;
// A tool on the floor panel's footer: an icon button with its name as tip and
// label, marked while its view shows, and a count where `extra` gives one.
// The footer is light (the owner, 2026-12-08: it "doesn't actually need to
// be dark"; the dark header divides the panel from the page), so its tools
// take the theme's base colors, the one showing tinted in primary. A tool
// draws 16px tall, 20px on a touch screen, inside a 20px footer (24px), and
// takes taps across 44px on a touch screen through its ::before.
const FLOOR_TOOL = (tab, icon, label, click, extra = '', attrs = '') => `
            <button type="button" role="tab" @click="${click}" :aria-selected="bottom === '${tab}' ? 'true' : 'false'" aria-label="${label}" data-title-tip="${label}" ${attrs}
                    class="relative shrink-0 h-4 pointer-coarse:h-5 px-1.5 rounded-full flex items-center gap-1 text-xs font-semibold leading-none cursor-pointer transition-colors before:absolute before:-inset-x-0.5 before:-inset-y-[2px] pointer-coarse:before:-inset-y-3 before:content-['']"
                    :class="bottom === '${tab}' ? 'bg-primary/15 text-primary' : 'text-base-content/60 hover:bg-base-content/10 hover:text-base-content'">
              <i class="ph ${icon} text-sm"></i>${extra}
            </button>`;
// The marks some pills carry after their names. The New pill carries only
// its count of waiting headlines, no New-badge review chip (the owner,
// 2026-12-08): a "New" chip on the New pill read as "New New".
const FLOOR_EXTRA = {
  stage: `<span x-show="floorStaged.length" class="font-mono opacity-80 tabular-nums" x-text="floorStaged.length" data-fab-stage-count></span>`,
  console: `<span x-show="errorCount" x-text="errorCount" class="badge badge-error badge-xs tabular-nums"></span><span x-show="consoleLogs.length &amp;&amp; !errorCount" class="font-mono opacity-80 tabular-nums" x-text="consoleLogs.length"></span>`,
  notes: `<span x-show="noteLoaded &amp;&amp; notesList.length" x-text="notesList.length" class="font-mono opacity-80 tabular-nums" data-fab-notes-count></span>`,
  notesAttrs: `:data-title-tip="noteLoaded ? notesList.length + (notesList.length === 1 ? ' note' : ' notes') + ' on this page' : ''" data-fab-bottom-notes`,
};
// THE FAB'S PARTS AS DATA, one copy each: the sidebar's tabs, the floor
// panel's views (its subject track, FLOOR_SUBJECTS) and the tools on the
// footer. The component and the markup below read these, and
// window.FabParts hands their keys, labels and icons to the Map's Overview ›
// Structure chart (alpineComponents/map.js), so the chart draws the FAB from
// this list rather than a second one.
const FAB_SIDEBAR_TABS = [
  { key: 'render',  label: 'Render',  icon: 'ph-monitor-play',     on: 'openRender' },
  { key: 'inspect', label: 'Inspect', icon: 'ph-magnifying-glass', on: 'openInspect' },
  { key: 'traffic', label: 'Traffic', icon: 'ph-arrows-down-up',   on: 'refreshTraffic' },
  { key: 'text',    label: 'Text',    icon: 'ph-text-aa',          on: 'textScan' },
];
// THE PAGE PILL (the owner, 2026-12-14, sketch A "The identifier as the
// first pill", without its icon or count): the one view about the page in
// view leads the strip, and its face is that page's identifier (pageIdent),
// so it reads apart from the views about the whole estate. Narrow, it shows
// the identifier's last segment. It is where the panel opens when nothing
// names a view (FLOOR_HOME). Its key stays `branches`, the page it opens
// (?floor=branches, ?floor=page, a remembered floor). `label` names it where
// no page is in view: the dock's header before a read, and the Map's
// Structure chart.
// A HOSTED APP's pill leads with that app's mark (the owner, 2026-12-16:
// "the budget lens icon follows by the relative path"): the framed page's own
// icon as toss-render announces it, else the glyph its manifest declares.
// Templates, so a page in the Web Tools app itself draws no icon element.
const FLOOR_PAGE_FACE = `<template x-if="pageIdent.img"><img :src="pageIdent.img" alt="" class="size-3.5 shrink-0 rounded-sm" data-fab-page-ident-mark></template><template x-if="!pageIdent.img && pageIdent.icon"><i class="ph shrink-0" :class="pageIdent.icon" data-fab-page-ident-mark></i></template><span class="max-sm:hidden min-w-0 max-w-80 truncate" x-text="pageIdent.full" data-fab-page-ident></span><span class="sm:hidden min-w-0 max-w-[40vw] truncate" x-text="pageIdent.short" data-fab-page-ident-short></span>`;
// The identifier the page pill shows, from what the fab knows of the view:
// an app route's label and the tab selected in its first strip (Map ›
// Overview), a hosted app's own route (below), a toss's repo and path, or a
// page's file name. `short` is the last segment, the narrow screen's face;
// `tip` the hover name; `img` and `icon` a hosted app's mark.
//
// A HOSTED APP (?app=, the app view framing another repo's page) is named by
// its own route, not by the file that serves it: the values of the params the
// page keeps in the app address's fragment, in order (#view=submittal&tab=
// overview reads submittal › overview), as a Web Tools route reads Map ›
// Overview. At the app's front, with no route, its declared label stands.
// The file, with the route as its query, stays in the tip.
const floorPageIdent = ({ route = '', tab = '', viaToss = false, repo = '', path = '', hosted = null } = {}) => {
  const tail = (p) => String(p || '').split('/').filter(Boolean).pop() || '';
  if (hosted) {
    let segs = [];
    try { segs = [...new URLSearchParams(String(hosted.route || '').replace(/^[?#]/, '')).values()].map(v => v.trim()).filter(Boolean); } catch (e) {}
    const name = hosted.label || tail(hosted.file) || 'This app';
    const full = segs.length ? segs.join(' › ') : name;
    const short = segs.length ? segs[segs.length - 1] : name;
    const q = String(hosted.route || '').replace(/^[?#]/, '');
    const where = (hosted.file || name) + (q ? '?' + q : '');
    return { full, short, tip: (hosted.label ? hosted.label + ', ' : '') + where + ': its branches and this load',
             img: hosted.img || '', icon: hosted.img ? '' : (hosted.icon || 'ph-app-window') };
  }
  let full = '', short = '';
  if (viaToss && path) { full = (repo ? repo + ':' : '') + path; short = tail(path); }
  else if (route) { full = tab && tab !== route ? route + ' › ' + tab : route; short = tab || route; }
  else if (path) full = short = tail(path);
  if (!full) return { full: 'This page', short: 'This page', tip: 'This page: its branches and this load', img: '', icon: '' };
  return { full, short, tip: full + ': its branches and this load', img: '', icon: '' };
};
// WHERE A FILE OPENS FROM THE FLOOR PANEL, by its kind (inquiry
// floor-consolidation-i43015, question 3). One table for every floor list
// that opens a repository file above it: New, Search, Files and Stage. The
// kinds are the shared viewer's (viewer.js KIND, the rows of
// docs/routes-kinds.csv), read here from the extension alone, since a list
// row has no content yet; a JSON file is a table or a tree by its content,
// which the viewer settles once it opens. `home` is the surface:
//   render  the page itself, rendered in the page area above (toss-render
//           #gh=, or the app that frames it, by the repo's `showing`)
//   docs    the Docs view, where its list holds the file (the held reader
//           for one a documentation call holds); else as `file`
//   file    the app's file view at the file's branch, the shared viewer in
//           the kind's resting view (`view`, viewer.js KIND_VIEW)
// The last row has no extensions and takes every file the others do not:
// text and code read as highlighted source, and a binary the viewer has no
// module for (an archive, a font, media) as its raw note.
// node/test/fab-search-page.test.mjs holds the kinds and views to viewer.js.
const FLOOR_HOMES = [
  { kind: 'page',         ext: ['html', 'htm'],        home: 'render', view: '',        label: 'page' },
  { kind: 'markdown',     ext: ['md', 'markdown'],     home: 'docs',   view: 'preview', label: 'doc' },
  { kind: 'delimited',    ext: ['csv', 'tsv'],         home: 'file',   view: 'table',   label: 'table' },
  { kind: 'records',      ext: ['json'],               home: 'file',   view: 'table or tree', label: 'data' },
  { kind: 'image',        ext: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'bmp', 'ico', 'svg'], home: 'file', view: 'image', label: 'image' },
  { kind: 'pdf',          ext: ['pdf'],                home: 'file',   view: 'pdf',     label: 'pdf' },
  { kind: 'workbook',     ext: ['xlsx', 'xlsm'],       home: 'file',   view: 'sheet',   label: 'sheet' },
  { kind: 'document',     ext: ['docx'],               home: 'file',   view: 'page',    label: 'doc' },
  { kind: 'presentation', ext: ['pptx'],               home: 'file',   view: 'slides',  label: 'slides' },
  { kind: 'code',         ext: [],                     home: 'file',   view: 'code',    label: '' },
];
const floorHomeOf = (path) => {
  const name = String(path || '').split('/').pop(), dot = name.lastIndexOf('.');
  const ext = dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
  return FLOOR_HOMES.find(h => h.ext.includes(ext)) || FLOOR_HOMES[FLOOR_HOMES.length - 1];
};
const FLOOR_VIEWS = [
  { key: 'branches', label: 'Page', click: "openFloor('branches')", extra: '', attrs: ':data-title-tip="pageIdent.tip" data-fab-bottom-branches', face: FLOOR_PAGE_FACE },
  { key: 'new',      label: 'New',      click: "openFloor('new')",      extra: '',                   attrs: 'data-fab-bottom-new' },
  { key: 'search',   label: 'Files',    click: "openFloor('search')",   extra: '',                   attrs: 'data-fab-bottom-search data-fab-bottom-files' },
  { key: 'threads',  label: 'Threads',  click: "openFloor('threads')",  extra: '',                   attrs: 'data-fab-bottom-threads' },
  { key: 'matters',  label: 'Matters',  click: "openFloor('matters')",  extra: '',                   attrs: 'data-fab-bottom-matters' },
  { key: 'standing', label: 'Standing', click: "openFloor('standing')", extra: '',                   attrs: 'data-fab-bottom-standing' },
  { key: 'finds',    label: 'Finds',    click: "openFloor('finds')",    extra: '',                   attrs: 'data-fab-bottom-finds' },
  { key: 'questions', label: 'Questions', click: "openFloor('questions')", extra: '',                attrs: 'data-fab-bottom-questions' },
  { key: 'stage',    label: 'Stage',    click: "openFloor('stage')",    extra: FLOOR_EXTRA.stage,    attrs: 'data-fab-bottom-stage' },
  { key: 'traffic',  label: 'Traffic',  click: "openFloor('traffic')",  extra: '',                   attrs: 'data-fab-bottom-traffic' },
];
// THE FLOOR TABS' ANATOMY (inquiry ui-anatomy-25hs9f): for each FLOOR_VIEWS
// tab, the template that draws it, the UI codebook Body pattern it is closest
// to (data/ui-units/codes.csv) and how it departs from that pattern, the
// methods that load its data, and its parts (the codebook's part names), each
// with the fields it shows. A field's binding is where its value comes `from`:
//   file      repo:path, and the JSON key path read in it (`key`)
//   endpoint  a GitHub API call, and what is read from its answer
//   browser   what the browser holds: the page in view, its store, its
//             ledgers, localStorage or IndexedDB
//   derived   computed from another value, named in `from`
// A field's `note` says what the drawing should add; a file source that does
// not exist yet is allowed only with a note saying when it will.
// node/build/floor-anatomy.mjs derives docs/floor-anatomy.csv from this
// literal at commit, and the Map's Anatomy tab draws it. Keep it a plain
// literal (strings, arrays, objects) ending on the marked line.
// node/test/floor-anatomy.test.mjs fails when a tab here or in FLOOR_VIEWS
// lacks its pair, a source path does not exist, or a loader named here reads
// a path literal its tab does not declare: edit this beside the tab.
const FLOOR_ANATOMY = {
  new: {
    template: 'PAGES_BODY', pattern: 'list',
    departs: 'Items are grouped into day bands; an item is one pull request with a pill per page it changed, and expands its walkthrough stops in place.',
    loaders: ['loadRecent', '_recentActivity', '_recentEnrich', '_mergedSearch', '_prFiles', '_routeManifest', '_hubPageTitles', '_repoPageTitles', '_walkShapesFill', 'loadNews', '_sessionLoad'],
    parts: [
      { part: 'Item group', fields: [
        { field: 'day band', kind: 'derived', from: 'the row\'s time, as a local day' },
      ] },
      { part: 'Item', fields: [
        { field: 'open pull request pages', kind: 'file', from: 'mehrlander/web-tools-private:state/activity.json', key: 'repos.{repo}.openPRs[].{number,title,head,updatedAt,pages,body}' },
        { field: 'open pull request files', kind: 'endpoint', from: 'GET /repos/{owner}/{repo}/pulls/{number}/files', key: '[].filename' },
        { field: 'merged pull requests', kind: 'endpoint', from: 'GET /search/issues (is:pr is:merged)', key: 'items[].{number,title,pull_request.merged_at,body}' },
        { field: 'merged pull request files', kind: 'endpoint', from: 'GET /repos/{owner}/{repo}/pulls/{number}/files', key: '[].filename' },
        { field: 'view a file draws', kind: 'file', from: 'mehrlander/web-tools:docs/app-routes.csv', key: 'files; tabs' },
        { field: 'session filter', kind: 'endpoint', from: 'GET /search/commits (Claude-Session trailer)', key: 'items[].{repository.full_name,sha}' },
      ] },
      { part: 'Title', fields: [
        { field: 'page title (this repo)', kind: 'file', from: 'mehrlander/web-tools:pages/pages.csv', key: 'title by href' },
        { field: 'page title (another repo)', kind: 'file', from: '{owner}/{repo}:.web-tools.json', key: 'pages[].title' },
        { field: 'view label', kind: 'file', from: 'mehrlander/web-tools:docs/app-routes.csv', key: 'label' },
        { field: 'view group label', kind: 'file', from: 'mehrlander/web-tools:docs/vocabularies.csv', key: 'app-routes rows, through routeActivity.manifest' },
      ] },
      { part: 'Meta', fields: [
        { field: 'pull request number', kind: 'derived', from: 'openPRs[].number' },
        { field: 'merge date', kind: 'derived', from: 'pull_request.merged_at' },
        { field: 'repo tint', kind: 'file', from: '{owner}/{repo}:.web-tools.json', key: 'tone' },
        { field: 'walkthrough mark', kind: 'derived', from: 'the PR body\'s Walkthrough link' },
        { field: 'walkthrough step count', kind: 'file', from: 'mehrlander/web-tools-private:looks/{YYYY}/{MM}/{id}.json', key: 'steps[]' },
        { field: 'seen (dimmed)', kind: 'browser', from: 'localStorage wt:recentSeen' },
      ] },
      { part: 'Summary', fields: [
        { field: 'guide line', kind: 'derived', from: 'the PR body\'s "What this PR does" line' },
        { field: 'headline', kind: 'file', from: 'mehrlander/web-tools-private:progress/headlines/{YYYY-Www}.json', key: 'headlines[].{line,prs}' },
      ] },
      { part: 'Body', fields: [
        { field: 'walkthrough stops', kind: 'file', from: 'mehrlander/web-tools-private:looks/{YYYY}/{MM}/{id}.json', key: 'steps[]' },
      ] },
    ],
  },
  search: {
    template: 'SEARCH_BODY', pattern: 'list',
    departs: 'A fixed head (group select, search box, repo, branch and folder crumb) over the list, the one part that scrolls; with the box empty the list is the scope\'s folder, typed it is the search\'s hits, and a row opens in the page area above.',
    loaders: ['floorSearchRun', '_fsBrowse'],
    parts: [
      { part: 'List', fields: [
        { field: 'hit count', kind: 'derived', from: 'the hits' },
        { field: 'folder', kind: 'browser', from: 'the repository and branch the page shows, or the ones chosen here' },
        { field: 'folders and files', kind: 'endpoint', from: 'GitHub git/trees for the repository at its branch, read live (EstateSearch.level)' },
      ] },
      { part: 'Item', fields: [
        { field: 'name hits', kind: 'file', from: 'mehrlander/web-tools-private:state/files.json', key: 'repos.{repo}.dirs.{dir}[]' },
        { field: 'content hits', kind: 'file', from: 'mehrlander/web-tools-private:state/content-index.json', key: 'repos.{repo}.shards[]' },
        { field: 'repositories searched', kind: 'browser', from: 'the app\'s estate repositories' },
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
  },
  branches: {
    template: 'inline', pattern: 'list',
    departs: 'Three lists under headings (Pending, Recently landed, older branches collapsed) with two item shapes, rather than one list in groups.',
    loaders: ['loadFloorBranches', '_loadPageBranches', '_floorTouchRead', '_floorActRead', '_floorLandedRead', '_mergedLoad'],
    parts: [
      { part: 'List', fields: [
        { field: 'page in view', kind: 'browser', from: 'repo:path of the page' },
        { field: 'older branch count', kind: 'derived', from: 'the older branches' },
      ] },
      { part: 'Item', fields: [
        { field: 'branches holding the page', kind: 'endpoint', from: 'POST /graphql (BranchesForPath)', key: 'repository.refs.nodes[].{name,committedDate,file(path).oid}' },
        { field: 'touches the page', kind: 'endpoint', from: 'GET /repos/{owner}/{repo}/compare/{base}...{branch}', key: 'files[].filename' },
        { field: 'landed pull requests', kind: 'endpoint', from: 'GET /search/issues (is:pr is:merged)', key: 'items[]' },
      ] },
      { part: 'Title', fields: [
        { field: 'branch name', kind: 'endpoint', from: 'POST /graphql (BranchesForPath)', key: 'refs.nodes[].name' },
        { field: 'landed pull request number', kind: 'endpoint', from: 'GET /search/issues (is:pr is:merged)', key: 'items[].number' },
      ] },
      { part: 'Meta', fields: [
        { field: 'stranded badge', kind: 'file', from: 'mehrlander/web-tools-private:state/activity.json', key: 'repos.{repo}.scan.branches[].group' },
        { field: 'current badge', kind: 'browser', from: 'the ref in view' },
        { field: 'age', kind: 'derived', from: 'committedDate' },
        { field: 'pull request number', kind: 'endpoint', from: 'GET /repos/{owner}/{repo}/pulls?state=open', key: '[].number' },
        { field: 'pull request state', kind: 'file', from: 'mehrlander/web-tools-private:state/activity.json', key: 'repos.{repo}.branchPRs[].{state,draft}' },
        { field: 'merge date', kind: 'endpoint', from: 'GET /search/issues (is:pr is:merged)', key: 'items[].pull_request.merged_at' },
      ] },
      { part: 'Summary', fields: [
        { field: 'pull request title', kind: 'endpoint', from: 'GET /repos/{owner}/{repo}/pulls?state=open', key: '[].title' },
        { field: 'landed guide line', kind: 'endpoint', from: 'GET /search/issues (is:pr is:merged)', key: 'items[].body, else title' },
      ] },
      { part: 'Links', fields: [
        { field: 'walkthrough', kind: 'endpoint', from: 'GET /search/issues (is:pr is:merged)', key: 'items[].body Walkthrough link' },
      ] },
    ],
  },
  threads: {
    template: 'inline', pattern: 'list',
    departs: 'Two columns at wide container widths. Reads the workthreads list when the background branch has one, else the open inquiry records.',
    loaders: ['loadFloorThreads'],
    parts: [
      { part: 'Item', fields: [
        { field: 'workthreads', kind: 'file', from: 'mehrlander/web-tools-private:sessions/workthreads/current.json', key: 'workthreads[], on the background branch' },
        { field: 'open inquiry records (no workthreads list)', kind: 'endpoint', from: 'GET /repos/mehrlander/web-tools-private/git/trees/main:inquiries', key: 'tree[] .md blobs' },
      ] },
      { part: 'Title', fields: [
        { field: 'title', kind: 'file', from: 'mehrlander/web-tools-private:sessions/workthreads/current.json', key: 'workthreads[].title' },
        { field: 'title (no workthreads list)', kind: 'file', from: 'mehrlander/web-tools-private:inquiries/{id}.md', key: 'front matter title' },
        { field: 'link', kind: 'file', from: 'mehrlander/web-tools-private:sessions/workthreads/current.json', key: 'workthreads[].inquiries[0], else prs[0].url' },
      ] },
      { part: 'Meta', fields: [
        { field: 'state', kind: 'file', from: 'mehrlander/web-tools-private:sessions/workthreads/current.json', key: 'workthreads[].state' },
        { field: 'age of last activity', kind: 'file', from: 'mehrlander/web-tools-private:sessions/workthreads/current.json', key: 'workthreads[].last_activity' },
        { field: 'who it waits on', kind: 'file', from: 'mehrlander/web-tools-private:sessions/workthreads/current.json', key: 'workthreads[].{waits_on,waiting}' },
        { field: 'milestone count', kind: 'file', from: 'mehrlander/web-tools-private:sessions/workthreads/current.json', key: 'workthreads[].milestones[]' },
        { field: 'pull requests', kind: 'file', from: 'mehrlander/web-tools-private:sessions/workthreads/current.json', key: 'workthreads[].prs[].{ref,url,merged}' },
        { field: 'program (no workthreads list)', kind: 'file', from: 'mehrlander/web-tools-private:inquiries/{id}.md', key: 'front matter program' },
        { field: 'age of last progress (no workthreads list)', kind: 'file', from: 'mehrlander/web-tools-private:inquiries/{id}.md', key: 'Progress log, last entry\'s date' },
      ] },
      { part: 'Summary', fields: [
        { field: 'next step', kind: 'file', from: 'mehrlander/web-tools-private:sessions/workthreads/current.json', key: 'workthreads[].next' },
        { field: 'next step (no workthreads list)', kind: 'file', from: 'mehrlander/web-tools-private:inquiries/{id}.md', key: 'Progress log, last entry\'s Next: clause' },
      ] },
    ],
  },

  matters: {
    template: 'inline', pattern: 'list',
    departs: 'Its own component file (floor-matters.js, loaded on first show), so the tab keeps its rows and its read apart from the panel; each row opens the matter\'s page, with its group in the Docs view beside.',
    loaders: ['loadMatters'],
    parts: [
      { part: 'Item', fields: [
        { field: 'open matters', kind: 'file', from: 'mehrlander/web-tools-private:matters/{id}.json', key: 'status open (kits/matters.js list)' },
      ] },
      { part: 'Title', fields: [
        { field: 'why', kind: 'file', from: 'mehrlander/web-tools-private:matters/{id}.json', key: 'why' },
      ] },
      { part: 'Meta', fields: [
        { field: 'title', kind: 'file', from: 'mehrlander/web-tools-private:matters/{id}.json', key: 'title' },
        { field: 'drafted', kind: 'file', from: 'mehrlander/web-tools-private:matters/{id}.json', key: 'drafted' },
        { field: 'docs and edits', kind: 'derived', from: 'releases[] and their edits[]' },
        { field: 'age', kind: 'file', from: 'mehrlander/web-tools-private:matters/{id}.json', key: 'updated' },
      ] },
      { part: 'Links', fields: [
        { field: 'matter page', kind: 'derived', from: 'Matters.page (kits/matters.js)' },
        { field: 'Docs view group', kind: 'derived', from: 'Matters.href (kits/matters.js)' },
      ] },
    ],
  },
  standing: {
    template: 'FLOOR_STANDING', pattern: 'list',
    departs: 'No heading or count: the list scrolls inside the page, in two columns from @2xl.',
    loaders: ['loadStanding'],
    parts: [
      { part: 'Item', fields: [
        { field: 'standing sessions', kind: 'file', from: 'mehrlander/web-tools-private:state/sessions.json', key: 'rows[].spawned[] tagged program-session' },
      ] },
      { part: 'Title', fields: [
        { field: 'seat name', kind: 'file', from: 'mehrlander/web-tools-private:state/sessions.json', key: 'rows[].spawned[][1], after the emoji' },
      ] },
      { part: 'Meta', fields: [
        { field: 'seat emoji', kind: 'file', from: 'mehrlander/web-tools-private:state/sessions.json', key: 'rows[].spawned[][1], first token' },
        { field: 'closing state glyph and lead', kind: 'file', from: 'mehrlander/web-tools-private:sessions/topics/{YYYY}/{MM}/{day}-{short}.json', key: 'agenda[].state.{name,glyph}, on the background branch' },
        { field: 'age of last stop', kind: 'file', from: 'mehrlander/web-tools-private:state/sessions.json', key: 'rows[].ended, else started' },
      ] },
      { part: 'Summary', fields: [
        { field: 'closing line', kind: 'file', from: 'mehrlander/web-tools-private:sessions/topics/{YYYY}/{MM}/{day}-{short}.json', key: 'agenda[].state.line, on the background branch' },
      ] },
      { part: 'Links', fields: [
        { field: 'open pull requests', kind: 'file', from: 'mehrlander/web-tools-private:state/activity.json', key: 'repos.{repo}.openPRs[].{head,title,number}' },
        { field: 'session page', kind: 'derived', from: 'rows[].id' },
      ] },
    ],
  },
  finds: {
    template: 'inline', pattern: 'list',
    departs: 'Two columns, and an item\'s full view opens as a panel-tip over the list rather than a detail beside it.',
    loaders: ['loadFloorFinds', '_findSeats', '_findPrState', '_findInquiryState'],
    parts: [
      { part: 'Item', fields: [
        { field: 'finds', kind: 'file', from: 'mehrlander/web-tools-private:lists/finds.json', key: 'items[], newest by created_at' },
      ] },
      { part: 'Title', fields: [
        { field: 'cue', kind: 'file', from: 'mehrlander/web-tools-private:lists/finds.json', key: 'items[].cue, else text' },
      ] },
      { part: 'Meta', fields: [
        { field: 'age', kind: 'file', from: 'mehrlander/web-tools-private:lists/finds.json', key: 'items[].created_at' },
        { field: 'asked-in session emoji', kind: 'file', from: 'mehrlander/web-tools-private:state/sessions.json', key: 'rows[].spawned[], matched to items[].session' },
        { field: 'marks per kind of hit', kind: 'file', from: 'mehrlander/web-tools-private:lists/finds.json', key: 'items[].hits[].kind, counted' },
        { field: 'status word', kind: 'file', from: 'mehrlander/web-tools-private:lists/finds.json', key: 'items[].found' },
      ] },
      { part: 'Links', fields: [
        { field: 'hit rows', kind: 'file', from: 'mehrlander/web-tools-private:lists/finds.json', key: 'items[].hits[].{kind,url,title}' },
        { field: 'more hits', kind: 'derived', from: 'the hits beyond HIT_CAP' },
      ] },
      { part: 'Detail', fields: [
        { field: 'ask', kind: 'file', from: 'mehrlander/web-tools-private:lists/finds.json', key: 'items[].ask' },
        { field: 'pull request state', kind: 'endpoint', from: 'GET /repos/{owner}/{repo}/pulls/{number}', key: 'merged_at, state, draft' },
        { field: 'inquiry state', kind: 'file', from: 'mehrlander/web-tools-private:inquiries/{id}.md', key: 'front matter status' },
      ] },
    ],
  },
  questions: {
    template: 'inline', pattern: 'list',
    departs: 'One row per group of repeated questions, with the panel-tip Finds uses for the full view.',
    loaders: ['loadFloorQuestions', '_findSeats'],
    parts: [
      { part: 'Item', fields: [
        { field: 'questions', kind: 'file', from: 'mehrlander/web-tools-private:lists/questions.json', key: 'items[], grouped by repeat' },
      ] },
      { part: 'Title', fields: [
        { field: 'cue', kind: 'file', from: 'mehrlander/web-tools-private:lists/questions.json', key: 'items[].cue, else text' },
      ] },
      { part: 'Meta', fields: [
        { field: 'age', kind: 'file', from: 'mehrlander/web-tools-private:lists/questions.json', key: 'items[].created_at' },
        { field: 'session emoji', kind: 'file', from: 'mehrlander/web-tools-private:state/sessions.json', key: 'rows[].spawned[], matched to items[].session' },
        { field: 'askings per session', kind: 'derived', from: 'the repeat group' },
      ] },
      { part: 'Links', fields: [
        { field: 'turn page', kind: 'file', from: 'mehrlander/web-tools-private:lists/questions.json', key: 'items[].hits[] of kind page' },
      ] },
      { part: 'Detail', fields: [
        { field: 'each asking', kind: 'file', from: 'mehrlander/web-tools-private:lists/questions.json', key: 'items[].{text,created_at}' },
      ] },
    ],
  },
  stage: {
    template: 'inline', pattern: 'list-detail',
    departs: 'One card per repo@ref, the preview toggled in place, and a drop reception card and a button bar above the list.',
    loaders: ['_stageRead'],
    parts: [
      { part: 'Item group', fields: [
        { field: 'repo@ref', kind: 'derived', from: 'the staged items' },
        { field: 'count', kind: 'derived', from: 'the staged items' },
      ] },
      { part: 'Item', fields: [
        { field: 'staged files', kind: 'browser', from: 'the browser store\'s stage' },
      ] },
      { part: 'Title', fields: [
        { field: 'path or name', kind: 'browser', from: 'the browser store\'s stage' },
      ] },
      { part: 'Meta', fields: [
        { field: 'size', kind: 'browser', from: 'the browser store\'s stage' },
        { field: 'has a note', kind: 'derived', from: 'another staged item\'s noteFor' },
      ] },
      { part: 'Links', fields: [
        { field: 'GitHub', kind: 'derived', from: 'repo, ref and path' },
      ] },
      { part: 'Detail', fields: [
        { field: 'preview', kind: 'endpoint', from: 'GET /repos/{owner}/{repo}/contents/{path}?ref={ref}', key: 'content' },
      ] },
    ],
  },
  traffic: {
    template: 'inline', pattern: 'list-detail',
    departs: 'Four dense diagnostic pills (Now, History, Live, Routes): Live carries list-detail for jobs and calls, Now pairs the rate counter with 1h callers, History pairs the 7-day lane and callers with stored logs and tripwires, and Routes lists navigation stops.',
    loaders: ['_floorTrafficLoad'],
    parts: [
      { part: 'List', fields: [
        { field: 'calls per bin', kind: 'browser', from: 'this browser\'s traffic log (kits/traffic-log.js)' },
        { field: 'GitHub calls per minute', kind: 'browser', from: 'this browser\'s traffic log (kits/traffic-log.js)' },
        { field: 'stored logs', kind: 'file', from: 'mehrlander/web-tools-private:logs/traffic-store/{from}--{to}-{browser}.json', note: 'written on a first store; absent on main until then' },
        { field: 'route history', kind: 'browser', from: 'localStorage wt:navHistory (app shell)' },
      ] },
      { part: 'Item', fields: [
        { field: 'jobs', kind: 'browser', from: 'window.__jobs (gh-boot.js)' },
        { field: 'armed timers', kind: 'browser', from: 'window.__jobArmed (gh-boot.js)' },
      ] },
      { part: 'Detail', fields: [
        { field: 'calls of the picked job', kind: 'browser', from: 'window.__traffic (gh-boot.js)' },
      ] },
    ],
  },
}; // FLOOR_ANATOMY end
// THE FLOOR TABS IN FILES OF THEIR OWN (Code program, 2026-12-16; the
// owner's go-ahead: "Go ahead"). A tab named here keeps its markup, state
// and methods in `file`, an Alpine component (`data`) that registers itself
// and sets window.__floorParts[key]. The panel keeps the tab's page box on
// the track (FLOOR_PART_PAGE) and, the first time the tab is shown, loads
// the file (_floorPartLoad) and mounts the component in the box by x-if,
// its markup (the component's `template`) seated by x-html, which walks what
// it seats where an init() that sets innerHTML in an x-if clone is not. The
// component's methods run in the panel's scope, which Alpine merges in, and
// a component that the panel's ring and spinner serve hands them a handle
// (floorPartHandle): `refresh(auto)` for a tap of the ring or the clock's
// tick, and `busy()` for the spinner. The app's pre-build carries each file,
// since its path is a literal here; it still runs only on first show.
const FLOOR_PARTS = {
  matters: { file: 'alpineComponents/floor-matters.js', data: 'floorMattersTab' },
  questions: { file: 'alpineComponents/floor-questions.js', data: 'floorQuestionsTab' },
};
// The page box for a FLOOR_PARTS tab: its slide on the track, a line while
// its file loads, and the component once it has.
const FLOOR_PART_PAGE = (key, cls, attrs = '') => `
              <div :aria-hidden="bottom === '${key}' ? 'false' : 'true'" data-fab-floor-page="${key}" data-slide x-effect="if (bottom === '${key}') _floorPartLoad('${key}')"
                   class="${cls}" ${attrs}>
                <div x-show="!floorPartReady.${key} &amp;&amp; (bottom === '${key}' || floorPartError.${key})" class="flex items-center gap-2 px-1 py-2 text-sm text-base-content/50" data-fab-floor-part-loading>
                  <span x-show="!floorPartError.${key}" class="loading loading-spinner loading-xs"></span>
                  <span x-text="floorPartError.${key} || 'Loading…'"></span>
                </div>
                <template x-if="floorPartReady.${key}"><div class="contents" x-data="${FLOOR_PARTS[key].data}" data-fab-floor-part="${key}"><div class="contents" x-html="template"></div></div></template>
              </div>`;
const FLOOR_TOOLS = [
  { key: 'console', label: 'Console', icon: 'ph-terminal-window', click: "openFloor('console')", extra: FLOOR_EXTRA.console, attrs: 'data-fab-bottom-console' },
  { key: 'probe',   label: 'Probe',   icon: 'ph-pulse',           click: 'openProbe()',          extra: '',                  attrs: 'data-fab-bottom-probe' },
  { key: 'notes',   label: 'Notes',   icon: 'ph-note-pencil',     click: 'openNotes()',          extra: FLOOR_EXTRA.notes,   attrs: FLOOR_EXTRA.notesAttrs },
  { key: 'peek',    label: 'Peek',    icon: 'ph-crosshair',       click: "peekHosted ? (bottom = 'peek') : openPeek()", extra: '', attrs: 'data-fab-bottom-peek' },
];
// THE STANDING FOOTER (inquiry floor-footer-xquzyv, 2026-12-09). Put away,
// the floor panel keeps its header in view along the foot of the window, so
// every view has a footer: a tap on its bare ground, or a drag up, opens the
// panel. FOOTER_ON is the default, and ?footer=0 on the page's address hides
// the footer for that load (fabFooterOn). FOOTER_TOOLS are the panel
// footer's tools the put-away header carries at its right, in this order.
// The closed panel stands lifted by the header's height and the safe area,
// and the page is padded by as much (_footerPad), so no row sits under it.
const FOOTER_ON = true;
const FOOTER_TOOLS = ['console', 'notes'];
const FOOTER_LIFT = 'translate-y-[calc(100%-1.625rem-env(safe-area-inset-bottom))] pointer-coarse:translate-y-[calc(100%-1.875rem-env(safe-area-inset-bottom))]';
const FOOTER_CLEAR = 'bottom-[calc(1.625rem+env(safe-area-inset-bottom))] pointer-coarse:bottom-[calc(1.875rem+env(safe-area-inset-bottom))]';
// THE FLOOR BOX's place: 12px above the standing footer, or above the
// window's bottom edge where no footer stands. 56px tall (h-14). The app lays
// the dock pads out above it from the same numbers (app/index.html,
// FLOOR_BOX).
const FLOOR_BOX_LIFT = 'bottom-[calc(1.625rem+env(safe-area-inset-bottom)+0.75rem)] pointer-coarse:bottom-[calc(1.875rem+env(safe-area-inset-bottom)+0.75rem)]';
// The put-away header's tools: FLOOR_TOOLS' rows in FOOTER_TOOLS' order, as
// buttons in the header's colors. Put away, the header stands 4px taller than
// the open panel's (26px, 30px on a touch screen) and its text is a step
// larger (the owner, 2026-12-10: "a little more height and the font size a
// touch bigger"): the header's :class and FOOTER_PILL carry the two sizes.
const FOOTER_TOOL_BTNS = FOOTER_TOOLS.map(k => FLOOR_TOOLS.find(t => t.key === k)).filter(Boolean).map(t => '\n' +
  '              <button type="button" x-show="!bottom" @click="' + t.click + '" data-fab-footer-tool="' + t.key + '" aria-label="' + t.label + '" data-title-tip="' + t.label + '"\n' +
  '                      class="relative shrink-0 h-6 pointer-coarse:h-7 px-1 flex items-center gap-0.5 rounded-full text-sm font-semibold leading-none cursor-pointer text-blue-100 hover:bg-blue-50/15 hover:text-blue-50 before:absolute before:-inset-px pointer-coarse:before:-inset-2.5 before:content-[\'\']">\n' +
  '                <i class="ph ' + t.icon + ' text-base"></i>' + t.extra + '\n' +
  '              </button>').join('');
const FOOTER_PILL = "(bottom ? 'h-4.5 pointer-coarse:h-5 text-xs ' : 'h-5 pointer-coarse:h-5.5 text-sm ')";
const fabFooterOn = (search) => {
  try { return new URLSearchParams(search || '').get('footer') !== '0' && FOOTER_ON; } catch (e) { return FOOTER_ON; }
};
window.FabParts = {
  sidebar: FAB_SIDEBAR_TABS.map(({ key, label, icon }) => ({ key, label, icon })),
  floorViews: FLOOR_VIEWS.map(({ key, label }) => ({ key, label })),
  anatomy: FLOOR_ANATOMY,
  homes: FLOOR_HOMES, homeOf: floorHomeOf, pageIdent: floorPageIdent,
  floorTools: FLOOR_TOOLS.map(({ key, label, icon }) => ({ key, label, icon })),
};
const FLOOR_BTN = "relative shrink-0 size-5 pointer-coarse:size-6 grid place-items-center rounded-full cursor-pointer text-blue-100 hover:bg-blue-50/15 hover:text-blue-50 disabled:opacity-40 disabled:cursor-default before:absolute before:-inset-px pointer-coarse:before:-inset-2.5 before:content-['']";
// A verb on the light footer: FLOOR_BTN's shape in the footer's colors.
const FOOT_BTN = "relative shrink-0 size-4 pointer-coarse:size-5 grid place-items-center rounded-full cursor-pointer text-base-content/60 hover:bg-base-content/10 hover:text-base-content disabled:opacity-40 disabled:cursor-default before:absolute before:-inset-0.5 pointer-coarse:before:-inset-3 before:content-['']";

// THE FRONT BODY, kept for the app's ?dock=front address: the Gemini
// summaries, new material to render and standing sessions. Calls and Docs
// have their own app views. Like PAGES_BODY, its columns ask the container,
// not the window: three from 72rem, two from 40rem, one in a narrow dock or
// on a phone. A section's heading opens its full list. Exposed as frontBody.
const FRONT_SECTION_HEAD = (icon, label, count, go, tip) => `
      <button type="button" @click="${go}" data-title-tip="${tip}"
              class="flex items-center gap-1.5 px-1 py-0.5 text-xs font-semibold uppercase tracking-wide text-base-content/60 hover:text-primary cursor-pointer min-w-0">
        <i class="ph ${icon} text-sm"></i><span class="truncate">${label}</span>
        <span class="font-mono tabular-nums" x-text="${count}"></span>
        <i class="ph ph-caret-right text-xs"></i>
      </button>`;
// The standing sessions, one section, built twice. The dock's Front
// (FRONT_BODY) names it among other sections with a section head and lists
// one column. The floor panel's Standing page is the tab itself, so it drops
// the head and the count (the owner, 2026-12-15), lists in the Finds page's
// two columns from @2xl, scrolls the list inside the page, and keeps the
// head's link to pages/standing.html as a line under the list.
const STANDING_SECTION = (floor) => `
    <section class="flex flex-col gap-1 min-w-0${floor ? ' h-full' : ''}" ${floor ? 'data-fab-floor-standing' : 'data-fab-front-standing'}>
      ${floor ? '' : FRONT_SECTION_HEAD('ph-broadcast', 'Standing sessions', 'standingList.length', "_go(recentPageHref('pages/standing.html'))", 'The standing sessions page, with each session&#39;s workers')}
      <div x-show="standingError" class="text-sm text-base-content/60 px-1" x-text="standingError"></div>
      <div x-show="!standingError &amp;&amp; standingLoading &amp;&amp; !standingList.length" class="text-sm text-base-content/50 px-1">Reading the session index…</div>
      <ul class="${floor ? 'flex-1 min-h-0 overflow-y-auto overscroll-y-contain content-start grid gap-x-6 @2xl:grid-cols-2' : 'flex flex-col divide-y divide-base-300'}" role="list" aria-label="Standing sessions"${floor ? ' data-fab-standing-list' : ''}>
        <template x-for="p in frontStanding" :key="p.id">
          <li class="min-w-0 flex flex-col${floor ? ' border-b border-base-300' : ''}" data-fab-front-session :data-ask="p.ask">
            <a :href="recentPageHref(p.page)" @click.prevent="recentGoPage(p.page)"
               class="flex items-start gap-2 rounded-r px-1 py-1 hover:bg-base-200 min-w-0 border-l-4"
               :style="{ borderLeftColor: p.tint ? p.hue : 'transparent' }">
              <span class="text-base leading-5 shrink-0 w-5 text-center" x-text="p.icon"></span>
              <span class="flex-1 min-w-0 flex flex-col">
                <span class="flex items-baseline gap-2 min-w-0">
                  <span class="text-sm font-medium shrink-0" x-text="p.name"></span>
                  <span x-show="p.lead" class="text-sm font-semibold truncate" :style="{ color: p.hue }" x-text="p.glyph + ' ' + p.lead"></span>
                </span>
                <span x-show="p.rest" class="text-sm text-base-content/70 line-clamp-2" x-text="p.rest"></span>
              </span>
              <span class="font-mono text-xs text-base-content/60 shrink-0 mt-0.5" x-text="_ago(p.ended)" :data-title-tip="'Last stop ' + p.ended"></span>
            </a>
            <div x-show="p.prs.length" class="flex flex-wrap gap-1 pl-8 pb-1 min-w-0">
              <template x-for="pr in p.prs.slice(0, 3)" :key="pr.repo + '#' + pr.number">
                <a :href="recentPageHref(recentBranchPage(pr))" @click.prevent="recentGoPage(recentBranchPage(pr))"
                   class="btn btn-ghost btn-xs gap-1 max-w-full min-w-0 font-normal text-sm" :data-title-tip="'Open the branch: ' + pr.title">
                  <i class="ph ph-git-pull-request"></i><span class="truncate" x-text="pr.title"></span>
                </a>
              </template>
              <span x-show="p.prs.length > 3" class="text-xs text-base-content/60 self-center" x-text="'+' + (p.prs.length - 3)"></span>
            </div>
          </li>
        </template>
      </ul>${floor ? `
      <a :href="recentPageHref('pages/standing.html')" @click.prevent="recentGoPage('pages/standing.html')" data-fab-standing-workers
         class="shrink-0 self-start flex items-center gap-1 px-1 pt-1 text-xs text-base-content/60 hover:text-primary cursor-pointer">
        Each session&#39;s workers<i class="ph ph-caret-right text-xs"></i>
      </a>` : ''}
    </section>
`;
const FRONT_STANDING = STANDING_SECTION(false);
const FLOOR_STANDING = STANDING_SECTION(true);
const FRONT_BODY = `
  <div class="grid gap-x-4 gap-y-3 items-start @2xl:grid-cols-2 @6xl:grid-cols-3" data-fab-front-grid>
    <section class="flex flex-col gap-1 min-w-0" data-fab-front-gemini>
      ${FRONT_SECTION_HEAD('ph-sparkle', 'Summarized', 'topicSessions.length', "floorOpen('https://mehrlander.github.io/web-tools/app/?view=sessions')", 'What the Gemini daemon summarized last, in the Sessions view')}
      <div x-show="topicsError" class="text-sm text-base-content/60 px-1" x-text="topicsError"></div>
      <div x-show="!topicsError &amp;&amp; topicsLoading &amp;&amp; !topicSessions.length" class="text-sm text-base-content/50 px-1">Reading the topic summaries…</div>
      <ul class="flex flex-col divide-y divide-base-300">
        <template x-for="s in topicSessions.slice(0, FRONT_ROWS)" :key="s.short">
          <li class="min-w-0" data-fab-front-summary>
            <a :href="recentPageHref(watchTurnPage(s.short, s.headlines[0] ? s.headlines[0].turn : undefined))"
               @click.prevent="recentGoPage(watchTurnPage(s.short, s.headlines[0] ? s.headlines[0].turn : undefined))"
               class="flex items-start gap-2 rounded px-1 py-1 hover:bg-base-200 min-w-0">
              <span class="flex-1 min-w-0 flex flex-col">
                <span class="text-sm font-medium line-clamp-1" x-text="s.title || 'Untitled session'"
                      :data-title-tip="topicTitleTip(s).text" :data-title-tip-lead="topicTitleTip(s).lead" :data-title-tip-lead-icon="topicTitleTip(s).icon"></span>
                <span x-show="s.headlines.length" class="text-sm text-base-content/70 line-clamp-2" x-text="s.headlines[0] ? s.headlines[0].headline : ''"
                      :data-title-tip="s.headlines[0] ? topicHeadlineTip(s, s.headlines[0]).text : null" :data-title-tip-lead="topicHeadlineTip(s, s.headlines[0]).lead" :data-title-tip-lead-icon="topicHeadlineTip(s, s.headlines[0]).icon"></span>
                <span x-show="s.waiting.some(w => w.waitsOn === 'owner')" class="flex items-start gap-1.5 text-sm min-w-0">
                  <i class="ph ph-hand-pointing text-base text-warning shrink-0" aria-label="Waits on the owner"></i>
                  <span class="min-w-0 line-clamp-1" x-text="(s.waiting.find(w => w.waitsOn === 'owner') || {}).waiting || ''"></span>
                </span>
              </span>
              <span class="font-mono text-xs text-base-content/60 shrink-0 mt-0.5" x-text="_ago(s.at)" :data-title-tip="'Summarized ' + s.at"></span>
            </a>
          </li>
        </template>
      </ul>
    </section>

    <section class="flex flex-col gap-1 min-w-0" data-fab-front-renders>
      ${FRONT_SECTION_HEAD('ph-monitor-play', 'To render', 'recentCards.length', "openFloor('new')", 'Every page an open or recently merged pull request changed, on the New page')}
      <div x-show="recentError" class="text-sm text-base-content/60 px-1" x-text="recentError"></div>
      <div x-show="!recentError &amp;&amp; recentLoading &amp;&amp; !recentCards.length" class="text-sm text-base-content/50 px-1">Reading the activity cache…</div>
      <template x-for="g in frontRenderGroups" :key="g.key">
        <div class="flex flex-col min-w-0" :data-fab-front-render-group="g.key">
          <div class="flex items-center gap-1.5 px-1 pt-1 text-xs text-base-content/60">
            <i class="ph text-sm" :class="g.icon"></i><span x-text="g.label"></span>
          </div>
          <ul class="flex flex-col divide-y divide-base-300">
            <template x-for="it in g.rows" :key="it.key">
              <li class="min-w-0" data-fab-front-render>
                <button type="button" @click="openRecentFile(it.card, it.path)" :data-title-tip="recentWhere(it.card, it.path)"
                        class="w-full flex items-start gap-2 rounded px-1 py-1 hover:bg-base-200 min-w-0 text-left cursor-pointer border border-transparent"
                        :class="(recentOpened === it.card.key ? 'ring-1 ring-primary' : '') + (recentStays(it.card, it.path) ? '' : ' border-dashed !border-base-content/30')"
                        :data-fab-stays="recentStays(it.card, it.path) ? 'yes' : 'no'">
                  <i class="ph text-base mt-0.5 shrink-0" :class="[recentIcon(it.path), it.seen ? 'text-base-content/40' : 'text-primary']"></i>
                  <span class="flex-1 min-w-0 flex flex-col" :class="it.seen ? 'opacity-60' : ''">
                    <span class="flex items-baseline gap-2 min-w-0">
                      <span class="text-sm font-medium truncate" x-text="recentLabel(it.path)"></span>
                      <span class="font-mono text-xs text-base-content/60 truncate"
                            x-text="recentLabel(it.path) === it.path.split('/').pop() ? it.path.split('/').slice(0, -1).join('/') : ''"></span>
                    </span>
                    <span class="text-sm text-base-content/60 line-clamp-1" x-text="it.card.title"></span>
                  </span>
                  <i x-show="!recentStays(it.card, it.path)" class="ph ph-arrow-up-right text-base shrink-0 mt-0.5" data-fab-recent-leaves></i>
                  <span class="font-mono text-xs text-base-content/60 shrink-0 mt-0.5" x-text="_ago(it.updatedAt)" :data-title-tip="'Pushed ' + it.updatedAt"></span>
                </button>
              </li>
            </template>
          </ul>
        </div>
      </template>
    </section>

${FRONT_STANDING}
  </div>
`;

const registerFab = function() {
  Alpine.data('fab', function() {
    return {
      description: 'Draggable floating button and view-mode indicator: its launcher marks a view rendered off the default branch or without a token, and opens a drawer whose About, Render, Inspect, Traffic and Text tabs report what this page is, how it was delivered, and what it says, and take a note on it. The full account is docs/fab.md.',

      template: `
        <!-- THE TUCK'S MOTION (stow, below). While the launcher travels into
             the corner or back out of it, the wrapper keeps its own place and
             a transform carries the disc to the handle's spot at the handle's
             size, so the disc reads as becoming the handle; only once it has
             arrived does the wrapper move to the corner and the handle show. -->
        <div :style="wrapStyle"
             :class="(docked ? '!z-[2147483100] ' : '')
                     + (padNudge ? 'transition-transform duration-200 ease-out motion-reduce:transition-none ' : '')
                     + (flipGo || dropGlide || dropShift ? 'transition-transform duration-300 ease-out motion-reduce:transition-none ' : '')
                     + (stow === 'out' ? 'transition-[transform,opacity] duration-200 ease-in opacity-0 motion-reduce:transition-none'
                     : stow === 'at' ? 'opacity-0'
                     : stow === 'back' ? 'transition-[transform,opacity] duration-300 ease-out motion-reduce:transition-none'
                     : (tuckNow ? '!bottom-0 !right-0' : ''))"
             data-dom-shot-ignore data-fab-wrap :data-drop-reach="dropSpread.r + DROP_HALF"
             @dragleave="dropLeave($event)"
             @pointerdown="onDown($event)"
             @pointermove="onMove($event)"
             @pointerup="onUp($event)"
             @pointercancel="onUp($event)"
             @contextmenu.prevent="onContextMenu()"
             @touchstart="holdTouch($event)" @touchmove="holdTouch($event)"
             class="fixed bottom-[var(--fab-bottom,24px)] right-[24px] group touch-none z-[2147482900]">
          <!-- THE KEYBOARD'S FOOTHOLD. iOS raises the keyboard only for a focus
               made inside the tap, and the About note field does not exist yet
               at that moment (the drawer body is built on first open). Focusing
               this field in the tap and then moving focus to the real one keeps
               the keyboard up across the move. text-base, since iOS zooms the
               page to focus any field set under 16px. -->
          <input x-ref="noteProxy" type="text" tabindex="-1" aria-hidden="true" @input="noteProxyInput()"
                 class="absolute w-px h-px opacity-0 pointer-events-none text-base">
          <!-- A CONTROL THAT OWNS A SURFACE MUST SIT ABOVE IT, which is why
               this is a raw number rather than the z-[80] it was until
               2026-09-06. kits/annotate.js mounts its card at 2147482600, near
               the top of the range, because it has to cover whatever page it is
               annotating; bottom-anchored and 351px wide, it also covers this
               launcher on a phone. That was a nuisance while the card carried
               its own collapse toggle and became a dead end the moment the
               launcher menu became the only way to put the card down: raise the
               card, and the control that lowers it is behind it. Measured at
               390x640, the launcher disc entirely inside the card's box.

               The residue, named rather than papered over: the launcher
               floated over the card's bottom-right corner, where Clear sits.
               Since 2026-10-20 the card this launcher starts docks in one of
               its own surfaces (the floor panel's Notes tab since
               2026-11-28), and the launcher stands on that panel's top edge.
               A card a page enables itself still floats, and still drags
               clear.

               ABOVE the swipe deck's takeover (z-70), not under it. The fab is
               the app's control surface, and once the deck announces what it is
               showing (kits/file-deck.js, the subject channel) the drawer is
               describing exactly the file on screen: hidden behind the thing it
               describes, the coupling is there and unreachable. Raised from 55
               on 2026-08-14, found by opening the drawer over an open deck. -->
          <!-- Launcher. Its icon + color are the always-on mode indicator: the
               neutral sidebar mark whenever the view is at the default branch,
               a warning-tinted disc only when it is rendered off it (a toss or
               a ?use= lib pin at some OTHER ref). A toss at main is main, so it
               reads neutral. The old ?use= corner pill is retired in favor of
               this. -->
          <!-- A LIVE SELECTION LIGHTS THE LAUNCHER: the highlighter replaces
               the mark and the disc wears a ring in its own tint, and a tap
               then opens the drawer with the composer on the passage. Nothing
               is drawn at the words.

               IT WAS A "+ note" OFFER ON THE PASSAGE from 2026-09-08 until
               2026-10-20, and the owner retired it for two reasons that are
               both about where it sat. On a phone the platform's own callout
               lands on the selection, so the offer was routinely under it.
               On a desktop most selections are made to copy, so an offer at
               the cursor interrupted the ordinary case to serve the rare one.
               The launcher is in a corner both of those leave alone, and a
               reader who wants the drawer rather than a note still gets the
               drawer: the composer is one part of it, ignored at no cost.

               The tint is the view's (warning off the default branch), so the
               ring adds a signal without spending the colour channel that
               already says where this view was rendered from. The tint is
               mixed into the page's base colour rather than laid over it, so
               the face is opaque and nothing on the page shows through it. -->
          <!-- THE DROP EARS, what a link dragged onto the launcher opens: round
               icon buttons on an arc above it (dropEars), Stage on the left,
               Go in the centre and Open on the right, then any a page
               declared (the shape is at DROP_BUTTONS_ASK, near the top of
               this file). No backing
               disc. Each is an 80px circle with its icon and a one-word label
               inside it (Stage, Go, Open), the label below the icon, and says
               the rest in its aria-label; the one under the pointer
               (dropAim) grows a little and lights at once, with no colour
               transition (the owner, 2026-12-08: "a little bigger", "the
               text label is inside the circle", "respond more quickly"). Go
               takes the link rules: a Web Tools link opens in the app, any
               other link stages. Stage stages even a Web Tools link. Open
               leaves the app for the link itself, the browser's own
               navigation (the owner, 2026-12-11: "'Open' would then just be
               to ultimately navigate to that link"); a link drag always
               carries a URL (dragIsLink reads text/uri-list), so Open is
               always offered. A page's button hands the link to that page. The
               disc itself opens the reception card in the floor panel, which
               says what the link is before anything is done with it
               (inquiries/drop-reception-ty6mwn.md, a trial of its
               questions 1 (B), 2 (A), 3 (A) and 4 (C)). The app reads which
               from data-fab-drop at the drop (app/index.html, fabDropChoice).
               An invisible disc behind the ears keeps the pointer inside the
               launcher's wrapper between them; its data-fab-drop is empty, a
               miss. Until 2026-12-08 the two were labelled segments of a
               wheel on a white backing disc, and the disc opened the link.

               No text hint stands beside the launcher while a link drag is in
               flight; the lit disc is the cue (the owner, 2026-12-08: remove
               "Drop on the button", keep the ears labelled). -->
          <div x-show="linkDrop" x-cloak data-fab-drop-wheel class="absolute left-1/2 top-1/2 size-0">
            <div x-show="dropWheel" data-fab-drop="" aria-hidden="true" class="absolute rounded-full"
                 :style="dropBackdropStyle"
                 @dragenter="if (linkDrop) { $event.preventDefault(); dropAim = '' }" @dragover="if (linkDrop) { $event.preventDefault(); dropAim = '' }"></div>
            <template x-for="g in dropEars" :key="g.key">
              <div x-show="dropWheel" :data-fab-drop="g.key" :aria-label="g.title"
                   class="absolute left-0 top-0 size-20 rounded-full border-2 flex flex-col items-center justify-center gap-0.5 transition-transform duration-75 motion-reduce:transition-none before:absolute before:-inset-2 before:rounded-full before:content-['']"
                   :class="dropAim === g.key ? 'bg-info text-info-content border-info scale-110 shadow-[0_0_16px_var(--color-info)]' : 'bg-base-100 text-base-content border-info shadow-md'"
                   :style="g.style"
                   @dragenter="if (linkDrop) { $event.preventDefault(); dropAim = g.key }" @dragover="if (linkDrop) { $event.preventDefault(); dropAim = g.key }">
                <i class="ph text-3xl leading-none pointer-events-none" :class="g.icon"></i>
                <span x-text="g.label" data-fab-drop-label class="pointer-events-none max-w-15 truncate text-xs font-medium leading-tight"></span>
              </div>
            </template>
          </div>
          <!-- LIT AS A DROP TARGET while a link drag is in flight in the app:
               an info ring in place of the selection ring, the info glyph,
               and a larger disc once the pointer is over it. A drop here
               opens the reception card in the floor panel (receiveDrop), over
               any page: what the link is, what the app found for it, and the
               ears' choices again. -->
          <div tabindex="0" role="button"
               :aria-label="linkDrop ? 'Drop a link here to see what it is' : selOffer ? 'Note the selected text' : 'Web-tools panel'"
               :data-title-tip="selOffer && !linkDrop ? ('Note: ' + selOffer.quote) : null"
               :data-link-drop="linkDrop ? (linkOver ? 'over' : 'lit') : null"
               :data-fab-drop="linkDrop ? 'info' : null"
               @dragenter="if (linkDrop) { $event.preventDefault(); openDropWheel(); dropAim = 'info' }"
               @dragover="if (linkDrop) { $event.preventDefault(); openDropWheel(); dropAim = 'info' }"
               @keydown.enter.prevent="tapKey()" @keydown.space.prevent="tapKey()"
               @keydown.escape="_tapSettle(); closeRadial(); walkChoice = false"
               :aria-expanded="radial ? 'true' : 'false'"
               class="relative size-14 rounded-2xl border-[1.5px] flex items-center justify-center cursor-grab active:cursor-grabbing outline-none transition-all"
               :class="(tuckAim ? 'scale-[0.78] opacity-60 duration-150 '
                        : padAim ? 'scale-110 duration-150 '
                        : ((down && !dragged) || tapWait) ? 'scale-[0.92] duration-700 ease-out ' : 'duration-300 ')
                 + (offRef
                 ? (open ? 'bg-[color-mix(in_oklab,var(--color-warning)_30%,var(--color-base-100))] border-warning/70' : 'bg-[color-mix(in_oklab,var(--color-warning)_22%,var(--color-base-100))] border-warning/90 hover:bg-[color-mix(in_oklab,var(--color-warning)_30%,var(--color-base-100))] hover:border-warning')
                 : (open ? 'bg-[color-mix(in_oklab,var(--color-primary)_30%,var(--color-base-100))] border-primary/50' : 'bg-[color-mix(in_oklab,var(--color-primary)_10%,var(--color-base-100))] border-primary/35 hover:bg-[color-mix(in_oklab,var(--color-primary)_20%,var(--color-base-100))] hover:border-primary/50'))
                 + (linkDrop ? ' ring-4 ring-offset-2 ring-offset-[var(--color-base-100)] ring-[var(--color-info)]' + (linkOver ? ' scale-110' : ' animate-pulse')
                   : selOffer ? (offRef ? ' ring-2 ring-offset-2 ring-offset-[var(--color-base-100)] ring-[var(--color-warning)]'
                                       : ' ring-2 ring-offset-2 ring-offset-[var(--color-base-100)] ring-[var(--color-primary)]') : '')
                 + (tuckNow && !stow ? ' !hidden' : '')
                 + (docked ? ' !size-10 !border-transparent !bg-transparent' : '')">
            <i class="text-2xl transition-colors"
               :class="[linkDrop ? 'ph ph-info' : padAim ? 'ph ph-arrows-out-cardinal' : selOffer ? 'ph ph-highlighter' : (offRef ? 'ph ph-disc' : 'ph ph-sidebar-simple'),
                        offRef ? 'text-[color-mix(in_oklab,var(--color-warning)_72%,var(--color-base-content))]'
                               : (open || selOffer || linkDrop ? 'text-primary' : 'text-primary/40 group-hover:text-primary/70')]"></i>
            <!-- NO TOKEN, SAID ON THE ONE CONTROL THAT IS ALWAYS ON SCREEN.
                 Until now a token-less browser looked exactly like a
                 token-bearing one until a read failed, which on a home-screen
                 app is most of a session: the reads that need a token are the
                 private ones, and a page can paint a long way before it makes
                 one. Reported 2026-09-19, from an installed app that had lost
                 its token overnight.

                 A BADGE RATHER THAN A TINT, because the launcher's colour is
                 already spoken for: warning means the view is rendered off the
                 default branch, and it is the only thing saying so. A second
                 meaning on that channel would make each of them unreadable, so
                 the credential gets its own corner and its own colour. Same
                 reasoning as the drawer layer strip, which keeps selection off
                 the opacity channel because sealed already owns it.

                 It rides inside the launcher disc (position:relative above)
                 rather than in the drag wrapper, so it travels with the button
                 and never needs its own transform. -->
            <button type="button" x-show="!hasToken &amp;&amp; !docked" x-cloak data-fab-token-badge
                    @pointerdown.stop @pointerup.stop @click.stop="openTokenCard()"
                    class="absolute -top-1 -right-1 size-5 rounded-full bg-error text-error-content flex items-center justify-center shadow ring-2 ring-[var(--color-base-100)] before:absolute before:-inset-2 before:content-['']"
                    aria-label="No GitHub token in this browser: paste one"
                    data-title-tip="No GitHub token in this browser. Tap to paste one.">
              <i class="ph ph-key text-[11px]"></i>
            </button>
          </div>
          <!-- TUCKED INTO THE CORNER WHILE A PAGE'S MARK PAD IS UP
               (lib/kits/mark-pad.js; pages/skill-lab.html's exemplars): the pad
               stands in the launcher's column, so while it is up the
               launcher steps aside and leaves a handle in the corner, a pull
               tab square to the screen's edges on its outer sides and rounded
               on its inner corner, with a grip, in the launcher's own tint,
               and the pad comes down into the place it left. The tab is
               small, 26px, and stays flush in the corner over an open deck
               too, on top of the deck's footer (data-deck-open, the deck
               kit's own fact). A tap on the tab brings the launcher back, and
               it stays back until the pad next comes up. The tab takes its
               tap before the drag or the drawer can, and draws no glyph: the
               grip is two strokes. It grows out of the corner once the disc
               has arrived there, and shrinks back into it as the disc leaves. -->
          <button type="button" x-show="tuckNow && !stow" x-cloak data-fab-tab
                  x-transition:enter.opacity.origin.bottom.right.scale.50.duration.160ms
                  x-transition:leave.opacity.origin.bottom.right.scale.50.duration.120ms
                  class="relative block size-[26px] rounded-tl-2xl border-t-[1.5px] border-l-[1.5px] shadow-md cursor-pointer touch-none before:absolute before:-left-2 before:-top-2 before:right-0 before:bottom-0 before:content-['']"
                  :class="offRef ? 'bg-[color-mix(in_oklab,var(--color-warning)_28%,var(--color-base-100))] border-warning text-warning'
                                 : 'bg-[color-mix(in_oklab,var(--color-primary)_22%,var(--color-base-100))] border-primary/80 text-primary/80'"
                  aria-label="Bring back the web-tools panel button" data-title-tip="Pull out the panel button"
                  @pointerdown.stop @pointerup.stop
                  @touchstart.stop @click.stop="untuck()">
            <span class="absolute left-[6.5px] top-[10.5px] h-[1.5px] w-[11px] -rotate-45 rounded-full bg-current"></span>
            <span class="absolute left-[11.5px] top-[13.5px] h-[1.5px] w-[6px] -rotate-45 rounded-full bg-current"></span>
          </button>
          <!-- NEWER ON THE BRANCH: the commit on screen is behind the branch
               it came from (checkNewer). Its own corner and its own colour,
               for the token badge's reason: warning is the view's channel
               and the top-right corner is the credential's. The two never
               show together, since the check needs a token.

               A TAP TARGET, at the owner's ask: the badge is what says new
               work exists, so it is also the way to it. Its hit area runs past its
               drawn edge (the ::before inset), since a 24px dot on a
               draggable button is a hard thing to hit with a thumb, and its
               pointer events are stopped so a tap neither drags the
               launcher nor toggles the drawer. A sibling of the disc rather
               than inside it, since a button inside role="button" is a
               control inside a control; the drag wrapper is fixed, so it
               places this at the disc's corner and carries it on a drag. -->
          <template x-if="newerCheckedAt &amp;&amp; refPinned">
            <span class="sr-only animate-[spin_5s_linear_infinite]" aria-hidden="true" data-fab-newer-tick
                  @animationiteration="_newerTickRun()"></span>
          </template>
          <button type="button" x-show="newer &amp;&amp; !docked" x-cloak
                  @pointerdown.stop @pointerup.stop @click.stop="goNewer()"
                  class="absolute -bottom-1.5 -right-1.5 h-6 min-w-6 px-1 rounded-full bg-info text-info-content flex items-center justify-center gap-0.5 shadow ring-2 ring-[var(--color-base-100)] text-[11px] font-semibold leading-none before:absolute before:-inset-2 before:content-['']"
                  data-fab-newer
                  :aria-label="newer ? ('Show the latest version: ' + newerCount) : ''"
                  :data-title-tip="newer ? newerCount : null">
            <i class="ph ph-arrow-clockwise text-[11px]"></i><span x-text="newer ? newer.ahead : ''"></span>
          </button>
          <!-- A WALKTHROUGH IS ON OFFER: the page in view declares one for look
               links (pageWalks, read from #look-walkthroughs). The free
               corner, top-left, in accent, a colour no other signal on the
               launcher uses. A tap target like the newer badge, for the same
               reason: the badge that says it exists is also the way to it, and
               a tap starts the page's first walkthrough, the ring's
               walkthrough circle offering each. Hidden while the launcher is in a
               walkthrough's dock, tucked, or wearing the arrow pad. -->
          <button type="button" x-show="pageWalks.length &amp;&amp; !docked &amp;&amp; !tuckNow &amp;&amp; !padOn" x-cloak data-fab-walk-badge
                  @pointerdown.stop @pointerup.stop @click.stop="startWalk(pageWalks[0])"
                  class="absolute -top-1.5 -left-1.5 size-6 rounded-full bg-accent text-accent-content flex items-center justify-center shadow ring-2 ring-[var(--color-base-100)] before:absolute before:-inset-2 before:content-['']"
                  :aria-label="pageWalks.length ? 'Start the walkthrough: ' + pageWalks[0] : ''"
                  :data-title-tip="pageWalks.length ? 'Walkthrough: ' + pageWalks[0] : null">
            <i class="ph ph-footprints text-[12px]"></i>
          </button>

          <!-- THE RADIAL, what a tap opens: small circles round the disc,
               each pointing where its surface appears (openRadial says why
               each sits where it does). They bloom out from the disc's centre
               and carry their state: a pressed circle is a surface already
               up. Their pointer events are stopped so a tap on one neither
               drags the launcher nor counts as the disc's second tap. -->
          <div x-show="radial" x-cloak data-fab-radial role="menu" aria-label="Open from the launcher"
               @pointerdown.stop @pointerup.stop @pointermove.stop @touchstart.stop
               @click.outside="radialOutside()"
               @keydown.escape.stop="closeRadial(); $root.querySelector('[data-fab-wrap] [role=button]')?.focus()"
               class="absolute left-1/2 top-1/2 size-0 z-10">
            <template x-for="r in radialItems" :key="r.key">
              <button type="button" role="menuitem" @click="runRadial(r)"
                      :aria-label="r.label" :data-title-tip="r.label" :data-fab-radial-item="r.key"
                      :aria-pressed="r.pressed ? 'true' : 'false'" :style="radialStyle(r)"
                      class="absolute -left-[15px] -top-[15px] size-[30px] rounded-full border shadow-md flex items-center justify-center transition-[transform,opacity] duration-[130ms] ease-out motion-reduce:transition-none before:absolute before:-inset-1 before:content-['']"
                      :class="offRef
                        ? (r.pressed ? 'bg-[color-mix(in_oklab,var(--color-warning)_55%,var(--color-base-100))] text-[color-mix(in_oklab,var(--color-warning)_30%,var(--color-base-content))] border-warning'
                                     : 'bg-[color-mix(in_oklab,var(--color-warning)_22%,var(--color-base-100))] text-[color-mix(in_oklab,var(--color-warning)_72%,var(--color-base-content))] border-warning/70 hover:bg-[color-mix(in_oklab,var(--color-warning)_30%,var(--color-base-100))]')
                        : (r.pressed ? 'bg-primary text-primary-content border-primary' : 'bg-base-100 text-primary border-primary/40 hover:bg-base-200')">
                <i class="ph text-[16px]" :class="r.icon"></i>
              </button>
            </template>
          </div>
          <!-- THE LONG PRESS (and a right-click) shows or hides the page's
               header and does nothing else, like a full-screen switch (the
               owner, 2026-12-10: "What if long press just brought the header
               chrome in and out simple as that"). It goes through the page's
               own toggles contract, the entry keyed 'header' (toggleHeader),
               so a page that declares no header toggle gets no effect. The
               long-press menu it replaced is gone: the token rows open from
               the no-token badge, the bridge test is a verb on the floor
               panel's Probe view, and the walkthroughs are a circle on the
               ring. -->
          <!-- THE PASTE CARD, which is where the token actually arrives.
               A FIELD RATHER THAN A CLIPBOARD READ, and the reason is the
               platform. navigator.clipboard.read() on iOS raises a system
               Paste confirmation that a page cannot style, cannot explain and
               does not always get, so a row that reads the clipboard silently
               is a row that sometimes does nothing for reasons nobody can see.
               A field takes the platform's own long-press Paste, which every
               reader already knows, and the clipboard button beside it is the
               shortcut for when the read IS permitted. Two routes, one field,
               and the field shows what landed either way.

               IT OPENS ITSELF ON THE WAY BACK. The trip is: tap Get token,
               Shortcuts runs, swipe back. Asking for a second long press at
               that point is asking the reader to remember what the first one
               was for, which is the cost "a probe carries its own instructions"
               exists to remove. So a Get token tap arms _awaitingToken, and the
               next time this document becomes visible with the token still
               missing, the card is already up.

               TELEPORTED TO THE BODY, for the reason the selection offer is:
               the launcher's root carries a transform for the drag, and a
               transform is a containing block for fixed descendants, so a
               fixed child inside it is positioned against that box and travels
               with the launcher.

               AT THE TOP, not above the launcher. The keyboard rises from the
               bottom and this card exists to be typed into.

               ABOVE THE LAUNCHER in the stack, since it is raised BY the
               launcher and covering it with the thing that opened it is the
               dead end the annotate card was corrected for. -->
          <template x-teleport="body">
            <div x-show="tokenCard" x-cloak x-transition.opacity.duration.150ms
                 @pointerdown.stop @pointerup.stop @pointermove.stop @contextmenu.stop
                 data-fab-token-card
                 class="fixed inset-x-4 top-6 z-[2147483000] mx-auto max-w-sm rounded-box border border-base-300 bg-base-100 p-3 shadow-2xl">
              <div class="flex items-center gap-2 mb-2">
                <i class="ph ph-key text-[17px] text-primary"></i>
                <span class="text-sm font-semibold">Paste your token</span>
                <button @click="tokenCard = false" aria-label="Close"
                        class="btn btn-ghost btn-xs btn-square ml-auto">
                  <i class="ph ph-x text-[14px]"></i>
                </button>
              </div>
              <div class="flex gap-2">
                <input x-model="tokenDraft" type="password" placeholder="ghp_..."
                       autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"
                       @keydown.enter="saveTokenDraft()"
                       class="input input-bordered input-sm flex-1 min-w-0 font-mono">
                <button @click="pasteIntoToken()" aria-label="Read the clipboard"
                        class="btn btn-sm btn-square" data-title-tip="Read the clipboard into the field">
                  <i class="ph ph-clipboard-text text-[16px]"></i>
                </button>
                <button @click="saveTokenDraft()" class="btn btn-sm btn-primary">Save</button>
              </div>
              <p x-show="tokenMsg" x-cloak class="mt-2 text-xs text-error" x-text="tokenMsg"></p>
              <!-- GET TOKEN, the other half of the loop: it leaves for
                   Shortcuts, which puts a token on the clipboard, and the
                   card raises itself again on the way back. -->
              <a :href="tokenUrl" @click="runShortcutRow($event, tokenUrl)" data-fab-get-token
                 class="mt-2 flex items-center gap-1.5 text-sm link link-hover text-primary"
                 data-title-tip="Hand this browsing context off to Shortcuts, which puts a token where the clipboard button can read it">
                <i class="ph ph-device-mobile text-[16px]"></i>Get token
              </a>
            </div>
          </template>
          <!-- THE WALKTHROUGH CHOICE, which the ring's walkthrough circle
               opens when the page declares more than one (runWalkCircle).
               It grows out of the launcher's corner, one row per
               walkthrough, and a tap outside it puts it away. -->
          <div x-show="walkChoice" x-cloak data-fab-walk-choice role="menu" aria-label="Walkthroughs"
               x-transition:enter.opacity.origin.bottom.right.scale.85.duration.180ms
               x-transition:leave.opacity.origin.bottom.right.scale.95.duration.110ms
               @pointerdown.stop @pointerup.stop @pointermove.stop
               @click.outside="walkChoiceOutside()" @keydown.escape.stop="walkChoice = false"
               :class="menuLeft ? 'left-0' : 'right-0'"
               class="absolute z-10 bottom-full mb-2 w-56 rounded-box border border-base-300 bg-base-100 shadow-2xl overflow-hidden">
            <template x-for="w in pageWalks" :key="w">
              <button type="button" role="menuitem" @click="walkChoice = false; startWalk(w)" data-fab-walk
                      class="w-full flex items-center gap-2.5 px-3 py-2.5 text-left hover:bg-base-200 border-t border-base-200 first:border-t-0"
                      :data-title-tip="'Walk through: ' + w">
                <i class="ph ph-footprints text-[17px] text-primary"></i>
                <span class="text-sm font-semibold truncate" x-text="w"></span>
              </button>
            </template>
          </div>
          <!-- THE ARROW PAD: four chevrons round the launcher, which stays
               the launcher, drags as it always has and carries them with it.
               A press on a chevron sends its arrow key to the page in view
               (padKey) and a held press repeats as a keyboard's does; a tap on
               the launcher takes the pad off. Bare chevrons in the launcher's
               tint with a halo of the page's base colour, so they read over
               content without a plate behind them; a held one shows a disc.
               Every touch on them is cancelled and stopped, so a press neither
               drags the launcher, raises a callout, nor lets a sheet-presented
               browser take the gesture, and mousedown is cancelled so no
               control here takes the focus the key is aimed at. They sit
               outside the markup the signals check reads, being controls
               rather than signals. -->
          <div x-show="padOn && !tuckNow && !docked" x-cloak data-fab-pad
               x-transition.opacity.scale.75.duration.180ms
               class="absolute inset-0 pointer-events-none">
            <template x-for="k in PAD" :key="k.key">
              <button type="button" tabindex="-1" :data-pad-key="k.key" :aria-label="k.label + ' arrow'"
                      @pointerdown.stop.prevent="padPress(k.key)" @pointerup.stop="padRelease()"
                      @pointercancel.stop="padRelease()" @pointerleave="padRelease()"
                      @mousedown.prevent @contextmenu.stop.prevent
                      @touchstart.stop.prevent @touchmove.stop.prevent
                      class="absolute size-11 rounded-full flex items-center justify-center pointer-events-auto transition-colors"
                      :class="k.at + (padHeld === k.key ? ' bg-base-content/15' : '') + (offRef ? ' text-[color-mix(in_oklab,var(--color-warning)_72%,var(--color-base-content))]' : ' text-primary')">
                <i class="ph-bold text-[22px] drop-shadow-[0_0_2px_var(--color-base-100)]" :class="k.icon"></i>
              </button>
            </template>
          </div>
        </div>

        <!-- THE FAB GROWING INTO A WALKTHROUGH'S DOCK, and back: an outline in
             the launcher's own edge and face, carried from the disc's box to
             the dock's and back again (_morph), over the look kit's layer and
             under the launcher's glyph. Drawn only while it moves. -->
        <div x-show="ghost" x-cloak data-fab-ghost
             class="fixed pointer-events-none border-[1.5px] z-[2147483050]"
             :class="ghostGo ? 'transition-[left,top,width,height,border-radius,background-color] duration-300 ease-in-out' : ''"
             :style="ghostStyle"></div>

        <!-- THE FLOOR PANEL: the FAB's second surface, a band along the foot
             of the window as the sidebar is a band along its right edge (the
             owner named it the floor panel on 2026-12-06; its code and data
             attributes keep the older word, bottom). It holds what is read or
             written beside the page, with the page in view at its full
             width: New, Branches, Topics and the other subjects, plus the
             console, Peek's readings when the menu's Peek starts it, the
             probe's reading, and the Notes view (the note composer, and the
             annotator's card once an aim docks it). A page that starts Peek
             itself still gets Peek's own band, as the note card floats when
             the FAB did not start it. The launcher keeps its place when the
             panel opens and is drawn over it: the estate makes no room for
             the FAB anywhere (the owner, 2026-12-03). The panel stays on the
             bottom edge whatever Peek asks for; its header is the handle that
             sets its height (floorDragAt), kept in this browser. The panel
             takes primacy over the sidebar and always spans the window's
             width (the owner, 2026-12-04). On a phone the two take turns,
             since the sidebar is nearly the window's width; wider, an open
             sidebar ends at the panel's top edge, following the header as it
             is dragged.
             Above Peek's tap cover (2147482800, kits/peek.js), so its own
             controls take taps while Peek is on, and under the launcher.
             Built on first use, as the sidebar's body is. It slides by class
             inside a clipping layer, as the sidebar does, rather than by
             x-show: a reopen during x-show's closing transition makes Alpine
             reject a promise it catches only a tick later (node/test's
             fab-bottom file met it), so an unhandledrejection fires first,
             which kits/console.js would record in this panel as an error. -->
        <!-- THE NEWEST PUSH'S PANEL-TIP: which pull request the header's
             age belongs to, what it does (its guide's summary line), how long
             ago it was pushed, and a link to its branch page. The house
             panel-tip contract (kits/panel-tip.js): a tap on the age pins it,
             and a second tap, Escape and a press outside close it. Teleported, since
             the panel's transform would carry a fixed child with it. -->
        <template x-teleport="body">
          <div x-show="pushTip &amp;&amp; pushTipCard" x-cloak role="dialog" data-fab-push-tip
               :aria-label="pushTipCard ? 'Newest push: ' + pushTipCard.title : 'Newest push'"
               class="fixed z-[2147482950] rounded-xl border border-base-300 bg-base-100 text-base-content shadow-lg overflow-y-auto"
               :style="pushTip ? 'left:' + pushTip.x + 'px;top:' + pushTip.y + 'px;width:' + pushTip.w + 'px;max-height:' + pushTip.mh + 'px' : ''">
            <div x-html="pushTipClose"></div>
            <template x-if="pushTipCard">
              <div class="flex flex-col gap-1.5 p-3 text-sm">
                <div class="font-semibold leading-snug break-words" x-text="pushTipCard.title" data-part="title"></div>
                <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-base-content/70">
                  <span class="flex items-center gap-1 font-mono" data-part="pr"><i class="ph ph-git-pull-request text-primary"></i><span x-text="pushTipCard.repo + '#' + pushTipCard.number"></span></span>
                  <span class="flex items-center gap-1 font-mono min-w-0 break-all" data-part="branch"><i class="ph ph-git-branch"></i><span x-text="pushTipCard.branch"></span></span>
                </div>
                <p x-show="pushTipCard.summary" class="leading-snug text-base-content/80" x-text="pushTipCard.summary" data-part="summary"></p>
                <div class="flex items-center gap-3 text-xs">
                  <span class="text-base-content/70" x-text="'Pushed ' + clockAgo(pushTipCard.updatedAt)" data-part="ago"></span>
                  <a :href="recentPageHref(recentBranchPage(pushTipCard))" target="_blank" rel="noopener" data-part="open"
                     class="ml-auto flex items-center gap-1 link link-hover text-primary">🌿 Open the branch</a>
                </div>
              </div>
            </template>
          </div>
        </template>
        <div class="fixed inset-0 z-[2147482850] overflow-hidden pointer-events-none" data-fab-bottom-viewport
             :style="noteViewport ? { top: noteViewport.top + 'px', height: noteViewport.height + 'px', bottom: 'auto' } : {}">
        <!-- THE FLOOR PANEL IS A DROP TARGET while a link drag is in flight,
             open or shut. A link let go on it opens the reception card in
             the panel, as a drop on the disc does (data-fab-drop 'info'; the
             app's fabDropChoice, and _recvChoice off the app).
             inquiries/drop-reception-ty6mwn.md, question 6 (B).

             OPEN, the whole panel is the target, and its drop face says so:
             an info border round the panel, header included, a tint, and a
             label at its centre of what a drop does. Available, the border is
             dashed, the tint faint and the label outlined; with the pointer
             over the panel (floorOver) the border turns solid, the tint
             deepens and the label fills. The face is drawn over the panel's
             own contents, since an inset ring on the panel itself is painted
             under its children and showed only at the sides. A page zone
             inside the panel that takes the drag (linkQuiet) keeps it, and
             the label stands down.

             SHUT, the floor box stands in for it: a box 56px tall, centred
             12px above the standing footer (or the window's bottom edge),
             the same states, and the same drop. The owner, 2026-12-16: "even
             if the floor panel is closed we should have the option to stage
             it there show up as glowing box just above it". -->
        <div x-show="linkDrop &amp;&amp; !bottom" x-cloak data-fab-floor-box
             :data-fab-drop="linkDrop &amp;&amp; !bottom ? 'info' : null"
             :data-state="floorOver ? 'over' : 'lit'"
             @dragenter="if (linkDrop &amp;&amp; !bottom) { $event.preventDefault(); floorOver = true }"
             @dragover="if (linkDrop &amp;&amp; !bottom) { $event.preventDefault(); floorOver = true }"
             @dragleave="if (!$el.contains($event.relatedTarget)) floorOver = false"
             aria-label="Drop a link here to see what it is in the floor panel"
             class="pointer-events-auto absolute left-1/2 -translate-x-1/2 h-14 w-[min(20rem,calc(100%-1.5rem))] rounded-2xl border-2 flex items-center justify-center gap-2 px-4 text-sm font-medium"
             :class="(footerOn ? '${FLOOR_BOX_LIFT}' : 'bottom-3')
                     + (floorOver ? ' border-solid border-info bg-info text-info-content shadow-[0_0_24px_var(--color-info)]'
                        : ' border-dashed border-info bg-base-100 text-base-content shadow-[0_0_14px_var(--color-info)]')">
          <i class="ph ph-info text-2xl pointer-events-none" :class="floorOver ? '' : 'text-info'"></i>
          <span class="pointer-events-none truncate">Drop to see it in the floor panel</span>
        </div>
        <div data-fab-bottom :aria-hidden="bottom || footerOn ? 'false' : 'true'" aria-label="Floor panel"
             :data-fab-standing-footer="!bottom &amp;&amp; footerOn ? '' : null"
             :data-fab-drop="linkDrop &amp;&amp; bottom ? 'info' : null"
             @dragenter="if (linkDrop &amp;&amp; bottom) { $event.preventDefault(); floorOver = true }"
             @dragover="if (linkDrop &amp;&amp; bottom) { $event.preventDefault(); floorOver = true }"
             @dragleave="if (!$el.contains($event.relatedTarget)) floorOver = false"
             class="absolute left-0 flex flex-col bg-base-100 transition-transform duration-200 ease-out motion-reduce:transition-none"
             :style="{ height: bottomPct + '%' }"
             :class="'bottom-0 right-0'
                     + (bottom ? ' translate-y-0 pointer-events-auto shadow-[0_-4px_16px_rgb(0_0_0/0.18)]'
                        : footerOn ? ' ${FOOTER_LIFT} pointer-events-auto' : ' translate-y-full')">
          <div x-show="linkDrop &amp;&amp; bottom" x-cloak data-fab-floor-face :data-state="floorOver ? 'over' : 'lit'"
               class="pointer-events-none absolute inset-0 z-20 border-4 flex items-center justify-center p-3"
               :class="floorOver ? 'border-solid border-info bg-info/20' : 'border-dashed border-info bg-info/5'">
            <div x-show="!linkQuiet" class="flex items-center gap-2 rounded-2xl border-2 border-info px-4 py-3 text-sm font-medium shadow-lg"
                 :class="floorOver ? 'bg-info text-info-content scale-105 shadow-[0_0_24px_var(--color-info)]' : 'bg-base-100 text-base-content'">
              <i class="ph ph-info text-2xl" :class="floorOver ? '' : 'text-info'"></i>
              <span>Drop to see what this link is</span>
            </div>
          </div>
          <!-- THE HEADER, a dark blue band in every theme, so the panel's
               edge reads at a glance (the owner asked for a narrow, dark blue
               strip with no visible handle, 2026-12-06, and thinner the same
               day). It is 22px tall and 26px on a touch screen, where its
               controls still take taps across 44px or more: a pill is 20px
               with a hit area 12px past it on each side, the views strip
               reaches 10px past the band on each side so it does not clip
               those, a button is 24px with 10px more all round, and the
               header sits above the panel's body (z-10) so those margins take
               the taps. It is also the panel's handle: a vertical
               drag anywhere on it sets the height, a fling down puts the
               panel away, and a tap on a pill or a button stays a tap, since
               the drag starts only once the pointer has moved 6px more up or
               down than sideways (floorDragAt). Sideways, the pills scroll.
               The grip at its top edge, drawn only under keyboard focus,
               takes the arrow keys, and a double-
               click on the header's bare ground goes back to the default
               height. The time leads, then the ring while Front or Recent
               shows it, then the views as named pills on one line, then the
               verbs of the view showing and the close. -->
          <!-- PUT AWAY, the header is the footer (FOOTER_ON): the views'
               pills open the panel on their view, its bare ground and the
               caret open it where it was last, a drag up pulls it open, and
               FOOTER_TOOLS stand at its right in place of the open panel's
               verbs. While the launcher is tucked into the corner, the header
               ends short of the tab. -->
          <div x-init="floorDragAt($el)" data-fab-bottom-head
               class="relative z-10 shrink-0 flex items-stretch gap-1 pl-2 bg-blue-900 text-blue-50 select-none touch-pan-x cursor-ns-resize"
               :class="(!bottom &amp;&amp; footerOn ? 'h-6.5 pointer-coarse:h-7.5 text-sm ' : 'h-5.5 pointer-coarse:h-6.5 text-xs ') + (!bottom &amp;&amp; tuckNow ? 'pr-7' : 'pr-0.5')">
            <div role="separator" tabindex="0" aria-orientation="horizontal" aria-label="Height of the floor panel"
                 aria-valuemin="15" aria-valuemax="85" :aria-valuenow="Math.round(bottomPct)"
                 @keydown="floorKey($event)" data-fab-floor-grip
                 class="absolute left-1/2 -translate-x-1/2 top-[3px] h-[3px] w-9 rounded-full bg-blue-200 opacity-0 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-50"></div>
            <!-- THE PANEL'S CLOCK: local time to the minute, and how long ago
                 the newest change in the activity cache was pushed, once the
                 Recent view has read it, to the second while that is under
                 five minutes. While Front or Recent shows, a ring beside the
                 time drains toward the next read (RECENT_EVERY). All of it
                 ticks once a second while the panel is up, and stops when it
                 is put away. The tick is a CSS animation's iteration event on
                 an invisible element that exists only while the panel is up,
                 not a JavaScript timer: an interval held every jsdom test
                 file open that left the panel up. Below 640px the push age
                 drops out. -->
            <template x-if="clockOn">
              <span class="sr-only animate-[spin_1s_linear_infinite]" aria-hidden="true" data-fab-clock-tick
                    @animationiteration="clockTick()"></span>
            </template>
            <span class="shrink-0 flex items-center gap-1.5 font-mono tabular-nums whitespace-nowrap text-blue-200" data-fab-panel-clock>
              <span x-text="clockTime" class="min-w-[8ch]" data-title-tip="Local time" data-fab-floor-time></span>
              <!-- THE RING IS THE REFRESH (the owner, 2026-12-08: "If
                   anything we'd click the spinning icon to refresh"): a tap
                   reads the page in view and the activity cache again
                   (floorRefresh). The header's refresh button went the same
                   day, since the clock's tick reads both on its own every
                   RECENT_EVERY (clockTick). -->
              <button type="button" class="relative flex rounded-full cursor-pointer hover:bg-blue-50/15 disabled:cursor-default before:absolute before:-inset-1 pointer-coarse:before:-inset-2.5 before:content-['']"
                      :class="FLOOR_SUBJECTS.includes(bottom) ? '' : 'invisible'" data-fab-recent-ring data-fab-floor-refresh
                      @click="floorRefresh()" :disabled="floorBusy" :aria-label="floorRefreshTip" :data-title-tip="floorRefreshTip">
                <span class="relative flex">
                  <span role="progressbar" aria-label="Time to the next read" :aria-valuenow="recentDue"
                        class="radial-progress text-blue-200 bg-blue-50/15" :class="floorBusy ? 'animate-pulse' : ''"
                        :style="{ '--value': recentDue, '--size': '0.875rem', '--thickness': '2px' }"></span>
                  <!-- THE SECONDS DOT: a bright dot on the ring's track that
                       steps a tenth of a turn on each clock tick, a turn every
                       ten seconds, so the ring visibly moves while the drain
                       toward the next read (under 1% a second) reads as still
                       (the owner, 2026-12-08). It turns forward only: the angle
                       counts seconds since the panel opened (clockSpin). -->
                  <span aria-hidden="true" data-fab-recent-seconds
                        class="absolute inset-0 transition-transform duration-300 ease-out motion-reduce:transition-none"
                        :style="'transform:rotate(' + clockSpin + 'deg)'">
                    <span class="absolute left-1/2 -top-px -ml-[2px] size-1 rounded-full bg-blue-50 shadow-[0_0_3px_var(--color-blue-50,#eff6ff)]"></span>
                  </span>
                </span>
              </button>
              <!-- THE NEWEST PUSH'S AGE, compact (42m, 3h, 2d; 45s and 4m 12s
                   while fresh), and a tap on it pins a panel-tip on that pull
                   request (pushTipToggle), from the cards already read. A
                   hover tip names it and says so, since the icon and age
                   alone did not (the owner, 2026-12-08); the tip steps aside
                   while the panel-tip is pinned. -->
              <button type="button" x-show="recentLatest" class="max-sm:hidden relative flex items-center gap-0.5 rounded px-0.5 cursor-pointer hover:bg-blue-50/15 hover:text-blue-50 before:absolute before:-inset-y-1 before:inset-x-0 pointer-coarse:before:-inset-y-2.5 before:content-['']"
                      :class="pushTip ? 'bg-blue-50/15 text-blue-50' : ''"
                      @click="pushTipToggle($el)" data-fab-push-age :aria-expanded="pushTip ? 'true' : 'false'"
                      :aria-label="recentLatest ? 'The newest push, ' + clockAgo(recentLatest.updatedAt) + ': ' + recentLatest.title : ''"
                      :data-title-tip="recentLatest &amp;&amp; !pushTip ? 'Newest push, ' + clockAgo(recentLatest.updatedAt) + ': ' + recentLatest.title + '. Tap for details.' : null">
                <i class="ph ph-git-pull-request text-sm"></i><span x-text="recentLatest ? clockAge(recentLatest.updatedAt) : ''"></span>
              </button>
            </span>
            <!-- THE VIEWS, as named pills on one line that scrolls sideways
                 when they outgrow it; the strip's end fades, the cue that
                 more follow. Front leads and is where the panel opens from
                 the sidebar. The view showing scrolls into reach when another
                 surface opens it (_bottomChanged). -->
            <div class="flex-1 min-w-0 pointer-coarse:-my-2.5 pointer-coarse:py-2.5 flex items-stretch gap-0.5 overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden pr-5 [mask-image:linear-gradient(to_right,black_calc(100%-1.25rem),transparent)]"
                 role="tablist" aria-label="Floor panel views" data-fab-bottom-tabs>
              ${FLOOR_VIEWS.map(v => FLOOR_PILL(v.key, v.label, v.click, v.extra, v.attrs, v.face)).join('')}
            </div>
            <div class="shrink-0 flex items-center gap-0.5 pointer-coarse:gap-2">
              <button x-show="bottom === 'recent' &amp;&amp; recentNext" @click="recentNext &amp;&amp; openRecentFile(recentNext, recentNext.files[0])"
                      class="${FLOOR_BTN}" data-fab-recent-next-btn aria-label="Render the newest change not yet opened"
                      :data-title-tip="recentNext ? 'Render the newest change not yet opened: ' + recentNext.title : ''">
                <i class="ph ph-skip-forward text-base"></i>
              </button>
              <!-- HOME ON MAIN, while this view runs off the default branch
                   (offRef): the deployed app at main, which changes the view
                   and the ref at once. In the header, open or put away, so
                   every page reaches it; the Visited page carried it until
                   2026-12-15. -->
              <button type="button" x-show="offRef" @click="goHome()" data-fab-floor-home
                      class="${FLOOR_BTN.replace('text-blue-100', 'text-amber-200')}"
                      aria-label="Home: the Web Tools app on main" data-title-tip="Home: the Web Tools app on main">
                <i class="ph ph-house text-base"></i>
              </button>
              ${FOOTER_TOOL_BTNS}
              <button x-show="bottom" @click="closeFloor()" class="${FLOOR_BTN}" data-fab-floor-close
                      aria-label="Put the floor panel away" data-title-tip="Put the floor panel away">
                <i class="ph ph-caret-down text-base"></i>
              </button>
              <button x-show="!bottom" @click="openPanel()" class="${FLOOR_BTN}" data-fab-floor-open
                      aria-label="Open the floor panel" data-title-tip="Open the floor panel">
                <i class="ph ph-caret-up text-base"></i>
              </button>
            </div>
          </div>
          <template x-if="bottomBuilt">
            <div x-show="bottom !== 'notes'" class="flex-1 min-h-0 flex flex-col" :class="floorDock &amp;&amp; FLOOR_SUBJECTS.includes(bottom) ? 'sm:flex-row' : ''">
              <div x-show="bottom === 'console'" class="flex-1 min-h-0 flex flex-col">
                  <div x-show="consolePanelReady" class="flex-1 min-h-0 flex flex-col">
                    <div x-ref="consoleHost" class="flex-1 min-h-0 flex flex-col"></div>
                  </div>
                  <!-- x-if, NOT x-show, and this is the line that was killing the
                       tab. x-show hides a subtree that has already been built, so
                       this list rendered one node per captured console line, with
                       six bindings each, every time the drawer opened, whether or
                       not the console was expanded and whether or not the rich
                       panel had replaced it. With consoleLogs uncapped (see the
                       cap on the push side), a page that logged freely handed
                       Alpine an unbounded walk inside a single reactive flush.
                       Measured on an iPhone 2026-09-08: the build reached this
                       node at 72ms, having taken 12ms to get through the other
                       three tab panes, and the web process died there. -->
                  <template x-if="!consolePanelReady && consoleOpen">
                  <div id="__fab-console-panel" class="flex-1 min-h-0 overflow-y-auto overscroll-contain p-1 flex flex-col gap-0.5">
                    <div x-show="consoleLogs.length === 0" class="text-sm text-base-content/50 italic px-3 py-6 text-center">No console output captured.</div>
                    <template x-for="(entry, idx) in consoleLogs" :key="idx">
                      <div class="flex gap-1.5 items-baseline px-1.5 py-0.5 rounded border-l-2 font-mono text-[13px] text-base-content"
                           :class="entry.level === 'error' ? 'border-error bg-error/10' :
                                   entry.level === 'warn'  ? 'border-warning bg-warning/10' :
                                                             'border-base-300 bg-base-100'">
                        <span class="text-base-content/30 shrink-0 text-[12px]" x-text="fmtTime(entry.time)"></span>
                        <span class="shrink-0 w-8 text-[12px] uppercase font-bold"
                              :class="entry.level === 'error' ? 'text-error' : entry.level === 'warn' ? 'text-warning' : 'text-base-content/40'"
                              x-text="entry.level"></span>
                        <span class="break-all whitespace-pre-wrap" x-text="entry.msg"></span>
                      </div>
                    </template>
                  </div>
                  </template>
              </div>
              <div x-show="bottom === 'peek'" x-ref="peekHost" data-fab-peek-host class="flex-1 min-h-0 flex flex-col"></div>
              <!-- THE SNAPSHOT ROW: a one-line note on why the reader is
                   leaving this, then Snapshot, which files the capture with the
                   note, the page chain and this page's Traffic to the log repo
                   where a token is saved and hands it to the share sheet where
                   none is, and Copy, which writes the same snapshot as text
                   inside the tap (kits/probe.js, "THE SNAPSHOT"). The input is
                   16px so iOS does not zoom the page when it takes focus. -->
              <template x-if="bottom === 'probe' &amp;&amp; probeArmed">
              <div class="shrink-0 flex items-center gap-1.5 px-2 py-1.5 border-b border-base-300" data-fab-probe-snap>
                <input type="text" x-model="probeNote" @input="probeMemo()" maxlength="300" enterkeyhint="done"
                       placeholder="Why I'm leaving this" aria-label="Snapshot note"
                       class="input input-sm text-base flex-1 min-w-0" data-fab-probe-note>
                <button @click="probeVerb('send')" class="btn btn-sm btn-primary" aria-label="Snapshot the capture" data-fab-probe-snapshot
                        :data-title-tip="probeCanFile ? 'File the snapshot to the log repo' : 'Hand the snapshot to the share sheet'">
                  <i class="ph text-base" :class="probeCanFile ? 'ph-camera' : 'ph-share-network'"></i>Snapshot
                </button>
                <button @click="probeSnapCopy()" class="btn btn-sm" aria-label="Copy the snapshot as text" data-fab-probe-copy data-title-tip="Copy the snapshot as text">
                  <i class="ph ph-copy text-base"></i>Copy
                </button>
              </div>
              </template>
              <div x-show="bottom === 'probe'" x-ref="probeHost" data-fab-probe-host class="flex-1 min-h-0 flex flex-col overflow-hidden"></div>
              <!-- THE SUBJECT TRACK, since 2026-12-06: the floor panel's
                   subjects (FLOOR_SUBJECTS: the page's own, then New, Files
                   (with Search in it), Threads, Standing and the rest),
                   one page each, side by side in a horizontal scroll-snap
                   track, so a sideways swipe on the body moves from one to the
                   next with the browser's own scrolling, and each page
                   scrolls on its own, up and down (overscroll-y-contain, not
                   overscroll-contain: containing the x axis too would stop a
                   sideways swipe that starts on a page from reaching the
                   track). No gesture code: the track
                   is the swipe-deck idiom (kits/swipe-deck.js), real sibling
                   panes on a native snap track. A settled scroll names the
                   page in view (floorTrackScroll), and a pill or openFloor
                   scrolls the track to its page (_floorTrackTo). These pages
                   replaced the Front tab, whose four stacked sections were the
                   heads of these same subjects. -->
              <div x-show="FLOOR_SUBJECTS.includes(bottom)" x-ref="floorTrack" data-fab-floor-track data-no-swipe
                   @scroll.passive="floorTrackScroll()"
                   class="flex-1 basis-0 min-h-0 min-w-0 flex overflow-x-auto overflow-y-hidden snap-x snap-mandatory overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <!-- THE PAGE'S PAGE, first on the track since 2026-12-14 under
                   the page pill (FLOOR_PAGE_FACE), and the Branches page
                   before that (owner, 2026-12-08: "feature branch
                   activity not yet merged ... it gets to what we do with
                   stranded work"): Pending, the branches whose own commits
                   change this page and are not on the default branch, open
                   PRs first; Recently landed, the PRs merged in the last
                   MERGED_DAYS days that changed it; and, collapsed, the older
                   branches whose copy merely differs. floorSorted and the
                   loaders above it (loadFloorBranches) say where each answer
                   comes from. -->
              <div :aria-hidden="bottom === 'branches' ? 'false' : 'true'" data-fab-floor-page="branches" data-slide class="@container w-full shrink-0 h-full snap-start snap-always overflow-y-auto overscroll-y-contain p-2" data-fab-floor-branches>
                <div class="flex items-center gap-1.5 px-1 pb-1.5 min-w-0 text-xs">
                  <i class="ph ph-file shrink-0 text-sm text-base-content/50"></i>
                  <span class="min-w-0 truncate font-mono text-base-content/70" x-text="(repo ? repo + ':' : '') + (path || 'no page')"></span>
                </div>
                <div x-show="pageBranchesLoading || floorTouchLoading" class="flex justify-center py-3"><span class="loading loading-dots loading-md opacity-50"></span></div>
                <div x-show="!pageBranchesLoading &amp;&amp; floorBranchesNote" class="px-1 py-1 text-sm text-base-content/60" x-text="floorBranchesNote"></div>
                <div x-show="floorBranches.length" class="px-1 pb-1 text-xs font-semibold text-base-content/60" data-fab-floor-pending-head>Pending · not on the default branch</div>
                <ul x-show="floorBranches.length" class="flex flex-col divide-y divide-base-300/60 rounded-box border border-base-300/70 bg-base-100 min-w-0">
                  <template x-for="b in floorBranches" :key="'fb-' + b.name">${FLOOR_BRANCH_ROW}</template>
                </ul>
                <div x-show="floorLanded.length" class="px-1 pt-3 pb-1 text-xs font-semibold text-base-content/60" data-fab-floor-landed-head
                     x-text="'Recently landed · last ' + MERGED_DAYS + ' days'"></div>
                <ul x-show="floorLanded.length" class="flex flex-col divide-y divide-base-300/60 rounded-box border border-base-300/70 bg-base-100 min-w-0">
                  <template x-for="l in (floorLandedOpen ? floorLanded : floorLanded.slice(0, FLOOR_LANDED))" :key="'fl-' + l.pr">
                    <li class="flex items-center gap-1.5 min-w-0 px-2.5 py-2 text-xs" data-fab-floor-landed>
                      <a :href="prUrl(l.number)" @click="floorLink($event, prUrl(l.number))" class="shrink-0 font-mono link link-hover cursor-pointer" x-text="'#' + l.number"
                         :data-title-tip="'Open ' + pagePr({ repo, number: l.number }) + ' on the branch page'"></a>
                      <span class="min-w-0 truncate text-base-content/70" x-text="l.summary || l.title" :data-title-tip="l.title"></span>
                      <a x-show="l.walk" :href="l.walk" @click.prevent="_walkGo(l.walk)" class="shrink-0" aria-label="Open its walkthrough" data-title-tip="Open its walkthrough"><i class="ph ph-eye text-sm text-primary"></i></a>
                      <span class="ml-auto shrink-0 text-base-content/50 whitespace-nowrap" x-text="pageDate(l.at)" :data-title-tip="l.at"></span>
                    </li>
                  </template>
                </ul>
                <button x-show="floorLanded.length > FLOOR_LANDED" type="button" @click="floorLandedOpen = !floorLandedOpen" data-fab-floor-landed-more
                        class="flex w-full items-center gap-1 px-1 py-1 text-left text-xs text-base-content/60 hover:text-base-content">
                  <i class="ph text-sm" :class="floorLandedOpen ? 'ph-caret-down' : 'ph-caret-right'"></i>
                  <span x-text="floorLandedOpen ? 'Show the newest ' + FLOOR_LANDED : 'Show all ' + floorLanded.length + ' merged in the window'"></span>
                </button>
                <button x-show="floorOlder.length" type="button" @click="floorOlderOpen = !floorOlderOpen" data-fab-floor-older
                        class="mt-2 flex w-full items-center gap-1 px-1 py-1 text-left text-xs text-base-content/60 hover:text-base-content">
                  <i class="ph text-sm" :class="floorOlderOpen ? 'ph-caret-down' : 'ph-caret-right'"></i>
                  <span x-text="floorOlder.length + (floorOlder.length === 1 ? ' older branch' : ' older branches') + ' differ from ' + (defaultBranch || 'main') + ' here'"></span>
                </button>
                <ul x-show="floorOlder.length &amp;&amp; floorOlderOpen" class="flex flex-col divide-y divide-base-300/60 rounded-box border border-base-300/70 bg-base-100 min-w-0">
                  <template x-for="b in floorOlder" :key="'fb-' + b.name">${FLOOR_BRANCH_ROW}</template>
                </ul>
              </div>
              <!-- THE NEW PAGE, the first of the estate's subjects: every page an open pull
                   request or one merged in the last two weeks changed, one row
                   per page, newest change first (PAGES_BODY says what a row is
                   and where it comes from). Since 2026-12-08 it holds what the
                   New page (a headline per row) and the Renders page (a file per
                   row) held apart. -->
              <div :aria-hidden="bottom === 'new' ? 'false' : 'true'" data-fab-floor-page="new" data-slide class="@container w-full shrink-0 h-full snap-start snap-always overflow-y-auto overscroll-y-contain p-2" data-fab-pages>
                ${PAGES_BODY}
              </div>
              <!-- THE FILES PAGE, SEARCH_BODY: Files and Search in one, a
                   fixed head (group, box, scope) over the one part that
                   scrolls, the list; a row opens above it. Its key stays
                   search, the one most addresses name; ?floor=files is
                   its alias. -->
              <div :aria-hidden="bottom === 'search' ? 'false' : 'true'" data-fab-floor-page="search" data-slide class="@container w-full shrink-0 h-full snap-start snap-always flex flex-col min-h-0 overflow-hidden" data-fab-search>
                ${SEARCH_BODY}
              </div>
              <!-- THE THREADS TAB: the workthreads (inquiry workthreads-15tb14,
                   position D), read from the registry's background branch,
                   sessions/workthreads/current.json, which
                   sessions/tools/workthreads.py there writes. One row a
                   workthread, most recent activity first: a mark for its
                   state, its title linking to its first inquiry's page (else
                   its newest pull request), the age of its last activity, its
                   Next, and a line of who it waits on, its milestone count
                   and its pull requests. Without that file the rows are the
                   open inquiry records (position A): title, program, the age
                   of the last Progress log entry and its Next: clause. Read
                   once each time the panel opens (loadFloorThreads); the
                   clock's tick does not read it again. -->
              <div :aria-hidden="bottom === 'threads' ? 'false' : 'true'" data-fab-floor-page="threads" data-slide class="@container w-full shrink-0 h-full snap-start snap-always overflow-y-auto overscroll-y-contain p-2" data-fab-threads>
                <div x-show="floorThreadsError" class="text-sm text-base-content/60 px-1 py-2" x-text="floorThreadsError"></div>
                <div x-show="!floorThreadsError &amp;&amp; floorThreadsLoading &amp;&amp; !floorThreads.length" class="text-sm text-base-content/50 px-1 py-2">Reading the threads…</div>
                <div x-show="!floorThreadsError &amp;&amp; !floorThreadsLoading &amp;&amp; floorThreadsAt &amp;&amp; !floorThreads.length" class="text-sm text-base-content/50 px-1 py-2">No inquiry is open.</div>
                <div x-show="floorThreads.length" class="flex items-baseline gap-2 px-1 pb-1 text-xs text-base-content/60" data-fab-threads-head>
                  <span class="tabular-nums" x-text="floorThreads.length + (floorThreadsSource === 'workthreads' ? (floorThreads.length === 1 ? ' workthread' : ' workthreads') : (floorThreads.length === 1 ? ' open inquiry' : ' open inquiries'))"></span>
                  <span x-show="floorThreadsMade" class="font-mono tabular-nums text-base-content/50" x-text="'listed ' + _age(floorThreadsMade)" :data-title-tip="'Listed ' + floorThreadsMade + (floorThreadsEngine ? ' by ' + floorThreadsEngine : '')" data-fab-threads-made></span>
                </div>
                <ul x-show="floorThreads.length" class="grid gap-x-6 @2xl:grid-cols-2" role="list" aria-label="Threads">
                  <template x-for="t in floorThreads" :key="t.id">
                    <li class="flex flex-col gap-0.5 min-w-0 px-1 py-1.5 border-b border-base-300" :data-fab-thread="t.id" :data-state="t.state || null">
                      <div class="flex items-baseline gap-1.5 min-w-0">
                        <i x-show="t.state" class="ph text-sm shrink-0 self-center" :class="threadStateMark(t.state)" :data-title-tip="t.state" :aria-label="t.state" data-fab-thread-state></i>
                        <a :href="threadHref(t)" @click.prevent="threadGo(t)" data-fab-thread-link
                           class="min-w-0 flex-1 truncate text-sm font-medium cursor-pointer hover:text-primary" x-text="t.title" :data-title-tip="t.title"></a>
                        <span x-show="t.program" class="shrink-0 text-xs text-base-content/60" x-text="t.program" data-fab-thread-program></span>
                        <span x-show="t.at" class="shrink-0 font-mono text-xs tabular-nums text-base-content/50" x-text="_age(t.at)" :data-title-tip="'Last activity ' + t.at" data-fab-thread-age></span>
                      </div>
                      <div x-show="t.next" class="flex items-start gap-1.5 text-xs text-base-content/70 min-w-0" data-fab-thread-next>
                        <i class="ph ph-arrow-bend-down-right text-sm shrink-0" aria-label="Next"></i>
                        <span class="min-w-0 line-clamp-2" x-text="t.next"></span>
                      </div>
                      <div x-show="t.waitsOn || t.milestones || (t.prs &amp;&amp; t.prs.length)" class="flex items-center gap-3 pl-5 text-xs text-base-content/60 min-w-0" data-fab-thread-meta>
                        <span x-show="t.waitsOn" class="inline-flex items-center gap-1 shrink-0" :data-title-tip="'Waits on ' + t.waitsOn + (t.waiting ? ': ' + t.waiting : '')" data-fab-thread-waits>
                          <i class="ph text-sm" :class="{ owner: 'ph-user', session: 'ph-robot', external: 'ph-globe-simple' }[t.waitsOn] || 'ph-hourglass'" aria-hidden="true"></i><span x-text="t.waitsOn"></span>
                        </span>
                        <span x-show="t.milestones" class="inline-flex items-center gap-1 shrink-0 tabular-nums" :data-title-tip="t.milestones + (t.milestones === 1 ? ' milestone' : ' milestones')" data-fab-thread-milestones>
                          <i class="ph ph-flag-pennant text-sm" aria-hidden="true"></i><span x-text="t.milestones"></span>
                        </span>
                        <span x-show="t.prs &amp;&amp; t.prs.length" class="inline-flex items-center gap-1.5 min-w-0 overflow-hidden" data-fab-thread-prs>
                          <i class="ph ph-git-pull-request text-sm shrink-0" aria-hidden="true"></i>
                          <template x-for="p in (t.prs || []).slice(0, 4)" :key="p.ref">
                            <a :href="p.url" target="_blank" rel="noopener" class="font-mono tabular-nums cursor-pointer hover:text-primary" :class="p.merged ? 'text-base-content/50' : 'text-primary'"
                               x-text="'#' + p.n" :data-title-tip="p.ref + (p.merged ? ', merged' : ', not merged')" data-fab-thread-pr></a>
                          </template>
                          <span x-show="(t.prs || []).length > 4" class="tabular-nums text-base-content/50" x-text="'+' + ((t.prs || []).length - 4)"></span>
                        </span>
                      </div>
                    </li>
                  </template>
                </ul>
              </div>
              <!-- THE MATTERS TAB: floor-matters.js (FLOOR_PARTS). The page
                   itself does not scroll: its head stays put and the list
                   scrolls inside the rest of the page at any height. -->
              ${FLOOR_PART_PAGE('matters', '@container w-full shrink-0 h-full snap-start snap-always overflow-hidden flex flex-col gap-1 p-2', 'data-fab-matters')}
              <!-- THE STANDING TAB: Front's standing-sessions section without
                   its head (FLOOR_STANDING), each standing session with what
                   its last closing state asks of the owner and its open pull
                   requests, in two columns from @2xl. The list scrolls inside
                   the page; the link to each session's workers stays under it. -->
              <div :aria-hidden="bottom === 'standing' ? 'false' : 'true'" data-fab-floor-page="standing" data-slide class="@container w-full shrink-0 h-full snap-start snap-always overflow-y-auto overscroll-y-contain p-2" data-fab-standing>
                ${FLOOR_STANDING}
              </div>
              <!-- THE FINDS TAB: the newest finds of the owner's finds log
                   (web-tools-private lists/finds.json, read with
                   kits/lists.js). A row keeps what was found
                   apart from where it was asked (the owner, 2026-12-15). Its
                   top line is the find's index (F<n>, finds.py's n, blank
                   for an entry without one), its cue, which pins the
                   find's panel-tip, and its age. Under the cue, the results:
                   the hits drawn as the tab's panel draws them
                   (Lists.hitRows: a glyph per kind, HIT_CAP rows), a pull
                   request's and an inquiry's state read once the page is
                   read, then "+N more", which opens the panel-tip on every
                   hit. Last, the provenance: a muted "asked in" line naming
                   the session it was asked in, with that session's emoji,
                   linking to it. It is a line of its own rather than a
                   panel-tip's, since the cue's panel-tip opens only on a
                   hover where the pointer is fine, so on a phone it would
                   never show. A hover on the cue there opens the find's
                   panel-tip (FIND_TIP): its index, date and origin, and the
                   owner's own words. Every link opens through floorLink, so
                   it stays in the app where the app has a place for it.
                   Read on opening the tab, at most once a minute. -->
              <div :aria-hidden="bottom === 'finds' ? 'false' : 'true'" data-fab-floor-page="finds" data-slide class="@container w-full shrink-0 h-full snap-start snap-always overflow-y-auto overscroll-y-contain p-2" data-fab-finds>
                <div x-show="floorFindsError" class="text-sm text-base-content/60 px-1 py-2" x-text="floorFindsError"></div>
                <div x-show="!floorFindsError &amp;&amp; floorFindsLoading &amp;&amp; !floorFinds.length" class="text-sm text-base-content/50 px-1 py-2">Reading the finds…</div>
                <div x-show="!floorFindsError &amp;&amp; !floorFindsLoading &amp;&amp; floorFindsAt &amp;&amp; !floorFinds.length" class="text-sm text-base-content/50 px-1 py-2">No find is logged.</div>
                <ul x-show="floorFinds.length" class="grid gap-x-6 @2xl:grid-cols-2" role="list" aria-label="Finds">
                  <template x-for="f in floorFinds" :key="f.id">
                    <li class="flex flex-col gap-0.5 min-w-0 py-1.5 border-b border-base-300" :data-fab-find="f.id"
                        :class="(findTip &amp;&amp; findTip.id === f.id ? 'bg-primary/5' : '') + (floorFindAt === f.id ? ' ring-1 ring-inset ring-primary rounded' : '')">
                      <div class="flex items-baseline gap-2 min-w-0 px-1">
                        <span class="shrink-0 w-8 font-mono text-xs tabular-nums text-base-content/40" x-text="f.n ? 'F' + f.n : ''" data-fab-find-n></span>
                        <button type="button" @click="findTipToggle(f, $el)" data-fab-find-link data-fab-find-tipper
                           @mouseenter="findTipHover(f, $el)" @mouseleave="findTipLeave()"
                           :aria-expanded="findTip &amp;&amp; findTip.id === f.id &amp;&amp; !findTip.kind ? 'true' : 'false'"
                           class="min-w-0 flex-1 truncate text-left text-sm text-base-content/80 rounded hover:text-primary cursor-pointer [&_strong]:font-semibold [&_strong]:text-base-content"
                           x-html="f.cueHtml" :aria-label="(f.n ? 'F' + f.n + ' ' : '') + f.cuePlain"></button>
                        <span class="shrink-0 font-mono text-xs tabular-nums text-base-content/50" x-text="f.age" :data-title-tip="f.when" data-fab-find-age></span>
                      </div>
                      <div class="flex flex-col min-w-0 ml-10" role="list" :aria-label="'Found for ' + (f.n ? 'F' + f.n : 'this find')" data-fab-find-hits>
                        <template x-for="(h, i) in f.hits" :key="i">
                          <a :href="h.href" @click="floorLink($event, h.href)" data-fab-find-hit role="listitem" :data-kind="h.kind" :data-fab-stays="floorStays(h.href) ? 'yes' : 'no'"
                             class="flex items-baseline gap-1.5 min-w-0 px-1 text-sm rounded cursor-pointer hover:bg-base-200 hover:text-primary">
                            <span class="shrink-0 w-5 text-center" aria-hidden="true"><span x-show="h.glyph" x-text="h.glyph"></span><i x-show="!h.glyph" class="ph text-base-content/50" :class="h.icon"></i></span>
                            <span class="min-w-0 flex-1 truncate"><span :class="h.code ? 'font-mono text-xs' : ''" x-text="h.label"></span><span x-show="h.after" class="text-base-content/60" x-text="' ' + h.after"></span></span>
                            <span x-show="findHitState[h.href] &amp;&amp; findHitState[h.href].label" class="shrink-0 self-center text-xs font-medium" data-fab-find-state
                                  :class="findHitState[h.href] ? findHitState[h.href].tone : ''" x-text="findHitState[h.href] ? findHitState[h.href].label : ''"></span>
                            <i x-show="!floorStays(h.href)" class="ph ph-arrow-up-right shrink-0 self-center text-xs text-base-content/40" data-fab-find-leaves></i>
                          </a>
                        </template>
                        <span x-show="!f.hits.length" class="px-1 text-xs text-base-content/40" data-fab-find-nohits>No hit logged</span>
                        <button type="button" x-show="f.more" data-fab-find-more data-fab-find-tipper
                                @click="findTipToggle(f, $el, 'all')" @mouseenter="findTipHover(f, $el, 'all')" @mouseleave="findTipLeave()"
                                :aria-expanded="findTip &amp;&amp; findTip.id === f.id &amp;&amp; findTip.kind === 'all' ? 'true' : 'false'"
                                class="flex items-baseline gap-1.5 self-start px-1 text-xs text-base-content/50 rounded cursor-pointer hover:text-primary">
                          <span class="shrink-0 w-5" aria-hidden="true"></span><span x-text="'+' + f.more + ' more'"></span>
                        </button>
                      </div>
                      <a x-show="f.asked" :href="f.asked &amp;&amp; f.asked.href" @click="floorLink($event, f.asked &amp;&amp; f.asked.href)" data-fab-find-asked
                         class="flex items-baseline gap-1 min-w-0 ml-10 px-1 text-xs text-base-content/50 rounded cursor-pointer hover:text-primary">
                        <span class="shrink-0">asked in</span>
                        <span x-show="f.asked &amp;&amp; f.asked.emoji" class="shrink-0" aria-hidden="true" x-text="f.asked ? f.asked.emoji : ''"></span>
                        <i x-show="f.asked &amp;&amp; !f.asked.emoji" class="ph shrink-0 self-center" :class="f.asked ? f.asked.icon : ''" aria-hidden="true"></i>
                        <span class="min-w-0 truncate" x-text="f.asked ? f.asked.name : ''"></span>
                      </a>
                    </li>
                  </template>
                </ul>
                <!-- FIND_TIP, the find's panel-tip (findTipToggle). Opened
                     from "+N more", it lists every hit, each pull request and
                     inquiry with its state. Opened from the cue, it holds the
                     find's index, date and whether it was logged live or
                     backfilled, over the owner's words as they asked them. -->
                <template x-teleport="body">
                  <div x-show="findTip &amp;&amp; findTipRow" x-cloak role="dialog" data-fab-find-tip
                       :aria-label="findTipRow ? 'Find: ' + findTipRow.cuePlain : 'Find'"
                       @mouseenter="clearTimeout(_findTimer)" @mouseleave="findTipLeave()"
                       class="fixed z-[2147482950] rounded-xl border border-base-300 bg-base-100 text-base-content shadow-lg overflow-y-auto"
                       :style="findTip ? 'left:' + findTip.x + 'px;top:' + findTip.y + 'px;width:' + findTip.w + 'px;max-height:' + findTip.mh + 'px' : ''">
                    <div x-html="findTipClose"></div>
                    <template x-if="findTipRow &amp;&amp; findTip.list === 'finds' &amp;&amp; findTip.kind === 'all'">
                      <div class="flex flex-col gap-1 p-3 text-sm" data-part="all">
                        <div class="text-xs font-medium text-base-content/60" x-text="(findTipRow.n ? 'F' + findTipRow.n + ': ' : '') + findTipRow.all.length + ' hits'" data-part="all-head"></div>
                        <template x-for="(h, i) in findTipHits" :key="i">
                          <a :href="h.href" @click="floorLink($event, h.href)" :data-kind="h.kind" data-part="hit-row"
                             class="flex items-baseline gap-1.5 min-w-0 -mx-1 rounded px-1 py-0.5 cursor-pointer hover:bg-base-200 hover:text-primary">
                            <span class="shrink-0 w-5 text-center" aria-hidden="true"><span x-show="h.glyph" x-text="h.glyph"></span><i x-show="!h.glyph" class="ph text-base-content/50" :class="h.icon"></i></span>
                            <span class="min-w-0 flex-1 break-words"><span :class="h.code ? 'font-mono text-xs' : ''" x-text="h.label"></span><span x-show="h.after" class="text-base-content/60" x-text="' ' + h.after"></span></span>
                            <span x-show="h.kind === 'pr' || h.kind === 'inquiry'" class="shrink-0 self-center text-xs font-medium" data-part="state"
                                  :class="findHitState[h.href] ? findHitState[h.href].tone : ''"
                                  x-text="findHitState[h.href] ? findHitState[h.href].label : (h.href in findHitState ? '…' : '')"></span>
                            <i x-show="!floorStays(h.href)" class="ph ph-arrow-up-right shrink-0 self-center text-xs text-base-content/40"></i>
                          </a>
                        </template>
                      </div>
                    </template>
                    <template x-if="findTipRow &amp;&amp; findTip.list === 'finds' &amp;&amp; !findTip.kind">
                      <div class="flex flex-col gap-2 p-3 text-sm">
                        <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-base-content/60" data-part="meta">
                          <span x-show="findTipRow.n" class="font-mono tabular-nums" x-text="'F' + findTipRow.n" data-part="n"></span>
                          <span class="font-mono tabular-nums" x-text="findTipRow.when" data-part="when"></span>
                          <span class="flex items-center gap-1" data-part="origin"><i class="ph text-sm" :class="findTipRow.backfill ? 'ph-clock-counter-clockwise' : 'ph-lightning'"></i><span x-text="findTipRow.backfill ? 'Backfilled' : 'Logged live'"></span></span>
                        </div>
                        <p x-show="findTipRow.ask" class="leading-snug break-words pl-2.5 border-l-2 border-base-300 text-base-content/80" x-text="'“' + findTipRow.ask + '”'" data-part="ask"></p>
                      </div>
                    </template>
                    <!-- On a Questions row: from a session's mark, that
                         session's askings; from the cue, every asking, each
                         with its session's emoji. An asking is the owner's
                         words as quoted and its date, linking to its turn. -->
                    <template x-if="findTipRow &amp;&amp; findTip.list === 'questions'">
                      <div class="flex flex-col gap-1 p-3 text-sm" data-part="asks" :data-kind="findTip.kind">
                        <a x-show="findTipMark" :href="findTipMark ? findTipMark.href : ''" @click="floorLink($event, findTipMark &amp;&amp; findTipMark.href)" data-part="asks-head"
                           class="flex items-center gap-1.5 min-w-0 text-xs font-medium text-base-content/60 rounded cursor-pointer hover:text-primary">
                          <span x-show="findTipMark &amp;&amp; findTipMark.emoji" class="text-[13px] leading-none" x-text="findTipMark ? findTipMark.emoji : ''"></span>
                          <i x-show="findTipMark &amp;&amp; !findTipMark.emoji" class="ph text-[17px]" :class="findTipMark ? findTipMark.icon : ''"></i>
                          <span class="min-w-0 truncate" x-text="findTipMark ? findTipMark.word : ''"></span>
                        </a>
                        <div x-show="!findTipMark" class="text-xs font-medium text-base-content/60" data-part="asks-head"
                             x-text="findTipRow.times > 1 ? 'Asked ' + findTipRow.times + ' times in ' + findTipRow.marks.length + (findTipRow.marks.length === 1 ? ' session' : ' sessions') : 'Asked once'"></div>
                        <template x-for="q in (findTipMark ? findTipMark.asks : findTipRow.asks)" :key="q.id">
                          <a :href="q.href" @click="floorLink($event, q.href)" data-part="ask"
                             class="flex items-baseline gap-1.5 min-w-0 -mx-1 rounded px-1 py-0.5 cursor-pointer hover:bg-base-200">
                            <span x-show="!findTipMark" class="shrink-0 w-5 text-center" aria-hidden="true"><span x-show="q.asked &amp;&amp; q.asked.emoji" class="text-[13px] leading-none" x-text="q.asked ? q.asked.emoji : ''"></span><i x-show="!(q.asked &amp;&amp; q.asked.emoji)" class="ph text-[17px] text-base-content/50" :class="q.asked ? q.asked.icon : 'ph-question'"></i></span>
                            <span class="min-w-0 flex-1 break-words leading-snug text-base-content/80" x-text="'“' + q.text + '”'"></span>
                            <span class="shrink-0 font-mono text-xs tabular-nums text-base-content/50" x-text="q.age" :data-title-tip="q.when"></span>
                          </a>
                        </template>
                      </div>
                    </template>
                  </div>
                </template>
              </div>
              <!-- THE QUESTIONS TAB: floor-questions.js (FLOOR_PARTS). -->
              ${FLOOR_PART_PAGE('questions', '@container w-full shrink-0 h-full snap-start snap-always overflow-y-auto overscroll-y-contain p-2', 'data-fab-questions')}
              <!-- THE STAGE PAGE, since 2026-12-08: the app's staged fileset
                   (Alpine.store('browser').stage, the one array the Stage
                   view's bench works on), drawn as the bench draws it, at the
                   floor's width: a card per repo@ref, then a card of local
                   items with a note under its subject, each row marked as the
                   bench marks it (stage.js, the groups and localItems
                   templates). A drop of a file or text on the launcher, or of
                   a link on its Stage ear, stages through the app's intake
                   (app/index.html, takeAppDrop) and opens this page on what
                   landed (showStaged). A row picks the item for the one
                   preview, beside the list when the floor is wide and under it
                   when not: local text as written, a repo file read at its ref
                   with the bench's own client, a binary by its size.
                   THE BAR is the bench's set and bundle verbs as icons: copy
                   the set as one block in the bench's format, copy a stage
                   link, open the Stage view, clear (the bench's broom).
                   SEND stays the bench's, behind its two-tap arm and its
                   folder picker; the page offers the declared inboxes the
                   bench offers (destPills), and a tap aims the bench at one
                   and opens it. Off the app nothing stages, so the page is one
                   link to the app's Stage view.
                   THE RECEPTION CARD leads the page while a link dropped on
                   the launcher's disc, or on the open floor panel, waits on
                   it (receiveDrop). The card is about the thing the link
                   names, not the link (the owner, 2026-12-15 22:07Z): its
                   referent (dropRef, from kits/link-referent.js through the
                   app's dropReferent, with a session's record from the
                   app's dropLookup folded in) as an icon or favicon, a
                   noun, a title, a line of where it lives, a quoted note
                   (a walkthrough's first step, a view's gloss), a file's
                   head, and chips for the view it opens. The whole body is
                   one link: a tap opens the referent (dropCardActions'
                   first). Under it a muted line says it came from a
                   dropped link, as host and path with the address in the
                   tip. The other choices are icons in the card's top
                   corner, clear of the launcher drawn over the panel's
                   bottom corner: Stage, the thing on GitHub or claude.ai,
                   any page's own buttons, and ✕, which puts the card away
                   and stages nothing. One line
                   appears only when the lookup could not answer. Built for
                   inquiries/drop-reception-ty6mwn.md, questions 1 (B),
                   2 (A) and 6 (B). -->
              <div :aria-hidden="bottom === 'stage' ? 'false' : 'true'" data-fab-floor-page="stage" data-slide class="@container w-full shrink-0 h-full snap-start snap-always overflow-y-auto overscroll-y-contain p-2 pb-20" data-fab-stage>
                <div class="flex flex-col gap-2">
                <template x-if="dropCard">
                <article class="relative @3xl:mr-16 rounded-box border border-base-300 bg-base-100 shadow-sm overflow-hidden min-w-0" data-fab-floor-drop :data-kind="dropCard.reading.kind">
                  <a :href="dropCardPrimary?.href || dropCard.uri || null" :target="dropCardPrimary?.how === 'link' ? '_blank' : null" rel="noopener"
                     @click="dropCardPick(dropCardPrimary, $event)" data-fab-drop-primary :data-fab-drop-do="dropCardPrimary?.how === 'link' ? null : dropCardPrimary?.how"
                     :data-fab-drop-elsewhere="dropCardPrimary?.how === 'link' ? '' : null"
                     :aria-label="(dropCardPrimary?.label || 'Open') + ': ' + dropRef.title" :data-title-tip="dropCardPrimary?.tip"
                     class="group flex flex-col gap-2 p-3 pr-2 min-w-0 cursor-pointer hover:bg-base-200/60 focus-visible:outline-2 focus-visible:outline-primary focus-visible:-outline-offset-2">
                    <div class="flex items-start gap-3 min-w-0">
                      <div class="size-11 shrink-0 rounded-box grid place-items-center" data-fab-drop-glyph
                           :class="{ primary: 'bg-primary/15 text-primary', secondary: 'bg-secondary/15 text-secondary', accent: 'bg-accent/15 text-accent', info: 'bg-info/15 text-info',
                                     success: 'bg-success/15 text-success', warning: 'bg-warning/20 text-warning-content', error: 'bg-error/15 text-error' }[dropRef.tone] || 'bg-base-200 text-base-content/70'">
                        <template x-if="dropRef.img &amp;&amp; !dropCard.imgFailed">
                          <img :src="dropRef.img" alt="" class="size-6" @error="dropCard.imgFailed = true">
                        </template>
                        <i x-show="!dropRef.img || dropCard.imgFailed" class="ph text-2xl" :class="dropRef.icon"></i>
                      </div>
                      <div class="min-w-0 flex-1">
                        <div class="flex items-center gap-1.5 min-w-0 text-xs text-base-content/60" :style="{ paddingRight: (1 + dropCardMore.length + dropCard.buttons.length) * 1.75 + 'rem' }">
                          <span class="uppercase tracking-wide font-medium truncate" x-text="dropRef.noun" data-fab-drop-noun></span>
                          <span x-show="dropRef.state" class="badge badge-xs shrink-0 normal-case tracking-normal"
                                :class="{ primary: 'badge-primary', secondary: 'badge-secondary', accent: 'badge-accent', info: 'badge-info', success: 'badge-success', warning: 'badge-warning', error: 'badge-error' }[dropRef.state?.tone] || 'badge-neutral'" x-text="dropRef.state?.label" data-fab-drop-state></span>
                          <i x-show="dropCardBusy" class="ph ph-circle-notch animate-spin shrink-0" aria-label="Looking it up" data-fab-drop-busy></i>
                        </div>
                        <div class="font-semibold leading-snug line-clamp-3 break-words group-hover:text-primary"><span x-text="dropRef.title" data-fab-drop-title></span><i class="ph ml-1 align-[-2px] text-base-content/40 group-hover:text-primary"
                           :class="{ link: 'ph-arrow-up-right', stage: 'ph-tray-arrow-down' }[dropCardPrimary?.how] || 'ph-arrow-right'"></i></div>
                        <div x-show="dropRef.sub" class="text-sm text-base-content/60 truncate" x-text="dropRef.sub" :data-title-tip="dropRef.sub" data-fab-drop-sub></div>
                      </div>
                    </div>
                    <p x-show="dropRef.note" class="border-l-2 border-base-300 pl-2 text-sm text-base-content/80 line-clamp-3 break-words" x-text="dropRef.note" data-fab-drop-note></p>
                    <pre x-show="dropRef.preview" class="max-h-32 overflow-hidden rounded bg-base-200 p-2 font-mono text-xs whitespace-pre text-base-content/80" x-text="dropRef.preview" data-fab-drop-preview></pre>
                    <div x-show="dropCardLookupShown" class="flex items-start gap-1.5 min-w-0 text-sm text-base-content/70" :data-state="dropCard.lookup.state" data-fab-drop-lookup>
                      <i class="ph ph-info text-base text-warning shrink-0 mt-0.5"></i><span class="min-w-0 flex-1" x-text="dropCard.lookup.note"></span>
                    </div>
                    <div x-show="dropRef.chips.length" class="flex flex-wrap items-center gap-1 min-w-0" data-fab-drop-chips>
                      <template x-for="ch in dropRef.chips" :key="ch.icon + ch.label">
                        <span class="badge badge-sm badge-ghost gap-1 max-w-full min-w-0"><i class="ph shrink-0" :class="ch.icon"></i><span class="truncate" x-text="ch.label"></span></span>
                      </template>
                    </div>
                  </a>
                  <div class="flex items-center gap-1 min-w-0 border-t border-base-300 bg-base-200/40 pl-3 pr-16 @3xl:pr-3 py-1 text-xs text-base-content/50" data-fab-drop-source>
                    <i class="ph ph-link-simple shrink-0"></i>
                    <span class="min-w-0 truncate font-mono" x-text="dropCardSource" :data-title-tip="'Dropped link: ' + (dropCard.uri || dropCard.text)" data-fab-drop-uri></span>
                  </div>
                  <div class="absolute top-1.5 right-1.5 flex items-center text-base-content/50" data-fab-drop-choices>
                    <template x-for="a in dropCardMore" :key="a.how + a.label">
                      <a :href="a.how === 'link' ? a.href : null" :target="a.how === 'link' ? '_blank' : null" rel="noopener" role="button"
                         @click="dropCardPick(a, $event)" class="btn btn-ghost btn-xs btn-square cursor-pointer hover:text-primary"
                         :data-fab-drop-do="a.how === 'link' ? null : a.how" :data-fab-drop-elsewhere="a.how === 'link' ? '' : null"
                         :aria-label="a.label" :data-title-tip="a.tip">
                        <i class="ph text-base" :class="a.icon"></i>
                      </a>
                    </template>
                    <template x-for="b in dropCard.buttons" :key="b.id">
                      <button type="button" @click="dropCardDo('page:' + b.id)" class="btn btn-ghost btn-xs btn-square cursor-pointer hover:text-primary" :data-fab-drop-do="'page:' + b.id"
                              :aria-label="b.label" :data-title-tip="b.label">
                        <i class="ph text-base" :class="b.icon"></i>
                      </button>
                    </template>
                    <button type="button" @click="dropCardClose()" class="btn btn-ghost btn-xs btn-square cursor-pointer hover:text-error" aria-label="Put the card away, staging nothing" data-title-tip="Put the card away, staging nothing" data-fab-drop-close>
                      <i class="ph ph-x text-base"></i>
                    </button>
                  </div>
                </article>
                </template>
                <a x-show="!stageHere" :href="appBase + '?view=stage'" data-fab-stage-away
                   class="flex items-center gap-2 min-w-0 rounded-box border border-base-300 p-2 hover:bg-base-200 hover:text-primary cursor-pointer">
                  <i class="ph ph-stack text-xl text-primary shrink-0"></i>
                  <span class="text-sm min-w-0 flex-1">Stage view</span>
                  <i class="ph ph-arrow-square-out text-base text-base-content/50 shrink-0"></i>
                </a>
                <template x-if="stageHere">
                <div class="flex flex-col gap-2 min-w-0">
                  <div class="flex items-center gap-0.5 min-w-0" data-fab-stage-bar>
                    <span class="mr-auto flex items-baseline gap-1.5 px-1 min-w-0 font-mono text-xs text-base-content/60 tabular-nums" data-fab-stage-stat>
                      <span x-show="floorStaged.length" x-text="floorStaged.length + (floorStaged.length === 1 ? ' file' : ' files')" data-fab-stage-count-text></span>
                      <span x-show="floorStageLocalSize" class="truncate" x-text="'· ' + floorStageLocalSize + ' local'"></span>
                    </span>
                    <button type="button" @click="stageCopyAll()" :disabled="!floorStaged.length || !!stageBusy" class="btn btn-ghost btn-sm btn-square cursor-pointer hover:text-primary" data-fab-stage-do="copy" aria-label="Copy the set as one block" data-title-tip="Copy the set as one block, each file under its own header">
                      <i class="ph text-lg" :class="stageBusy ? 'ph-circle-notch animate-spin' : stageDone === 'copy' ? 'ph-check text-success' : 'ph-copy'"></i>
                    </button>
                    <button type="button" @click="stageCopyLink()" :disabled="!floorStaged.length" class="btn btn-ghost btn-sm btn-square cursor-pointer hover:text-primary" data-fab-stage-do="link" aria-label="Copy a stage link" data-title-tip="Copy a stage link that reopens this set (local binaries left out)">
                      <i class="ph text-lg" :class="stageDone === 'link' ? 'ph-check text-success' : 'ph-link'"></i>
                    </button>
                    <button type="button" @click="stageOpenView()" class="btn btn-ghost btn-sm btn-square cursor-pointer hover:text-primary" data-fab-stage-do="view" aria-label="Open the Stage view" data-title-tip="Open the Stage view, the bench: compare, notes, conversions, a git change, a typed destination">
                      <i class="ph ph-arrow-square-out text-lg"></i>
                    </button>
                    <div class="w-px self-stretch bg-base-300 mx-0.5"></div>
                    <button type="button" @click="stageClear()" :disabled="!floorStaged.length" class="btn btn-ghost btn-sm btn-square cursor-pointer hover:text-error" data-fab-stage-do="clear" aria-label="Clear the stage" data-title-tip="Clear the stage">
                      <i class="ph ph-broom text-lg"></i>
                    </button>
                  </div>
                  <div x-show="floorStaged.length &amp;&amp; floorStageInboxes.length" class="flex items-center gap-1 flex-wrap min-w-0" data-fab-stage-send data-at="floor-stage-send">
                    <i class="ph text-base text-base-content/50 shrink-0 px-0.5" :class="stageSending ? 'ph-circle-notch animate-spin' : 'ph-paper-plane-tilt'"
                       data-title-tip="Declared inboxes: tap one, then tap again within 3 seconds to send the set there in one commit"></i>
                    <template x-for="p in floorStageInboxes" :key="p.spec">
                      <button type="button" @click="stageSendTo(p.spec)" :data-fab-stage-inbox="p.spec" :disabled="stageSending"
                              class="btn btn-xs gap-1 font-normal cursor-pointer min-w-0" :class="stageArmed === p.spec ? 'btn-warning' : 'btn-ghost border border-base-300 hover:text-primary'"
                              :aria-label="(stageArmed === p.spec ? 'Tap again to send to ' : 'Send to ') + p.spec"
                              :data-title-tip="stageSendTip(p)">
                        <i class="ph shrink-0" :class="stageArmed === p.spec ? 'ph-paper-plane-tilt' : (p.kind === 'repo' ? 'ph-package text-base-content/60' : 'ph-kanban text-base-content/60')"></i>
                        <span x-text="stageArmed === p.spec ? 'Send ' + floorStaged.length + '?' : p.label"></span>
                        <span x-show="stageArmed !== p.spec" class="font-mono text-base-content/60" x-text="p.dir"></span>
                      </button>
                    </template>
                  </div>
                  <p x-show="stageSendNote" class="px-1 text-xs text-base-content/70 break-words" x-text="stageSendNote" data-fab-stage-sent></p>
                  <div x-show="!floorStaged.length &amp;&amp; !dropCard" class="flex items-center gap-2 px-1 py-2 text-sm text-base-content/50" data-fab-stage-empty>
                    <i class="ph ph-tray-arrow-down text-lg shrink-0"></i><span>Nothing staged</span>
                  </div>
                  <div x-show="floorStaged.length" class="grid gap-2 items-start min-w-0" :class="stageSel ? '@3xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]' : ''">
                  <div class="grid gap-2 grid-cols-[repeat(auto-fill,minmax(min(100%,20rem),1fr))] items-start min-w-0" data-at="floor-stage-list">
                  <template x-for="g in floorStageGroups" :key="g.key">
                    <section class="rounded-box border border-base-300 overflow-hidden min-w-0" :data-fab-stage-group="g.key">
                      <div class="px-2 py-1 bg-base-200/60 font-mono text-sm flex items-center gap-1.5 min-w-0">
                        <i class="ph text-base-content/60 shrink-0" :class="g.icon"></i>
                        <span class="truncate" x-text="g.label" :data-title-tip="g.label"></span>
                        <span class="text-base-content/40 shrink-0 tabular-nums" x-text="'· ' + g.rows.length"></span>
                      </div>
                      <ul role="list" class="p-1 flex flex-col" :aria-label="g.label">
                        <template x-for="r in g.rows" :key="r.key">
                          <li class="min-w-0" :data-fab-staged="r.key">
                            <div class="group flex items-center gap-1 min-w-0 rounded hover:bg-base-200" :class="stageOpen === r.key ? 'bg-base-200' : recentOpened === 'stage:' + r.key ? 'ring-1 ring-primary' : ''">
                              <button type="button" @click="stageGo(r)" :aria-pressed="stageOpen === r.key ? 'true' : 'false'" data-fab-staged-toggle
                                      :data-title-tip="r.local ? 'Read it here' : 'Opens in the page area above: ' + r.label"
                                      class="flex-1 min-w-0 flex items-center gap-1.5 px-1.5 py-1 text-left cursor-pointer hover:text-primary" :class="stageOpen === r.key ? 'text-primary' : ''">
                                <i class="ph text-base shrink-0" :class="r.icon"></i>
                                <span class="truncate font-mono text-sm min-w-0" x-text="r.shown"></span>
                                <span x-show="r.home" class="shrink-0 rounded px-1 text-[0.65rem] font-semibold uppercase tracking-wide bg-base-200 text-base-content/60" x-text="r.home" data-fab-staged-home></span>
                                <span x-show="r.size" class="font-mono text-xs text-base-content/50 tabular-nums shrink-0" x-text="r.size"></span>
                                <i x-show="r.hasNote" class="ph-fill ph-chat-teardrop-text text-sm text-primary shrink-0" data-title-tip="Has a note" data-fab-staged-noted></i>
                              </button>
                              <a x-show="r.href" :href="r.href" target="_blank" rel="noopener" data-fab-staged-gh
                                 class="shrink-0 px-0.5 text-base-content/40 hover:text-primary cursor-pointer" :aria-label="r.label + ' on GitHub'" :data-title-tip="r.label + ' on GitHub'">
                                <i class="ph ph-github-logo text-base"></i></a>
                              <button type="button" @click="stageCopy(r)" x-show="!r.binary" class="btn btn-ghost btn-xs btn-square text-base-content/40 cursor-pointer hover:text-primary" aria-label="Copy this file's text" data-title-tip="Copy this file's text" data-fab-staged-copy>
                                <i class="ph text-base" :class="stageDone === r.key ? 'ph-check text-success' : 'ph-copy'"></i>
                              </button>
                              <button type="button" @click="stageRemove(r)" class="btn btn-ghost btn-xs btn-square text-base-content/40 cursor-pointer hover:text-error" aria-label="Take it off the stage" data-title-tip="Take it off the stage" data-fab-staged-remove>
                                <i class="ph ph-x text-base"></i>
                              </button>
                            </div>
                          </li>
                        </template>
                      </ul>
                    </section>
                  </template>
                  </div>
                  <!-- ONE PREVIEW, beside the list from 48rem and under it
                       below that, so the list keeps its shape while an item
                       is read (house style rules 11 and 12). -->
                  <template x-for="r in (stageSel ? [stageSel] : [])" :key="r.key">
                    <section class="rounded-box border border-base-300 overflow-hidden min-w-0" :data-fab-stage-preview="r.key">
                      <div class="px-2 py-1 bg-base-200/60 flex items-center gap-1.5 min-w-0">
                        <i class="ph text-base shrink-0" :class="r.icon"></i>
                        <span class="truncate font-mono text-sm min-w-0 flex-1" x-text="r.label" :data-title-tip="r.label"></span>
                        <span x-show="r.size" class="font-mono text-xs text-base-content/50 tabular-nums shrink-0" x-text="r.size"></span>
                        <button type="button" @click="stageOpen = ''" class="btn btn-ghost btn-xs btn-square text-base-content/50 cursor-pointer hover:text-primary" aria-label="Close the preview" data-title-tip="Close the preview" data-fab-stage-preview-close>
                          <i class="ph ph-x text-base"></i>
                        </button>
                      </div>
                      <div class="p-1" data-fab-staged-body>
                        <span x-show="r.binary" class="block px-1 py-1 font-mono text-xs text-base-content/60" x-text="'binary · ' + r.size"></span>
                        <span x-show="!r.binary &amp;&amp; stageTexts[r.key] == null &amp;&amp; !r.local" class="loading loading-dots loading-sm text-base-content/40 m-1"></span>
                        <pre x-show="stagePreview(r) != null" class="max-h-96 overflow-auto whitespace-pre-wrap break-all rounded bg-base-200 p-2 font-mono text-sm" x-text="stagePreview(r)" data-fab-staged-text></pre>
                      </div>
                    </section>
                  </template>
                  </div>
                </div>
                </template>
                </div>
              </div>
              <!-- THE TRAFFIC PAGE: the Traffic view (alpineComponents/
                   traffic-view.js), this page's calls since it loaded and the
                   work that made them under the browser's lane and the GitHub
                   counter, read from gh-boot's ledgers in memory and this
                   browser's localStorage; it fetches nothing. Mounted by x-if
                   only while the page shows, so a closed page holds no
                   listener and no clock. Off the app the view and its kits
                   load on first opening (_floorTrafficLoad). In a readable
                   toss it reads the tossed page's ledgers
                   (_floorTrafficSource). -->
              <div :aria-hidden="bottom === 'traffic' ? 'false' : 'true'" data-fab-floor-page="traffic" data-slide class="@container w-full shrink-0 h-full snap-start snap-always overflow-y-auto overscroll-y-contain p-2" data-fab-floor-traffic>
                <div x-show="bottom === 'traffic' &amp;&amp; !floorTrafficReady" class="flex items-center gap-2 px-1 py-2 text-sm text-base-content/50" data-fab-floor-traffic-loading>
                  <span x-show="!floorTrafficError" class="loading loading-spinner loading-xs"></span>
                  <span x-text="floorTrafficError || 'Loading…'"></span>
                </div>
                <template x-if="bottom === 'traffic' &amp;&amp; floorTrafficReady">
                  <div class="h-full px-1" x-data="trafficView({ embedded: true, source: () => _floorTrafficSource() })" data-fab-floor-traffic-view></div>
                </template>
              </div>
              </div>
              <!-- THE DOCKED PAGE's column (floorDockSet): beside the track
                   from 640px, below it under that, headed by the page's name
                   and an undock. The page itself moves in and out of
                   floorDockHost. -->
              <div x-show="floorDock &amp;&amp; FLOOR_SUBJECTS.includes(bottom)" data-fab-floor-dock
                   class="flex-1 basis-0 min-h-0 min-w-0 flex flex-col border-base-300 max-sm:border-t sm:border-l">
                <div class="shrink-0 flex items-center gap-1 h-5 pointer-coarse:h-6 pl-2 pr-0.5 bg-base-200 text-xs font-semibold text-base-content/70">
                  <i class="ph ph-push-pin text-sm"></i><span class="min-w-0 truncate" x-text="floorDockLabel" data-fab-floor-dock-label></span>
                  <button type="button" @click="floorUndock()" data-fab-floor-undock aria-label="Undock: put this page back on the track" data-title-tip="Undock: put this page back on the track"
                          class="${FOOT_BTN} ml-auto"><i class="ph ph-push-pin-slash text-sm"></i></button>
                </div>
                <div x-ref="floorDockHost" data-fab-floor-dock-host class="flex-1 min-h-0 flex"></div>
              </div>
            </div>
          </template>
          <!-- THE DOCK DRAG's cue (floorDragAt): the panel's body outlined as
               the drop zone, solid once the pointer is over it, and a copy of
               the pill under the pointer. -->
          <template x-if="floorDockDrag">
            <div class="absolute inset-0 z-20 pointer-events-none">
              <div class="absolute inset-x-2 bottom-2 top-8 rounded-box border-2 border-dashed grid place-items-center text-sm font-semibold"
                   :class="floorDockDrag.over ? 'border-primary bg-primary/10 text-primary' : 'border-base-content/30 text-base-content/50'" data-fab-floor-dock-zone>
                <span class="flex items-center gap-1"><i class="ph ph-push-pin text-base"></i><span x-text="floorDockDrag.label"></span></span>
              </div>
              <span class="absolute -translate-x-1/2 -translate-y-1/2 h-5 px-2 rounded-full flex items-center bg-blue-900 text-blue-50 text-xs font-semibold shadow-lg"
                    :style="{ left: floorDockDrag.x + 'px', top: floorDockDrag.y + 'px' }" x-text="floorDockDrag.label" data-fab-floor-dock-ghost></span>
            </div>
          </template>
          <!-- THE NOTES TAB, outside the x-if: the annotator's card must
               outlive a panel body that has not been built yet, as it outlived
               the sidebar's when it docked there (until 2026-11-28). The tab
               writes a note while the page stays in view at its full width.
               The composer is the default view; an aim from the menu's Note
               row docks the annotator's card (kits/annotate.js) here and shows
               it instead, and the toolbar's Note / Set switch moves between
               the two. -->
          <div x-show="bottom === 'notes'" class="flex-1 min-h-0 flex flex-col" data-fab-notes>
            <!-- THE NOTE DOCK, where kits/annotate.js draws its card when an
                 aim from the launcher menu starts it (openAnnotate hands this
                 element over as the kit's host). Nothing inside it in the
                 template, so :empty hides it while the annotator is off. Not
                 clipped: the card's aim menu opens upward over the page. -->
            <div x-ref="noteDock" data-fab-note-dock x-show="notesView === 'card'"
                 class="flex-1 min-h-0 overflow-y-auto overscroll-contain empty:hidden"></div>
            <!-- Where the card waits while the composer writes: the kit is on
                 (it holds the set and paints the highlights), its card unseen. -->
            <div x-ref="noteHold" data-fab-note-hold class="hidden"></div>
            <form x-show="notesView !== 'card' || !annDocked" @submit.prevent="saveNote()" class="flex-1 min-h-0 overflow-y-auto overscroll-contain p-2.5 flex flex-col gap-2" data-fab-note-form>
              <div class="flex items-center gap-1" role="group" aria-label="Note target">
                <span class="text-[13px] text-base-content/60 mr-1">Note on</span>
                <button x-show="noteItemSubject" type="button" @click="noteScope = 'item'; noteSync()"
                        :aria-pressed="noteScope === 'item' && !!noteItemSubject" class="btn btn-ghost btn-xs"
                        :class="noteScope === 'item' && noteItemSubject ? 'bg-primary/10 text-primary' : ''">Item</button>
                <button type="button" @click="noteScope = 'page'; noteSync()" :aria-pressed="noteScope === 'page' || !noteItemSubject"
                        class="btn btn-ghost btn-xs" :class="noteScope === 'page' || !noteItemSubject ? 'bg-primary/10 text-primary' : ''">Page</button>
                <span class="min-w-0 truncate text-sm font-semibold ml-1" data-fab-note-subject x-text="noteChoice.label"></span>
              </div>
              <!-- A note on a user call may vote on its recommendation
                   (the vote field of kits/notes.js); a second tap lets the vote go. -->
              <div x-show="noteOnCall" class="flex items-center gap-1" role="group" aria-label="Vote on the recommendation" data-fab-note-vote>
                <span class="text-[13px] text-base-content/60 mr-1">The recommendation</span>
                <template x-for="v in ['up', 'down']" :key="v">
                  <button type="button" @click="noteVote = noteVote === v ? '' : v" :aria-pressed="noteVote === v" :data-vote="v"
                          :aria-label="v === 'up' ? 'Vote up' : 'Vote down'" class="btn btn-ghost btn-xs btn-square"
                          :class="noteVote === v ? (v === 'up' ? 'bg-success/20 text-success' : 'bg-error/15 text-error') : ''">
                    <i class="ph" :class="v === 'up' ? 'ph-thumbs-up' : 'ph-thumbs-down'"></i></button>
                </template>
              </div>
              <template x-if="noteQuote">
                <div class="flex items-start gap-1.5">
                  <blockquote class="flex-1 min-w-0 border-l-4 border-warning pl-2 text-sm italic leading-snug text-base-content/80 line-clamp-2" x-text="noteQuote"></blockquote>
                  <button type="button" @click="noteDropQuote()" class="btn btn-ghost btn-xs btn-square shrink-0" aria-label="Drop quoted passage">
                    <i class="ph ph-x"></i>
                  </button>
                </div>
              </template>
              <textarea x-ref="noteTa" data-fab-note-ta x-model="noteText" @input="noteMsg = ''; noteError = false; noteRemember(); noteGrow()"
                        @focus="noteViewportFit()"
                        @keydown.enter="if ($event.metaKey || $event.ctrlKey) { $event.preventDefault(); saveNote(); }"
                        rows="2" placeholder="Write a note" aria-label="Note"
                        class="textarea textarea-bordered w-full text-base leading-relaxed resize-none focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary"></textarea>
              <div class="flex items-center gap-2 min-h-10">
                <button type="submit" :disabled="!!(!noteText.trim() || noteSaving)" class="btn btn-primary btn-soft btn-sm" x-text="noteSaving ? 'Saving…' : 'Save note'"></button>
                <button type="button" x-show="noteText || noteQuote" @click="noteClear()" class="btn btn-ghost btn-sm">Clear</button>
                <span x-show="noteMsg" x-text="noteMsg" class="text-[13px] min-w-0 truncate" :class="noteError ? 'text-error' : 'text-success'" role="status"></span>
              </div>
            </form>
          </div>
          <!-- THE FOOTER, since 2026-12-08 (the owner): the tools as icon
               buttons, along the panel's bottom edge for as long as the panel
               is open, the one showing marked as a pill is, and on the right
               the verbs of the tool showing. It replaced the gear and the
               subheader it opened, so Peek is always offered: its button
               starts Peek when none runs, and shows it when one does. It sits
               over the iPhone's home indicator, so it pads by the safe area. -->
          <div data-fab-floor-footer role="tablist" aria-label="Floor panel tools"
               class="relative z-10 shrink-0 box-content h-5 pointer-coarse:h-6 pb-[env(safe-area-inset-bottom)] flex items-center gap-1 pl-2 pr-0.5 bg-base-200 text-base-content border-t border-base-300 select-none">
            ${FLOOR_TOOLS.map(t => FLOOR_TOOL(t.key, t.icon, t.label, t.click, t.extra, t.attrs)).join('')}
            <div class="ml-auto flex items-center gap-0.5 pointer-coarse:gap-2">
              <!-- THE PROBE'S VERB, beside the reading it acts on. It is
                 here because a phone cannot press the chord that reaches it:
                 Hold freezes the trace so it can be read. Filing moved to the
                 Snapshot row over the reading (2026-12-06), which files the
                 same capture with the reader's note. There is no Off and no
                 Move here: leaving the view turns an unheld probe off, and a
                 drag on the panel's header takes it off what it covers (the
                 owner asked for both buttons gone, 2026-12-03). The keys still
                 reach both. -->
            <template x-if="bottom === 'probe' &amp;&amp; probeArmed">
              <div class="flex items-center gap-0.5 pointer-coarse:gap-2">
                <button @click="probeVerb('hold')" :aria-label="probeHeld ? 'Resume the trace' : 'Hold the trace'" data-fab-probe-hold
                        class="${FOOT_BTN}" :class="probeHeld ? '!bg-primary/15 !text-primary' : ''"
                        :data-title-tip="probeHeld ? 'Let the trace run again' : 'Freeze the trace so it can be read'">
                  <i class="ph text-sm" :class="probeHeld ? 'ph-play' : 'ph-pause'"></i>
                </button>
              </div>
            </template>
            <!-- THE BRIDGE TEST, an instrument beside the probe's: it sends a
                 shortcuts:// link that logs its own arrival, and says so when
                 nothing takes it (runShortcutRow). An anchor, so the system
                 sees a real link tapped. Offered whether or not a probe runs. -->
            <a x-show="bottom === 'probe'" :href="bridgeUrl" @click="runShortcutRow($event, bridgeUrl)"
               class="${FOOT_BTN}" data-fab-bridge aria-label="Test the bridge"
               data-title-tip="Test the bridge: send a shortcuts:// link and log its arrival; says so if nothing takes it">
              <i class="ph ph-broadcast text-sm"></i>
            </a>
            <button x-show="bottom === 'notes' &amp;&amp; annOn &amp;&amp; annDocked" @click="notesView = notesView === 'card' ? 'compose' : 'card'"
                    class="${FOOT_BTN}" data-fab-notes-switch
                    :aria-label="notesView === 'card' ? 'Write a single note' : 'Show the annotation set'"
                    :data-title-tip="notesView === 'card' ? 'Write a single note' : 'Show the annotation set'">
              <i class="ph text-sm" :class="notesView === 'card' ? 'ph-note-pencil' : 'ph-stack'"></i>
            </button>
            <button x-show="bottom === 'console' &amp;&amp; consoleLogs.length" @click="clearConsole()"
                    class="${FOOT_BTN}" data-title-tip="Clear console" aria-label="Clear console">
              <i class="ph ph-trash text-base"></i>
            </button>
            </div>
          </div>
        </div>
        </div>

        <!-- Off-canvas drawer inside a viewport-clipping wrapper. When closed
             the panel is translated off-screen to the right; a FIXED off-canvas
             element is not clipped by body overflow, so on mobile it widens the
             layout viewport and the whole page zooms out (renders small). Making
             the panel an ABSOLUTE child of a fixed inset-0 overflow-hidden layer
             clips the off-screen part, so the layout stays at device width.

             Above the swipe deck's takeover (z-70) and below the launcher, the
             order it has always had relative to that. Raised from 50 on
             2026-08-14: once the deck announces its subject the drawer is
             describing the file on screen, and a drawer behind the thing it
             describes is a coupling nobody can reach. -->
        <div class="fixed inset-0 z-[75] overflow-hidden pointer-events-none" data-fab-viewport>
        <!-- On sm and wider, while the floor panel is up, the drawer ends
             at the panel's top edge (--fab-floor, the splitter's height),
             since the panel spans the window's width. -->
        <div class="absolute inset-y-0 right-0 flex flex-col transition-transform duration-300 ease-out pointer-events-none"
             :class="(open ? 'translate-x-0' : 'translate-x-full') + (bottom ? ' sm:bottom-[var(--fab-floor)]' : footerOn ? ' ${FOOTER_CLEAR}' : '')"
             :style="{ '--fab-floor': bottomPct + '%' }"
             style="width: 22rem; max-width: 92vw;">
          <!-- overscroll-contain on the panel as well as on each pane inside
               it: a gesture that reaches the end of a scroll must not hand the
               rest to the document, because a document that scrolls at its top
               edge inside a sheet-presented in-app browser is the gesture that
               dismisses the sheet. That is a native gesture and a page cannot
               switch it off; keeping the scroll chain out of the document is
               the part a page can do. -->
          <!-- Built on the FIRST OPEN, not at mount (x-if on opened): the launcher is
               on every page, the drawer on few of them, and this body is 121 KB of
               template with ~330 bindings and a nested path picker. -->
          <template x-if="opened">
          <!-- CRUMBS ALONG THE WALK. The drawer's construction is where an
               iPhone loses the web process (measured 2026-09-08: every stage of
               toggle() finished inside ten milliseconds, then the tab died
               before $nextTick could fire, which puts the death inside this
               x-if's build). Alpine walks the tree in document order and runs
               x-init as it reaches each node, so these turn the walk itself
               into a trail: the last one written names the section the build
               did not get past. They cost one function call each. -->
          <div x-init="_crumbD('d:body')"
               class="flex-1 min-h-0 bg-base-100 border-l border-base-300 shadow-2xl flex flex-col pointer-events-auto overscroll-contain">
            <!-- WHICH LAYER, above the tabs rather than inside one of them.

                 A page reaches the screen through a stack of frames: a toss is
                 the renderer over the page, the app view is the app over both,
                 a nested toss is four. Every tab below is a LENS on one of
                 them, so the layer is the drawer's subject and the tabs are
                 readings of it. It shipped inside the Render tab first, which
                 read as though the layer were a Render setting and left Inspect
                 and Traffic with no statement of what they were inspecting.

                 THE PLACEMENT DECIDES THE ONE-ROW CASE, which is why it moved
                 rather than being copied. Inside a tab this was a control, so a
                 single row was a chooser that could not choose and was hidden.
                 Up here it is the subject line, so one row is a LABEL and is
                 always shown: a header that disappears on the ordinary case
                 makes the drawer jump between two shapes, and the tabs that are
                 not Render would lose the only thing naming their subject.

                 Short form on purpose. This band carries a filename and a role;
                 the Render tab's identity block below carries the repo and the
                 full path. Three bands above a phone's tab body is the budget,
                 so the label form is one line rather than a row of buttons.

                 SELECTION AND SEALED MUST NOT SHARE THE OPACITY CHANNEL.
                 The unselected rows were dimmed with a hover that restored
                 them, which is fine with a mouse and wrong on the device this
                 drawer is mostly read on: with no hover, every row you are not
                 on sits permanently at 60% and reads as disabled, which is the
                 same thing the genuinely sealed row says. Selection is carried
                 by the raised background and the ring; dimming is left to mean
                 one thing, that a row cannot be tapped.

                 :disabled TAKES !! AND THAT IS NOT DEFENSIVE STYLE. Alpine's
                 x-bind coerces an undefined result to '' whenever the
                 expression contains a dot, and '' is not one of the three
                 values bind() treats as absent, so a boolean attribute gets
                 SET. readLayers stamps a sealed flag only on a sealed row, so
                 L.sealed on every other row was undefined, became '', and
                 disabled the button: every row in the strip, the selected one
                 included, was unclickable from the day it shipped. The unit
                 tests call selectLayer on the component and so never touched a
                 button; fab-layer-strip.mjs drives the real one.

                 Each row keeps its own off-ref mark. The launcher is one glyph
                 and follows the selected layer, so without a mark per row a
                 layer sitting on branch code could hide behind a neutral button
                 two levels up. That mark still WINS the glyph slot, and what it
                 wins it from is now an identity rather than a placeholder: a
                 row at its default ref used to spend the slot on a 25%-opacity
                 circle carrying nothing, which left two rows reading app and
                 app.html with no way to tell which one was the app you are
                 standing in. See layerIcon. -->
            <div x-show="layers.length" class="shrink-0 border-b border-base-300 bg-base-200/50 px-1.5 py-1">
              <template x-if="layers.length > 1">
                <div class="flex items-stretch gap-0.5">
                  <template x-for="(L, i) in layers" :key="i">
                    <button @click="selectLayer(i)" :disabled="!!L.sealed" :data-title-tip="layerTitle(L)"
                            class="min-w-0 flex-1 rounded px-1.5 py-0.5 text-left transition-colors"
                            :class="[i === layerIndex ? 'bg-base-100 shadow-sm ring-1 ring-[var(--color-primary)]/40'
                                                      : 'hover:bg-base-content/10',
                                     L.sealed ? 'opacity-50 cursor-not-allowed' : '']">
                      <span class="flex items-center gap-1">
                        <i class="ph shrink-0 text-[11px]" :class="layerIcon(L)"></i>
                        <span class="min-w-0 truncate font-mono text-[11px] font-semibold"
                              x-text="layerLabel(L)"></span>
                      </span>
                      <span class="block truncate text-[9px] uppercase tracking-wide text-base-content/40"
                            x-text="layerCaption(L)"></span>
                    </button>
                  </template>
                </div>
              </template>
              <!-- One layer: a line, not a control. Same three facts in the
                   same order, so the eye lands in the same place either way. -->
              <template x-if="layers.length === 1">
                <div class="flex items-center gap-1.5 px-1 py-0.5">
                  <i class="ph shrink-0 text-[11px]" :class="layerIcon(layers[0])"></i>
                  <span class="min-w-0 truncate font-mono text-[11px] font-semibold"
                        x-text="layerLabel(layers[0])"></span>
                  <span class="shrink-0 text-[9px] uppercase tracking-wide text-base-content/40"
                        x-text="layerCaption(layers[0])"></span>
                </div>
              </template>
            </div>

            <header class="px-2 py-1.5 border-b border-base-300 flex items-center justify-between gap-2 shrink-0">
              <!-- ONE LABEL, IN A FIXED SLOT, AND THE ICONS NEVER MOVE.
                   Five tabs of icon-plus-label do not fit a 22rem drawer on a
                   390px phone; measured, four already filled it edge to edge,
                   and the comment this replaces recorded the last time width
                   was bought (dropping Render's branch count, which had bought
                   room for Traffic's label after it hid below 400px). That
                   ratchet had one notch left and Text was the fifth tab.
                   Scrolling was the standing fallback and is the wrong answer:
                   a strip with no scroll affordance hides a whole tab behind a
                   gesture nobody performs, and the tab most likely to be hidden
                   is the newest, which is the one nobody knows to look for. The
                   overflow rule stays as a floor (a long theme font, a 320px
                   viewport) rather than as the plan.
                   The first fix put the label INSIDE the selected button, which
                   fits and is still wrong: the label grows in whichever button
                   is active, so every icon to its right shifts on every tap and
                   the strip reflows under the finger that just used it. A tab
                   strip is a spatial memory (the third icon is Traffic, always),
                   and one that rearranges itself cannot be one.
                   So the label sits in its own slot at the LEFT, at a fixed
                   width, naming whichever tab is selected. The icons after it
                   hold one set of coordinates for the life of the strip, no
                   matter which is active or how long its name is. Reading order
                   follows: what you are looking at, then what you could switch
                   to. The slot is sized to the longest label rather than to its
                   content, since a slot that resizes is the same bug moved one
                   element to the left.
                   The label is not a control and must not read as one: no
                   button styling, no hit target. It takes the selected icon's
                   colour, which is what ties the two together and is the whole
                   reason the icon keeps its pill.
                   Data-driven because a hand-written button per tab is how five
                   copies of one class string drift, and because the pane list
                   below now has to stay in step with exactly these keys. -->
              <div class="flex items-center gap-1.5 min-w-0">
                <span class="shrink-0 text-[13px] font-semibold text-primary truncate"
                      style="width: 3.9rem" x-text="tabLabel"></span>
                <div class="flex items-center gap-0.5 min-w-0 overflow-x-auto" role="tablist">
                  <template x-for="t in TABS" :key="t.key">
                    <button @click="setTab(t.key)" :data-title-tip="t.label" :aria-label="t.label"
                            :aria-selected="activeTab === t.key" role="tab"
                            class="flex items-center px-1.5 py-1 rounded transition-colors shrink-0"
                            :class="activeTab === t.key ? 'bg-primary/10 text-primary' : 'text-base-content/60 hover:bg-base-200'">
                      <i class="ph text-base" :class="t.icon"></i>
                    </button>
                  </template>
                </div>
              </div>
              <div class="flex items-center gap-1 shrink-0">
                <button x-show="activeTab === 'inspect'" @click="detect()" class="btn btn-ghost btn-xs btn-square" data-title-tip="Rescan page" aria-label="Rescan">
                  <i class="ph ph-arrows-clockwise"></i>
                </button>
                <button x-show="activeTab === 'traffic'" @click="refreshTraffic()" class="btn btn-ghost btn-xs btn-square" data-title-tip="Re-read the meters" aria-label="Re-read">
                  <i class="ph ph-arrows-clockwise"></i>
                </button>
              </div>
            </header>


            <!-- A Web Tools version was asked for and the loader booted another.
                 Says so plainly: the silent version of this sends you hunting
                 for branch behavior in default-branch code. Outside a toss the
                 ask is ?use= in the address bar; inside one it is what the
                 renderer resolved for the framed page (see frameLib), and the
                 same check marks the layer in the strip above. -->
            <div x-show="ignoredUse" class="shrink-0 flex items-start gap-2 px-2.5 py-1.5 bg-error/10 border-b border-error/30 text-[13px]">
              <i class="ph ph-warning-octagon text-error shrink-0 mt-0.5"></i>
              <span class="min-w-0">
                <span class="font-semibold"><span x-text="viaToss ? 'Web Tools ' : '?use='"></span><span class="font-mono" x-text="ignoredUse"></span><span x-text="viaToss ? ' expected.' : ' ignored.'"></span></span>
                <span x-text="viaToss ? 'The loader in the framed page booted' : 'The boot block of this page pins the ref itself, so you are running'"></span>
                <span class="font-mono font-semibold" x-text="loaderRef"></span>.
              </span>
            </div>

            <!-- Traffic's compact readout: load weight, API calls and remaining quota. -->
            <button x-show="activeTab === 'traffic' && trafficLine" @click="activeTab = 'traffic'; refreshTraffic()"
                    class="shrink-0 w-full flex items-center gap-1.5 px-2.5 py-1 border-b text-left transition-colors"
                    :class="trafficHot ? 'bg-warning/10 border-warning/30 hover:bg-warning/20' : 'bg-base-200/40 border-base-300 hover:bg-base-200'"
                    :data-title-tip="'This load: ' + trafficLoadTitle">
              <i class="ph ph-arrows-down-up text-[13px] shrink-0"
                 :class="trafficHot ? 'text-warning' : 'text-base-content/40'"></i>
              <span class="font-mono text-[12px] tabular-nums truncate"
                    :class="trafficHot ? 'text-warning' : 'text-base-content/60'"
                    x-text="trafficLine"></span>
            </button>

            <div class="flex-1 min-h-0 flex flex-col overflow-hidden">
              <!-- Repository, branch, pinned commit and file, in address order. -->
              <div x-init="_crumbD('d:render-head')" x-show="activeTab === 'render'" class="shrink-0">
              <!-- THE REF BAR: which ref this view is rendered at, and the way to
                   another one. It replaces two things that used to be separate and
                   were both worse for it.
                   It replaces the escape BANNER, which was warning-tinted, said
                   "Previewing <ref>", and did nothing when tapped. A bar naming
                   the current selection is exactly the shape of a picker, so not
                   being one read as a dead control; its branch name is one now,
                   and it is present at the default branch too, where the banner was hidden
                   and the question "what am I looking at" went unanswered.
                   It replaces the branch LIST that filled the tab below, whose
                   rows selected a ref and then waited for a ✓ on the row to
                   confirm. Two taps is the shape of a dangerous operation, and
                   this one navigates a preview: the cost of a wrong tap is the
                   back button. One tap goes. What the list was occupying, the
                   whole body of the tab, is now the branch's guide (below). -->
              <!-- The repository opens the broad browser; the file row below
                   stays within the displayed revision. -->
              <div class="relative shrink-0 border-b border-base-300 bg-base-100 px-2.5 py-1.5 z-30"
                   @click.outside="ghMenu = false" data-render-identity>
                <div class="flex items-center gap-1.5">
                  <button type="button" @click.stop="subjectLocal || toggleRepoPicker()" data-render-repo-toggle
                          :disabled="subjectLocal || !repo" :aria-expanded="repoPickerOpen"
                          :aria-label="repo ? 'Browse repositories, starting with ' + repo : subjectLabel"
                          class="group/id flex min-w-0 flex-1 items-center gap-1.5 text-left"
                          :class="subjectLocal && 'cursor-default'">
                    <span class="min-w-0 flex-1 truncate font-mono text-sm font-bold group-hover/id:text-primary transition-colors"
                          x-text="repo || subjectLabel || 'Source unknown'"></span>
                    <i x-show="!subjectLocal" class="ph shrink-0 text-xs opacity-40"
                       :class="repoPickerOpen ? 'ph-caret-up' : 'ph-caret-down'"></i>
                  </button>
                    <button x-show="repo" @click="toggleGhMenu()"
                            :data-title-tip="'GitHub links for ' + repo + ' at ' + viewingRef"
                            aria-label="GitHub links"
                            class="mt-0.5 shrink-0 flex items-center gap-0.5 opacity-40 hover:opacity-90 transition-opacity">
                      <i class="ph ph-github-logo text-base"></i>
                      <i class="ph text-[10px]" :class="ghMenu ? 'ph-caret-up' : 'ph-caret-down'"></i>
                    </button>
                </div>
                <div x-show="subjectLocal" class="font-mono text-[12px] text-base-content/60">not in a repo</div>
                <!-- Host refs wrap the nested component so the FAB owns the ref.
                     Keyed mounts discard a tree when the repository or ref changes. -->
                <div x-ref="repoPicker" @path-pick="renderRepoPicked($event.detail)">
                  <template x-for="pickerKey in (pickerReady &amp;&amp; repo &amp;&amp; !subjectLocal ? [repo + '@' + viewingRef] : [])" :key="pickerKey">
                    <div x-data="pathPicker({ trigger: false, dense: true, gh: () => self.pickerGh(), roots: () => self.pickerRoots(), startRepo: () => self.repo })"></div>
                  </template>
                </div>
                  <div x-show="ghMenu" x-cloak
                       class="absolute right-2 top-full z-30 mt-0.5 w-60 max-h-[60vh] overflow-y-auto overscroll-contain rounded-box border border-base-300 bg-base-100 shadow-xl py-1">
                    <div class="px-3 pb-1 text-[11px] font-mono uppercase tracking-wider text-base-content/40 truncate"
                         x-text="'at ' + viewingRef"></div>
                    <template x-for="r in ghRows" :key="r.key">
                      <a :href="r.url" target="_blank" rel="noopener" @click="ghMenu = false"
                         class="flex items-center gap-2 px-3 py-1.5 text-[13px] hover:bg-base-200 transition-colors">
                        <i class="ph shrink-0 opacity-60" :class="r.icon"></i>
                        <span class="truncate" x-text="r.label"></span>
                      </a>
                    </template>
                  </div>
              </div>

              <div x-show="!subjectLocal" class="relative shrink-0 border-b text-[13px] z-20" data-render-version
                   :class="offRef ? 'bg-warning/10 border-warning/30' : 'bg-base-200/50 border-base-300'">
                <!-- WHERE THIS VIEW STANDS, as rows (owner, 2026-11-03: layout
                     6.1 of six rounds of mockups). The first row is the LINE, the
                     branch this view belongs to, with ↑ and ↓ against the default
                     branch and an ✕ that goes to it. A pinned commit sits indented
                     under its line, as a commit sits on a branch, with ↓ against
                     the line's latest and an ✕ that unpins it. The default branch
                     is never drawn as the line's parent, since it is a branch too,
                     and there is no house: that icon belongs to the home repo. The
                     bar says where the view stands and nothing more (owner,
                     2026-11-03: "a breadcrumb path is not exactly a kitchen
                     sink"), so a PR's title is the guide's, below, and the
                     branch row's 🌿 opens the branch's page. The branch name
                     opens the branches with another version of this page. Only
                     the 🌿 and the two ✕ buttons carry tips. See refPinned. -->
                <div class="flex flex-col gap-0.5 px-2.5 py-1.5 text-[12px] leading-5" data-ref-bar>
                  <div x-show="!refPinned || refLine" class="flex items-center gap-1 min-w-0">
                    <button type="button" @click="toggleRefMenu()" data-ref-toggle
                            aria-label="Branches with another version of this page"
                            class="min-w-0 inline-flex items-center gap-1 rounded -mx-1 px-1 hover:bg-base-content/10">
                      <i class="ph ph-git-branch shrink-0 text-[13px] opacity-70"></i>
                      <span class="truncate font-mono font-semibold" x-text="refLine || viewingRef"></span>
                    </button>
                    <template x-if="refLineStanding">
                      <span class="shrink-0 flex items-center gap-1 font-mono text-[11px]" data-ref-line-standing>
                        <span :class="refLineStanding.ahead ? 'text-success' : 'opacity-40'" x-text="'↑' + refLineStanding.ahead"></span>
                        <span :class="refLineStanding.behind ? 'text-warning' : 'opacity-40'" x-text="'↓' + refLineStanding.behind"></span>
                      </span>
                    </template>
                    <a x-show="refLine && refLine !== (defaultBranch || 'main')" :href="branchPageUrl" target="_blank" rel="noopener" data-ref-branch-page
                       aria-label="Branch page" data-title-tip="Branch page"
                       class="shrink-0 inline-flex items-center justify-center size-5 rounded-full text-[12px] hover:bg-base-content/10"><span aria-hidden="true">🌿</span></a>
                    <button x-show="offRef && refLine && refLine !== (defaultBranch || 'main')" type="button" @click="returnToLive()" data-ref-leave
                            :aria-label="'Go to ' + (defaultBranch || 'main')" :data-title-tip="'Go to ' + (defaultBranch || 'main')"
                            class="shrink-0 inline-flex items-center justify-center size-5 rounded-full hover:bg-base-content/10">
                      <i class="ph ph-x text-[11px] opacity-60"></i>
                    </button>
                  </div>
                  <template x-if="refPinned">
                    <div class="flex items-center gap-1 min-w-0" data-ref-pin>
                      <span x-show="refLine" class="shrink-0 font-mono opacity-25 pl-[3px]">└</span>
                      <i class="ph-fill ph-push-pin shrink-0 text-[11px] text-warning"></i>
                      <span class="shrink-0 font-mono font-semibold" x-text="'@' + refSha"></span>
                      <template x-if="refPinStanding">
                        <span class="shrink-0 font-mono text-[11px]" data-ref-pin-standing
                              :class="refPinStanding.kind === 'behind' ? 'text-warning' : 'font-sans opacity-50'"
                              x-text="refPinStanding.text"></span>
                      </template>
                      <span x-show="newerChecked" class="shrink-0 text-[11px] opacity-40" data-ref-pin-checked
                            data-title-tip="When this view last asked its branch for newer commits" x-text="newerChecked"></span>
                      <button type="button" @click="unpin()" data-ref-unpin
                              :aria-label="unpinLabel" :data-title-tip="unpinLabel"
                              class="shrink-0 inline-flex items-center justify-center size-5 rounded-full hover:bg-base-content/10">
                        <i class="ph ph-x text-[11px] opacity-60"></i>
                      </button>
                    </div>
                  </template>
                  <!-- THE COMMIT ROW UNPINNED (owner, 2026-12-08: "something
                       fairly plain at the top that would say like 'Latest
                       branch commits' if there is not a pinned commit"). It
                       takes the pin row's place and opens the line's recent
                       commits; a choice pins the view as a commit link does
                       (pickCommit). -->
                  <template x-if="!refPinned">
                    <div class="flex items-center gap-1 min-w-0" data-ref-commits>
                      <span class="shrink-0 font-mono opacity-25 pl-[3px]">└</span>
                      <button type="button" @click="toggleCommitMenu()" data-ref-commits-toggle
                              :aria-expanded="commitMenu ? 'true' : 'false'"
                              :aria-label="'Recent commits on ' + (refLine || viewingRef)"
                              class="min-w-0 inline-flex items-center gap-1 rounded -mx-1 px-1 hover:bg-base-content/10">
                        <i class="ph ph-git-commit shrink-0 text-[12px] opacity-60"></i>
                        <span class="truncate opacity-70">Latest branch commits</span>
                        <i class="ph shrink-0 text-[10px] opacity-40" :class="commitMenu ? 'ph-caret-up' : 'ph-caret-down'"></i>
                      </button>
                    </div>
                  </template>
                </div>
                <div class="relative px-2.5 pb-1.5" data-render-file>
                  <div class="flex items-center gap-1.5 min-w-0">
                    <button type="button" @click.stop="togglePicker()" data-render-file-toggle
                            :disabled="!repo || !path" :aria-expanded="pickerOpen"
                            :aria-label="'Choose a file in ' + repo + ' at ' + viewingRef"
                            :data-title-tip="path + ' at ' + viewingRef"
                            class="flex min-w-0 flex-1 items-center gap-1 text-left hover:text-primary transition-colors">
                      <i class="ph ph-file shrink-0 text-[13px] opacity-50"></i>
                      <span class="min-w-0 flex-1 truncate font-mono text-[12px]" x-text="path || 'no path on this URL'"></span>
                      <i class="ph shrink-0 text-xs opacity-40" :class="pickerOpen ? 'ph-caret-up' : 'ph-caret-down'"></i>
                    </button>
                  </div>
                  <div x-ref="picker" @path-pick="renderPicked($event.detail)">
                    <template x-for="pickerKey in (pickerReady &amp;&amp; repo ? [repo + '@' + viewingRef] : [])" :key="pickerKey">
                      <div x-data="pathPicker(self.filePickerOptions())"></div>
                    </template>
                  </div>
                </div>
                <!-- The dropdown: the old list, one tap per row, no confirm. Same
                     two-line row (identity and verdict over standing against the
                     default branch), so nothing was lost in the move; only the
                     second tap went.
                     It OVERLAYS rather than pushing. In flow it would shove the
                     guide down by its own height on open and yank it back on
                     close, which reads as the pane having been replaced; a picker
                     should cover what is behind it and give it back untouched. -->
                <div x-show="refMenu" x-cloak
                     class="absolute inset-x-0 top-full max-h-[55vh] overflow-y-auto overscroll-contain px-1.5 py-1 flex flex-col gap-0.5
                            bg-base-100 border-b border-base-300 shadow-xl">
                  <div class="flex items-center justify-between px-0.5 pb-1 shrink-0">
                    <div class="text-[12px] uppercase tracking-wider opacity-50 font-semibold flex items-center gap-1">
                      Branches
                      <i x-show="branchNote" class="ph ph-key text-warning/80" :data-title-tip="branchNote"></i>
                    </div>
                    <button @click="loadPageBranches(true)" class="text-[12px] link link-hover"
                            :class="pageBranchesLoading ? 'opacity-50 pointer-events-none' : ''">refresh</button>
                  </div>
                  <template x-for="b in refMenuRows" :key="b.name">
                    <div class="contents">
                    <!-- For a documentation path, the fold over the branches
                         carrying a copy that is neither main's nor the
                         reviewing holder's. Reachable, never the default. -->
                    <template x-if="b.fold">
                      <button type="button" @click="toggleUnsanctioned()" data-unsanctioned-toggle
                              :aria-expanded="showUnsanctioned"
                              data-title-tip="Branches carrying another copy of this document that no open review holds: old work, abandoned pull requests. Not the live text."
                              class="flex items-center gap-1.5 px-1.5 py-1 mt-1 rounded text-[12px] text-left border-t border-base-300 opacity-70 hover:opacity-100">
                        <i class="ph text-xs" :class="showUnsanctioned ? 'ph-caret-down' : 'ph-caret-right'"></i>
                        <i class="ph ph-warning text-warning/80"></i>
                        <span x-text="'Unsanctioned copies (' + b.n + ')'"></span>
                      </button>
                    </template>
                    <template x-if="!b.fold">
                    <!-- The name is the whole target: tapping it renders there.
                         The standing row keeps its anchors (PR, session), which is
                         why the two are siblings rather than one button. -->
                    <div class="flex flex-col gap-0.5 px-1.5 py-1 rounded transition-colors"
                         :class="[b.name === viewingRef ? 'bg-warning/10' : 'hover:bg-base-300/50',
                                  (b.status === 'same' || b.status === 'missing') ? 'opacity-50' : '']">
                      <button @click="goToRef(b.name)"
                              :disabled="b.name === viewingRef"
                              :data-title-tip="b.name === viewingRef ? 'This is what you are looking at.'
                                      : (!viaToss && !tossUrl) ? 'Toss renders through toss-render, which serves owner repos only.'
                                      : 'Render this page at ' + b.name"
                              class="flex items-center gap-1.5 text-[13px] font-mono w-full min-w-0 text-left"
                              :class="b.name === viewingRef ? 'cursor-default' : 'cursor-pointer'">
                        <i class="ph text-sm shrink-0"
                           :class="b.status === 'baseline' ? 'ph-house-line opacity-50' : 'ph-git-branch opacity-50'"></i>
                        <span class="truncate" :class="b.name === viewingRef && 'font-bold'" x-text="b.name"></span>
                        <span x-show="b.name === viewingRef" class="shrink-0 text-[10px] font-sans font-bold uppercase tracking-wide px-1 rounded bg-warning/20 text-warning" data-title-tip="the ref this view is currently rendered at">current</span>
                        <span x-show="copyOf(b) === 'main'" class="shrink-0 text-[10px] font-sans font-bold uppercase tracking-wide px-1 rounded bg-success/15 text-success" data-title-tip="The live copy of this document">live</span>
                        <span x-show="copyOf(b) === 'holder'" class="shrink-0 text-[10px] font-sans font-bold uppercase tracking-wide px-1 rounded bg-info/15 text-info"
                              :data-title-tip="'Held for review: ' + ((docCopies && docCopies.holders && docCopies.holders[b.name]) || '')">in review</span>
                        <span x-show="copyOf(b) === 'unsanctioned'" class="shrink-0 text-[10px] font-sans font-bold uppercase tracking-wide px-1 rounded bg-base-content/10 opacity-70" data-title-tip="No open review holds this copy">unsanctioned</span>
                        <span class="shrink-0 text-[11px] font-sans font-semibold uppercase tracking-wide ml-auto"
                              :class="b.status === 'differs' ? 'text-primary' : 'text-base-content/40'"
                              x-text="b.status === 'differs' ? 'differs' :
                                      b.status === 'baseline' ? 'baseline' :
                                      b.status === 'same' ? 'same' :
                                      b.status === 'missing' ? 'no file' : ''"></span>
                      </button>
                      <div class="flex items-center gap-1.5 text-[12px] pl-[18px] w-full opacity-70">
                        <!-- Divergence against the default branch, fetched
                             only for the rows worth spending a call on. -->
                        <span x-show="b.div" class="shrink-0 font-mono flex items-center gap-1">
                          <span x-show="b.div && b.div.ahead" class="text-success" x-text="'↑' + (b.div && b.div.ahead)" data-title-tip="commits on this branch not on the default branch"></span>
                          <span x-show="b.div && b.div.behind" class="text-warning" x-text="'↓' + (b.div && b.div.behind)" data-title-tip="commits on the default branch not on this one"></span>
                          <span x-show="b.div && !b.div.ahead && !b.div.behind" class="opacity-50">even</span>
                          <span x-show="b.div && b.div.merged" class="text-[11px] font-sans uppercase tracking-wide opacity-60" data-title-tip="every commit here is already on the default branch">merged</span>
                        </span>
                        <span x-show="b.divBusy" class="loading loading-dots loading-xs opacity-40"></span>
                        <!-- The open PR, and the Claude Code session that
                             authored the branch (lifted from the guide PR
                             footer by gh.pulls). Same pair the estate's
                             Open view carries, same brand logomark. -->
                        <a x-show="b.pr" :href="prUrl(b.pr && b.pr.number)" target="_blank"
                           class="shrink-0 font-mono hover:text-primary transition-colors"
                           :data-title-tip="'Open PR #' + (b.pr && b.pr.number) + (b.pr && b.pr.draft ? ' (draft)' : '')"
                           x-text="'#' + (b.pr && b.pr.number)"></a>
                        <template x-if="branchAssistantMark(b)">
                          <a :href="branchSessionUrl(b)" :target="branchSessionUrl(b) ? '_blank' : null"
                             :data-title-tip="branchAssistantTitle(b)"
                             class="shrink-0 flex items-center hover:opacity-75 transition-opacity"
                             :class="branchSessionUrl(b) ? 'cursor-pointer' : 'cursor-default pointer-events-none'"
                             x-html="branchAssistantMark(b)"></a>
                        </template>
                        <span class="truncate opacity-70" x-text="b.subject || ''" :data-title-tip="b.subject || ''"></span>
                        <span x-show="b.ago" class="ml-auto shrink-0 opacity-60 whitespace-nowrap"
                              x-text="b.ago" :data-title-tip="b.date"></span>
                      </div>
                    </div>
                    </template>
                    </div>
                  </template>
                  <button x-show="hiddenBranchCount || showAllBranches" @click="expandBranches()"
                          class="text-[12px] opacity-50 hover:opacity-90 py-1 px-1 text-left">
                    <span x-show="!showAllBranches" x-text="'+ ' + hiddenBranchCount + ' more (same or no copy of this page)'"></span>
                    <span x-show="showAllBranches">collapse the unchanged</span>
                  </button>
                  <div x-show="!pageBranches.length && !pageBranchesLoading" class="text-[12px] opacity-50 py-1 px-1">No branches loaded.</div>
                </div>
                <!-- The commit row's list: the line's recent commits, newest
                     first, one tap pins the view at one. Overlays, as the
                     branch dropdown does. -->
                <div x-show="commitMenu" x-cloak data-ref-commit-menu
                     class="absolute inset-x-0 top-full max-h-[55vh] overflow-y-auto overscroll-contain px-1.5 py-1 flex flex-col gap-0.5
                            bg-base-100 border-b border-base-300 shadow-xl">
                  <div class="flex items-center gap-1 px-0.5 pb-1 shrink-0 min-w-0">
                    <span class="shrink-0 text-[12px] uppercase tracking-wider opacity-50 font-semibold">Commits on</span>
                    <span class="truncate font-mono text-[12px] opacity-70" x-text="refLine || viewingRef"></span>
                  </div>
                  <div x-show="branchCommitsBusy" class="px-1.5 py-1"><span class="loading loading-dots loading-xs opacity-40"></span></div>
                  <template x-for="c in branchCommits" :key="c.sha">
                    <button type="button" @click="pickCommit(c)" data-ref-commit
                            :aria-label="'Pin the view at ' + c.short + ': ' + c.subject"
                            class="flex items-center gap-1.5 px-1.5 py-1 rounded text-left text-[13px] min-w-0 hover:bg-base-300/50 transition-colors">
                      <span class="min-w-0 flex-1 truncate" x-text="c.subject"></span>
                      <span class="shrink-0 font-mono text-[11px] opacity-60" x-text="c.short"></span>
                      <span class="shrink-0 w-[7ch] text-right text-[11px] opacity-50 whitespace-nowrap" x-text="c.ago" :data-title-tip="c.date"></span>
                    </button>
                  </template>
                  <div x-show="branchCommitsNote" class="text-[12px] opacity-50 py-1 px-1" x-text="branchCommitsNote"></div>
                </div>
              </div>


              <!-- THE COMPARE BAR: the second ref, under the first.

                   The ref bar answers "which version am I looking at". This
                   answers "against what", which is the same kind of question
                   about the same file, so it is the same kind of row rather
                   than a control somewhere else. Together they are the whole
                   of the sidebar's claim on versions: it owns which one, and
                   it owns the comparison, and a surface showing the file owns
                   neither.

                   It appears only for a subject that ANNOUNCED a base (today,
                   a file deck slide). A page rendered at a ref has no second
                   version in play and would get a control with nothing to act
                   on; a changeset slide arrives already being compared against
                   its merge base, and this is the control for that fact.

                   Off is a real state and it is not the same as "the default".
                   Turning comparison off leaves the reader with the file and
                   nothing else, which is what reading a doc wants; returning
                   to the announced base is one tap from there. -->
              <div x-show="!subjectLocal && subjectBase" x-cloak
                   class="relative shrink-0 border-b border-base-300 bg-base-200/30 text-[13px] z-10">
                <div class="flex items-center gap-1.5 px-2.5 py-1.5">
                  <i class="ph ph-git-diff shrink-0 opacity-50"></i>
                  <button @click="toggleCompareMenu()"
                          class="flex items-center gap-1.5 min-w-0 flex-1 text-left rounded transition-colors hover:bg-base-content/10 -mx-1 px-1 py-0.5"
                          :data-title-tip="compareOff ? 'Not comparing. Tap to pick a version to compare against.'
                                             : 'Comparing against ' + compareName + '. Tap to change.'">
                    <span class="shrink-0 opacity-50">vs</span>
                    <span class="min-w-0 truncate font-mono" :class="compareOff ? 'opacity-40 italic' : 'font-semibold'"
                          x-text="compareOff ? 'nothing' : compareName"></span>
                    <span x-show="!compareOff && !compareRef" class="shrink-0 text-[10px] font-sans uppercase tracking-wide opacity-40"
                          data-title-tip="the merge base this changeset was computed against">merge base</span>
                    <i class="ph shrink-0 opacity-50 text-xs" :class="compareMenu ? 'ph-caret-up' : 'ph-caret-down'"></i>
                  </button>
                  <button x-show="!compareOff" @click="compareStop()" class="shrink-0 btn btn-ghost btn-xs px-1"
                          data-title-tip="Stop comparing and just read the file">
                    <i class="ph ph-x"></i></button>
                </div>

                <div x-show="compareMenu" x-cloak
                     class="absolute inset-x-0 top-full max-h-[55vh] overflow-y-auto overscroll-contain px-1.5 py-1 flex flex-col gap-0.5
                            bg-base-100 border-b border-base-300 shadow-xl">
                  <div class="px-0.5 pb-1 text-[12px] uppercase tracking-wider opacity-50 font-semibold shrink-0">
                    Compare against
                  </div>
                  <!-- The announced base first, because it is the one answer
                       that is not a guess: the changeset was computed against
                       it, so its patch is the only patch that is true. -->
                  <button @click="compareWith('')" :disabled="!compareOff && !compareRef"
                          class="flex items-center gap-1.5 px-1.5 py-1 rounded text-[13px] font-mono text-left transition-colors"
                          :class="(!compareOff && !compareRef) ? 'bg-warning/10 cursor-default' : 'hover:bg-base-300/50 cursor-pointer'">
                    <i class="ph ph-git-merge text-sm shrink-0 opacity-50"></i>
                    <span class="truncate" x-text="subjectBaseName || subjectBase"></span>
                    <span class="shrink-0 text-[10px] font-sans uppercase tracking-wide opacity-40 ml-auto">merge base</span>
                  </button>
                  <template x-for="b in compareTargets" :key="'cmp-' + b.name">
                    <button @click="compareWith(b.name)" :disabled="b.name === compareRef"
                            class="flex items-center gap-1.5 px-1.5 py-1 rounded text-[13px] font-mono text-left transition-colors"
                            :class="[b.name === compareRef ? 'bg-warning/10 cursor-default' : 'hover:bg-base-300/50 cursor-pointer',
                                     (b.status === 'same' || b.status === 'missing') ? 'opacity-50' : '']">
                      <i class="ph text-sm shrink-0"
                         :class="b.status === 'baseline' ? 'ph-house-line opacity-50' : 'ph-git-branch opacity-50'"></i>
                      <span class="truncate" x-text="b.name"></span>
                      <span class="shrink-0 text-[11px] font-sans font-semibold uppercase tracking-wide ml-auto"
                            :class="b.status === 'differs' ? 'text-primary' : 'text-base-content/40'"
                            x-text="b.status === 'differs' ? 'differs' :
                                    b.status === 'baseline' ? 'baseline' :
                                    b.status === 'same' ? 'same' :
                                    b.status === 'missing' ? 'no file' : ''"></span>
                    </button>
                  </template>
                  <div x-show="pageBranchesLoading" class="px-1.5 py-1"><span class="loading loading-dots loading-xs opacity-40"></span></div>
                  <!-- Two empty states, because they mean different things: the
                       scan has not answered, or it answered and the merge
                       base is the only other version there is. -->
                  <div x-show="!pageBranches.length && !pageBranchesLoading"
                       class="text-[12px] opacity-50 py-1 px-1">No branches loaded.</div>
                  <div x-show="pageBranches.length && !compareTargets.length"
                       class="text-[12px] opacity-50 py-1 px-1">No other branch to compare against.</div>
                  <button x-show="!compareOff" @click="compareStop()"
                          class="text-[12px] opacity-50 hover:opacity-90 py-1 px-1 text-left">stop comparing</button>
                </div>
              </div>

              <!-- THE WIDTH BAR: which SHAPE this view is rendered at, under the
                   bar naming which ref it is rendered at. Two facets of one
                   question, so they stack rather than sitting in different tabs.
                   Every preset resolves to the same mechanism, a frame of that
                   width, because a frame is the only thing in a browser that
                   honestly IS a viewport; the shell owns the lever and this only
                   calls it. Inside a toss that costs nothing, since the frame is
                   already there. Outside one it means going to the renderer, the
                   same trip goToRef already makes, which is also what makes the
                   answer trustworthy: the page boots fresh at the target width,
                   so a component that read innerWidth once at mount read the
                   right number.
                   The one thing it cannot fake is the pointer and hover media
                   queries, so the caveat is printed rather than left for the
                   reader to discover through a hover state that never appears.
                   Deliberately NOT wired to the launcher's off-ref tint. That
                   indicator exists because rendering off the default branch is
                   invisible; a page rendered at another width announces itself
                   on sight, so a second meaning on one mark would cost the first
                   its precision. The bar tints itself and carries its own way
                   back, which is where the ref bar puts the same offer. -->
              <!-- One row, two kinds of control: the width presets, then past a
                   hairline the page's own toggles. Both answer how this view is
                   being presented, so they share a line rather than stacking.

                   IT HAS TO FIT ON ONE LINE, at a drawer's width on a phone,
                   which is what decides the labelling. Four labelled presets
                   plus one labelled toggle wrapped, measured on a 390pt device,
                   so THE PRESETS GO ICON-ONLY under a single "Width" label,
                   spending one word on the group instead of four on its members.
                   The icons carry it: a phone, a tablet, and a monitor are the
                   three things being named, and the arrows are the device you
                   are holding. The toggle keeps its word, since an icon alone
                   cannot say which part of a page it means, and it is the odd
                   one out in a row otherwise about size.

                   Nothing here explains itself in prose. A contributed toggle
                   used to render a hint line under the row, and it cost two
                   lines to say what the tooltip and the address already said.
                   The one line that remains is the width caveat, which appears
                   only off Actual and reports something no icon can. -->
              <div x-show="widthReachable || pageToggles.length" class="shrink-0 border-b"
                   :class="frameWidth ? 'bg-warning/10 border-warning/30' : 'bg-base-200/50 border-base-300'">
                <div class="flex items-center gap-0.5 px-1.5 py-1">
                  <span x-show="widthReachable"
                        class="shrink-0 pl-1 pr-0.5 text-[11px] font-semibold uppercase tracking-wide text-base-content/40">Width</span>
                  <template x-for="p in WIDTHS" :key="p.w">
                    <button x-show="widthReachable" @click="setWidth(p.w)" :aria-label="p.label"
                            :data-title-tip="p.w ? p.label + ': render this page in a ' + p.w + 'px viewport' : 'Actual: render at the width this device has'"
                            class="shrink-0 px-1.5 py-0.5 rounded transition-colors"
                            :class="p.w === frameWidth
                              ? (p.w ? 'bg-warning/20 text-warning' : 'bg-primary/10 text-primary')
                              : 'text-base-content/60 hover:bg-base-200'">
                      <i class="ph text-base leading-none" :class="p.icon"></i>
                    </button>
                  </template>
                  <div x-show="widthReachable && pageToggles.length" class="mx-1 h-4 w-px bg-base-300 shrink-0"></div>
                  <!-- The page's own on/off controls. Lit reads ON, which is
                       also the default state of everything contributed so far,
                       so an unlit control is the one saying something. -->
                  <template x-for="t in pageToggles" :key="t.from + ':' + t.key">
                    <button @click="setPageToggle(t, !t.on)" :data-title-tip="t.title || t.label"
                            :aria-pressed="t.on ? 'true' : 'false'"
                            class="flex items-center gap-1 px-1.5 py-0.5 rounded text-[12px] font-semibold transition-colors min-w-0"
                            :class="t.on ? 'bg-primary/10 text-primary' : 'text-base-content/60 hover:bg-base-200'">
                      <i class="ph text-sm shrink-0" :class="t.icon || 'ph-toggle-left'"></i>
                      <span class="truncate" x-text="t.label"></span>
                    </button>
                  </template>
                </div>
                <div x-show="frameWidth" class="px-2.5 pb-1 text-[11px] leading-snug text-base-content/50">
                  <span class="font-mono" x-text="frameWidth + 'px'"></span> viewport.
                  Layout only: touch and hover still answer as this device.
                </div>
              </div>
              </div>

              <!-- About: the page in view, said by the page (pageAbout). A page
                   that declares nothing falls back to its components' one-line
                   descriptions, the ones Inspect lists, so every page answers.
                   A row's action is a function, and Alpine calls a function an
                   expression evaluates to, so tests read !!p.run, never p.run:
                   the bare form ran every linked phrase's action on render. -->
              <!-- Inspect: the page's loaded scripts (top) and Alpine components
                   (below), merged into one scroll. Skips the repo/version/links
                   context block the Render tab carries. In a #gh= toss the
                   subject's same-origin frame is scanned too (subjectInspect),
                   with the subject listed first and this shell's rows badged
                   "shell"; when the frame isn't readable (a #gz= payload toss),
                   the caveat line says the lists cover only the shell. -->
              <div x-init="_crumbD('d:inspect')" x-show="activeTab === 'inspect'" class="min-h-0 flex-1 flex flex-col">
                <div x-show="viaToss && !subjectInspect" class="px-2.5 pt-2 flex items-center gap-1 text-[12px] text-base-content/50 shrink-0">
                  <i class="ph ph-disc shrink-0"></i>
                  <span>These describe the toss-render shell, not the tossed page.</span>
                </div>

                <div class="px-2.5 pt-2 pb-0.5 text-[12px] uppercase tracking-wider text-base-content/50 font-semibold shrink-0">Scripts</div>
                <div x-show="inspectScripts.length === 0" class="text-sm text-base-content/50 italic px-3 py-3 text-center shrink-0">
                  No scripts tracked. gh-boot.js installs the registry; older cached gh-api.js won't populate it.
                </div>
                <div x-show="inspectScripts.length > 0" class="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2 pt-1 space-y-1">
                  <template x-for="(s, idx) in inspectScripts" :key="idx">
                    <div class="rounded bg-base-200/40 border border-base-300/60 overflow-hidden">
                      <div class="flex items-center gap-2 px-2 py-1.5">
                        <i class="ph shrink-0 text-base"
                           :class="s.status === 'ok' ? 'ph-check-circle text-success' :
                                   s.status === 'error' ? 'ph-x-circle text-error' :
                                   'ph-circle-notch animate-spin text-warning'"></i>
                        <a :href="scriptUrl(s)" target="_blank" :data-title-tip="s.path"
                           class="flex-1 min-w-[7rem] font-mono text-[13px] truncate link link-hover" x-text="s.path"></a>
                        <span x-show="s.side === 'shell'" class="text-[11px] font-sans font-semibold uppercase tracking-wide text-base-content/40 shrink-0">shell</span>
                        <!-- "auto" means the requester was gh-boot.js, which is
                             exactly what the by: line then says again. Showing
                             both cost the row the width its PATH needed, and the
                             path is the one column nobody can read the row
                             without: it was truncating to "alpin…". -->
                        <span x-show="s.auto && !(s.by && s.by.size > 0)" class="text-[12px] text-base-content/50 shrink-0">auto</span>
                        <span x-show="s.by && s.by.size > 0" class="text-[12px] text-base-content/60 shrink truncate max-w-[6.5rem]"
                              :data-title-tip="Array.from(s.by || []).join(', ')">
                          <span class="opacity-50">by:</span> <span x-text="Array.from(s.by || []).join(', ')"></span>
                        </span>
                        <!-- What the row cost, and the word this list could not
                             say before: under the pre-build almost every module
                             is served from an inlined cache and spends no
                             network at all. Reporting those identically to a
                             real fetch is what made a size column on this list
                             wrong; borrowing the byte only where a byte was
                             spent is what makes it right. -->
                        <span x-show="scriptSizeText(s)" class="font-mono text-[12px] shrink-0"
                              :class="scriptInlined(s) ? 'text-base-content/30 italic' : 'text-base-content/60'"
                              :data-title-tip="scriptSizeTitle(s)" x-text="scriptSizeText(s)"></span>
                        <span class="font-mono text-[12px] text-base-content/40 shrink-0" x-text="fmtElapsed(s)"></span>
                      </div>
                      <div x-show="s.error" class="px-2 pb-1.5 font-mono text-[12px] text-error break-all" x-text="s.error"></div>
                    </div>
                  </template>
                </div>

                <div class="flex items-center justify-between px-2.5 pt-2 pb-0.5 border-t border-base-300/60 shrink-0">
                  <div class="text-[12px] uppercase tracking-wider text-base-content/50 font-semibold">Components</div>
                  <button @click="clearHighlight()" x-show="highlighted" class="text-[12px] font-normal link link-hover">clear</button>
                </div>
                <div x-show="groups.length > 0" class="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2 pt-1 space-y-2">
                  <template x-for="g in groups" :key="g.key">
                    <div class="bg-base-200/40 rounded-lg overflow-hidden border border-base-300/60" data-fab-comp-card>
                      <div class="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-base-200/80">
                        <div class="flex items-center gap-1.5 min-w-0">
                          <i class="ph text-sm shrink-0" :class="compKind(g).icon" :data-title-tip="compKind(g).tip" aria-hidden="true"></i>
                          <span class="font-mono text-base font-semibold truncate" x-text="g.name"></span>
                          <span class="text-[12px] font-mono text-base-content/50 shrink-0">&times;<span x-text="g.instances.length"></span></span>
                          <span x-show="subjectInspect && g.shell" class="text-[11px] font-sans font-semibold uppercase tracking-wide text-base-content/40 shrink-0">shell</span>
                        </div>
                        <div class="flex gap-0.5 shrink-0">
                          <a x-show="compMapHref(g)" :href="compMapHref(g)" target="_blank" rel="noopener"
                             @click="openCompInMap(g, $event)"
                             data-fab-comp-map data-title-tip="Open in Map > Components" aria-label="Open in Map > Components"
                             class="size-6 flex items-center justify-center bg-base-100 hover:bg-base-300 rounded">
                            <i class="ph ph-map-trifold text-sm" aria-hidden="true"></i>
                          </a>
                          <template x-for="link in componentLinks(g)" :key="link.l">
                            <a :href="link.u" target="_blank" :data-title-tip="link.l"
                               class="size-6 flex items-center justify-center bg-base-100 hover:bg-base-300 rounded">
                              <i class="ph text-sm" :class="link.i"></i>
                            </a>
                          </template>
                        </div>
                      </div>
                      <div x-show="compMeta(g)" class="px-2.5 py-1 border-t border-base-300/40 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px] text-base-content/60">
                        <span x-show="compPagesInfo(g)" class="inline-flex items-center gap-1 font-mono"
                              :data-title-tip="compPagesInfo(g)?.tip || ''">
                          <i class="ph ph-browsers text-xs" aria-hidden="true"></i>
                          <span x-text="compPagesInfo(g)?.total"></span>
                        </span>
                        <span x-show="compMeta(g)?.lines" class="font-mono"
                              :data-title-tip="(compMeta(g)?.lines || '') + ' lines of source'"
                              x-text="(compMeta(g)?.lines || '') + 'L'"></span>
                        <span x-show="compMeta(g) && compMeta(g).source === 'library' && !compMeta(g).tested"
                              class="text-[11px] uppercase tracking-wide text-warning font-semibold"
                              data-title-tip="No matching unit test file detected">untested</span>
                        <button x-show="compDetails(g)" type="button" @click="toggleCompOpen(g.key)"
                                :aria-expanded="!!compOpen[g.key]"
                                data-title-tip="Show component metadata"
                                class="ml-auto inline-flex items-center gap-1 hover:text-base-content">
                          <i class="ph text-xs" :class="compOpen[g.key] ? 'ph-caret-down' : 'ph-caret-right'" aria-hidden="true"></i>
                          <span x-text="compOpen[g.key] ? 'Less' : 'Details'"></span>
                        </button>
                      </div>
                      <div x-show="compOpen[g.key] && compDetails(g)" class="px-2.5 py-1.5 border-t border-base-300/40 bg-base-100/50 text-[12px] space-y-1">
                        <template x-for="row in (compDetails(g) || [])" :key="row.label">
                          <div class="flex gap-1.5">
                            <span class="text-base-content/50 shrink-0 w-14" x-text="row.label"></span>
                            <span class="font-mono text-base-content/80 break-all" x-text="row.value"></span>
                          </div>
                        </template>
                      </div>
                      <div x-show="g.description" class="text-[13px] text-base-content/70 px-2.5 py-1 border-t border-base-300/40" x-text="g.description"></div>
                      <div class="flex flex-col">
                        <!-- A row is two acts on one instance: point at it on
                             the page (the crosshair, drawn by the look kit where
                             its window has one), and copy a link that points at
                             it for someone else (kits/look.js, component:). -->
                        <template x-for="(inst, idx) in g.instances" :key="inst.id">
                          <div class="flex items-stretch border-t border-base-300/40 transition-colors"
                               :class="highlighted === inst.id ? 'bg-primary/10 text-primary' : 'hover:bg-base-300/40'">
                            <button @click="highlight(inst.id)" class="min-w-0 flex-1 text-left px-2.5 py-1.5 text-sm flex items-center gap-2">
                              <i class="ph shrink-0" :class="highlighted === inst.id ? 'ph-crosshair-simple text-sm' : 'ph-crosshair text-sm opacity-50'"></i>
                              <span class="font-mono opacity-60 shrink-0" x-text="'#' + (idx + 1)"></span>
                              <span class="truncate" x-text="inst.label"></span>
                            </button>
                            <button @click="copyComponentLink(inst.id)" class="shrink-0 px-2.5 flex items-center text-base-content/40 hover:text-primary"
                                    aria-label="Copy a link that points at this component" data-title-tip="Copy a link that points at this component">
                              <i class="ph text-sm" :class="linkCopied === inst.id ? 'ph-check text-success' : 'ph-link-simple'"></i>
                            </button>
                          </div>
                        </template>
                      </div>
                    </div>
                  </template>
                </div>
                <div x-show="groups.length === 0" class="text-sm text-base-content/50 italic px-3 py-3 text-center shrink-0">
                  No Alpine components detected on this page.
                </div>
              </div>

              <!-- TRAFFIC. Three bands, three different questions that all get
                   called "size", kept apart because they do not share a unit:
                   BOOT is what one page load cost (fixed, cacheable, Resource
                   Timing), API is what browsing has spent since (grows, and a
                   rate limit bounds it), STORAGE is what the origin keeps (not
                   traffic at all, so it rides as one line rather than a band).
                   The arithmetic and every honesty rule live in lib/kits/traffic.js;
                   this is only its rendering. -->
              <div x-init="_crumbD('d:traffic')" x-show="activeTab === 'traffic'" class="min-h-0 flex-1 overflow-y-auto overscroll-contain">
                <div x-show="trafficError" class="text-sm text-base-content/50 italic px-3 py-6 text-center" x-text="trafficError"></div>

                <!-- WHOSE traffic, in a toss. Inspect has carried this caveat
                     since it learned to scan the subject frame, and a tab whose
                     selling point is honest numbers cannot carry less: the
                     shell's weight is not the tossed page's, and reporting one
                     as the other is the exact failure the undisclosed/cached
                     split exists to prevent. Where the subject frame is
                     readable the bands describe the SUBJECT and the shell's
                     cost is named beside it; where it is not (#gz= renders
                     under an opaque origin), the numbers stay the shell's and
                     say so. -->
                <div x-show="viaToss" class="px-2.5 pt-2 flex items-start gap-1.5 text-[12px] text-base-content/50">
                  <i class="ph ph-disc shrink-0 mt-0.5"></i>
                  <span x-show="trafSubject" class="min-w-0">
                    The tossed page, measured inside its frame. The toss-render shell
                    around it cost <span class="font-mono" x-text="fmtB(trafShellWire)"></span> more.
                  </span>
                  <span x-show="!trafSubject" class="min-w-0">
                    These describe the toss-render shell, not the tossed page: its frame
                    could not be read from here.
                  </span>
                </div>

                <template x-if="trafBoot">
                  <div>
                    <div class="px-2.5 pt-2 pb-0.5 flex items-baseline justify-between gap-2">
                      <div class="text-[12px] uppercase tracking-wider text-base-content/50 font-semibold">Boot</div>
                      <div class="text-[11px] text-base-content/40">this page load</div>
                    </div>
                    <div class="px-2.5 pb-1.5">
                      <!-- When every row withheld its size, the headline says so
                           rather than totalling to a bold 0 B. Same rule as the
                           group rows, applied one level up: it fires for real
                           whenever a page's resources are all cross-origin
                           without Timing-Allow-Origin, and "0 B wire" there is
                           the most confident wrong number the tab could print. -->
                      <div class="font-mono text-[13px] tabular-nums" x-show="trafBoot.undisclosed === trafBoot.count && trafBoot.count">
                        <span class="font-semibold">No sizes disclosed</span><span class="text-base-content/50">, by any of the origins involved</span>
                        <span class="text-base-content/30"> · </span><span x-text="fmtT(trafBoot.ms)"></span>
                      </div>
                      <div class="font-mono text-[13px] tabular-nums" x-show="!(trafBoot.undisclosed === trafBoot.count && trafBoot.count)">
                        <span class="font-semibold" x-text="fmtB(trafBoot.wire)"></span><span class="text-base-content/50"> wire</span>
                        <span class="text-base-content/30"> · </span><span x-text="fmtB(trafBoot.decoded)"></span><span class="text-base-content/50"> decoded</span>
                        <span class="text-base-content/30"> · </span><span x-text="fmtT(trafBoot.ms)"></span>
                      </div>
                      <!-- The qualifier, never dropped: a total that silently
                           excluded cached and undisclosed rows would read as
                           complete when it is not. -->
                      <div class="text-[11px] text-base-content/50 mt-0.5" x-show="trafBoot.cached || trafBoot.undisclosed">
                        <span x-text="trafBoot.count"></span> resources<span x-show="trafBoot.cached">, <span x-text="trafBoot.cached"></span> from cache</span><span x-show="trafBoot.undisclosed">, <span x-text="trafBoot.undisclosed"></span> not disclosing size</span>
                      </div>
                    </div>

                    <!-- Weight by role. The bar is the answer most of the time:
                         you see which band owns the load without reading a
                         digit. -->
                    <div class="px-2.5 pb-2 space-y-1">
                      <template x-for="g in trafBootGroups" :key="g.group">
                        <div>
                          <!-- A group whose rows all withheld their size reads
                               "not disclosed", never "0 B": the whole band is
                               worthless if an unmeasurable row can pass for a
                               free one. A partial group shows what it knows and
                               says how many rows it could not count. -->
                          <div class="flex items-baseline gap-2 text-[12px]">
                            <span class="flex-1 truncate" x-text="g.label"></span>
                            <span x-show="g.undisclosed && g.undisclosed < g.count"
                                  class="text-[11px] text-base-content/40" x-text="'+' + g.undisclosed + ' n/d'"></span>
                            <span class="font-mono text-[11px] text-base-content/40 tabular-nums" x-text="g.count"></span>
                            <span class="font-mono tabular-nums shrink-0"
                                  :class="g.undisclosed === g.count ? 'text-base-content/40 text-[11px]' : ''"
                                  x-text="g.undisclosed === g.count ? 'not disclosed' : fmtB(g.wire)"></span>
                          </div>
                          <div class="h-1 rounded bg-base-300/60 overflow-hidden mt-0.5">
                            <div class="h-full rounded bg-primary/60" :style="'width:' + trafPct(g.wire) + '%'"></div>
                          </div>
                        </div>
                      </template>
                    </div>

                    <button @click="trafRowsOpen = !trafRowsOpen"
                            class="w-full px-2.5 py-1 flex items-center gap-1.5 text-[12px] text-base-content/50 hover:bg-base-200 transition-colors">
                      <i class="ph text-[13px]" :class="trafRowsOpen ? 'ph-caret-down' : 'ph-caret-right'"></i>
                      <span x-text="(trafRowsOpen ? 'Hide' : 'Show') + ' all ' + trafBoot.count + ' resources'"></span>
                    </button>
                    <div x-show="trafRowsOpen" class="px-2 pb-2 space-y-0.5">
                      <template x-for="(r, i) in trafBoot.rows" :key="i">
                        <div class="flex items-center gap-2 px-1.5 py-1 rounded bg-base-200/40 text-[12px]">
                          <span class="size-1.5 rounded-full shrink-0"
                                :class="r.state === 'network' ? 'bg-primary/70' : r.state === 'cached' ? 'bg-success/60' : 'bg-base-content/20'"
                                :data-title-tip="r.state"></span>
                          <span class="flex-1 font-mono truncate" :data-title-tip="r.name" x-text="r.short"></span>
                          <span class="font-mono text-[11px] tabular-nums shrink-0"
                                :class="r.state === 'network' ? '' : 'text-base-content/40'"
                                x-text="r.state === 'network' ? fmtB(r.wire) : (r.state === 'cached' ? 'cached' : 'n/d')"></span>
                        </div>
                      </template>
                    </div>
                  </div>
                </template>

                <div class="px-2.5 pt-2 pb-0.5 flex items-baseline justify-between gap-2 border-t border-base-300/60">
                  <div class="text-[12px] uppercase tracking-wider text-base-content/50 font-semibold">API</div>
                  <div class="text-[11px] text-base-content/40">since this page opened</div>
                </div>
                <!-- One list, two cuts, because they answer different halves of
                     the question and neither is a superset of the other. WHAT
                     was called (endpoint shape) and WHERE it landed (the repo in
                     the URL). The repo cut is what separates an estate crawl,
                     which touches many repos, from browsing, which touches one,
                     and no amount of endpoint grouping can show that. A toggle
                     rather than two lists: the band is already the tallest thing
                     in the drawer. -->
                <div class="px-2.5 pb-1 flex items-center gap-1" x-show="trafTotals && trafTotals.calls">
                  <template x-for="cut in [['endpoint','by endpoint'],['repo','by repo']]" :key="cut[0]">
                    <button @click="trafCut = cut[0]"
                            class="px-1.5 py-0.5 rounded text-[11px] transition-colors"
                            :class="trafCut === cut[0] ? 'bg-primary/10 text-primary font-semibold' : 'text-base-content/50 hover:bg-base-200'"
                            x-text="cut[1]"></button>
                  </template>
                </div>
                <div x-show="!trafTotals || !trafTotals.calls" class="text-[13px] text-base-content/50 italic px-3 py-3 text-center">
                  No calls yet.
                </div>
                <template x-if="trafTotals && trafTotals.calls">
                  <div>
                    <div class="px-2.5 pb-1.5">
                      <div class="font-mono text-[13px] tabular-nums">
                        <span class="font-semibold" x-text="trafTotals.calls"></span><span class="text-base-content/50" x-text="trafTotals.calls === 1 ? ' call' : ' calls'"></span>
                        <span class="text-base-content/30"> · </span><span x-text="fmtB(trafTotals.wire)"></span>
                        <span class="text-base-content/30"> · </span><span x-text="fmtT(trafTotals.ms)"></span><span class="text-base-content/50"> waiting</span>
                      </div>
                      <!-- Writes get their own line, above the caveats rather
                           than among them. A PUT to contents/ is the most
                           consequential thing this library does over a network
                           and it shares an endpoint shape with every file read,
                           so nothing else on this tab would distinguish it. -->
                      <div class="text-[12px] mt-0.5 flex items-center gap-1 text-warning font-semibold" x-show="trafTotals.writes">
                        <i class="ph ph-pencil-simple text-[13px]"></i>
                        <span x-text="trafTotals.writes + (trafTotals.writes === 1 ? ' write' : ' writes')"></span>
                        <span class="font-normal text-base-content/50">to the repository</span>
                      </div>
                      <div class="text-[11px] text-base-content/50 mt-0.5" x-show="trafTotals.unknown || trafTotals.errors || trafTrimmed">
                        <span x-show="trafTotals.unknown"><span x-text="trafTotals.unknown"></span> without a declared length</span><span x-show="trafTotals.unknown && trafTotals.errors">, </span><span x-show="trafTotals.errors" class="text-error"><span x-text="trafTotals.errors"></span> failed</span><span x-show="trafTrimmed">, <span x-text="trafTrimmed"></span> older calls dropped from the list</span>
                      </div>
                      <!-- The exact figure here, not the strip's rounded one:
                           the strip is a glance, this is where you come when
                           the glance worried you. -->
                      <div class="text-[11px] mt-0.5" x-show="trafRate !== null"
                           :class="trafRate !== null && trafRate < 500 ? 'text-warning font-semibold' : 'text-base-content/50'">
                        <span class="font-mono tabular-nums" x-text="trafRateExact"></span> of the hourly rate limit left<span x-show="trafReset" x-text="', resets in ' + trafReset"></span>
                      </div>
                    </div>
                    <!-- Grouped by endpoint shape, which says WHAT KIND of call
                         was made and deliberately does not claim who made it:
                         the endpoints are shared (contents/ by every load and
                         read, by gh-store's writes, and by the config crawl;
                         commits by the crawl, recentFiles and the sidebar), so
                         a count here does not name a subsystem. The write badge
                         is the axis that does separate something, and it
                         separates the consequential thing. Full account, and
                         what caller attribution would cost, in lib/kits/traffic.js. -->
                    <div class="px-2 pb-2 space-y-0.5" x-show="trafCut === 'repo'">
                      <template x-for="g in trafRepos" :key="g.repo">
                        <div class="flex items-center gap-2 px-1.5 py-1 rounded bg-base-200/40 text-[12px]">
                          <span class="flex-1 truncate font-mono" :class="g.named ? '' : 'text-base-content/40 font-sans italic'" x-text="g.repo"></span>
                          <span x-show="g.writes" class="text-warning text-[11px] font-semibold" x-text="g.writes + 'w'"></span>
                          <span x-show="g.errors" class="text-error text-[11px] font-semibold" x-text="g.errors + ' err'"></span>
                          <span class="font-mono text-[11px] text-base-content/50 tabular-nums shrink-0" x-text="g.calls + '×'"></span>
                          <span class="font-mono tabular-nums shrink-0 w-14 text-right"
                                :class="g.unknown === g.calls ? 'text-base-content/40 text-[11px]' : ''"
                                x-text="g.unknown === g.calls ? 'no length' : fmtB(g.wire)"></span>
                        </div>
                      </template>
                    </div>
                    <div class="px-2 pb-2 space-y-0.5" x-show="trafCut === 'endpoint'">
                      <template x-for="g in trafGroups" :key="g.group">
                        <div class="flex items-center gap-2 px-1.5 py-1 rounded bg-base-200/40 text-[12px]">
                          <span class="flex-1 truncate" x-text="g.label"></span>
                          <span x-show="g.writes" class="text-warning text-[11px] font-semibold" x-text="g.writes + 'w'"
                                :data-title-tip="g.writes + ' of these changed something'"></span>
                          <span x-show="g.errors" class="text-error text-[11px] font-semibold" x-text="g.errors + ' err'"></span>
                          <span class="font-mono text-[11px] text-base-content/50 tabular-nums shrink-0" x-text="g.calls + '×'"></span>
                          <span class="font-mono tabular-nums shrink-0 w-14 text-right"
                                :class="g.unknown === g.calls ? 'text-base-content/40 text-[11px]' : ''"
                                x-text="g.unknown === g.calls ? 'no length' : fmtB(g.wire)"></span>
                        </div>
                      </template>
                    </div>
                  </div>
                </template>

                <!-- STORAGE, and the name is the platform's rather than one of
                     ours: the Storage Standard's word, DevTools' word (Application
                     → Storage), and exactly what is being measured (Web Storage
                     plus whatever navigator.storage.estimate reports, which is
                     quota-managed: IndexedDB, Cache API, and nothing else).
                     "Quota" was the other candidate and was rejected because the
                     API band one line up already says "of the hourly rate limit
                     left"; two quotas on one screen is worse than a plain word.
                     It carried a coined heading, Resident, borrowed from OS
                     memory management, and that word spanned two things the
                     platform keeps apart. Under it sat the sentence "what a
                     reload would not have to fetch again", which describes the
                     HTTP CACHE. estimate() cannot see the HTTP cache: measured
                     2026-08-05, 300 KB of cached response moved it 0 to 0, while
                     an IndexedDB write moved it at once. The question that
                     sentence asked is answered one band up, by Boot's cached
                     rows, where it belongs.
                     One line by default, because on the app the honest answer
                     is a few hundred bytes and a heading over that is a promise
                     the band cannot keep. It opens itself where there is mass,
                     which is the handful of pages holding blobs in IndexedDB
                     (pdf-inspect, compression-helper, the data shelf). -->
                <div class="border-t border-base-300/60">
                  <button @click="trafStoreOpen = !trafStoreOpen"
                          class="w-full px-2.5 py-1.5 flex items-center gap-1.5 text-[12px] hover:bg-base-200 transition-colors text-left">
                    <i class="ph text-[13px] text-base-content/40" :class="trafStoreOpen ? 'ph-caret-down' : 'ph-caret-right'"></i>
                    <span class="text-base-content/50">storage</span>
                    <span class="flex-1 font-mono tabular-nums text-base-content/70 truncate" x-text="trafStoreLine"></span>
                  </button>
                  <div x-show="trafStoreOpen" class="px-2.5 pb-3 space-y-0.5 text-[12px]">
                    <template x-for="s in trafStores" :key="s.name">
                      <div class="flex items-baseline gap-2">
                        <span class="flex-1 truncate" x-text="s.name"></span>
                        <span class="font-mono text-[11px] text-base-content/50 tabular-nums" x-text="s.keys + (s.keys === 1 ? ' key' : ' keys')"></span>
                        <span class="font-mono tabular-nums shrink-0" x-text="fmtB(s.bytes)"></span>
                      </div>
                    </template>
                    <!-- Named databases beat one origin total: "12 MB somewhere"
                         is not actionable, "pdfInspect 12 MB" is. Not every
                         browser exposes the list, so the total stands alone
                         where it does not. -->
                    <template x-for="db in trafDbs" :key="db">
                      <div class="flex items-baseline gap-2">
                        <span class="flex-1 truncate font-mono" x-text="db"></span>
                        <span class="text-[11px] text-base-content/40">IndexedDB</span>
                      </div>
                    </template>
                    <div class="flex items-baseline gap-2" x-show="trafEstimate">
                      <span class="flex-1 truncate">origin storage, all stores</span>
                      <span class="font-mono tabular-nums shrink-0" x-text="fmtB(trafEstimate)"></span>
                    </div>
                    <div x-show="!trafStores.length && !trafEstimate" class="text-base-content/50 italic">
                      Nothing stored for this origin.
                    </div>
                    <div class="text-[11px] text-base-content/40 pt-1">
                      Read once when the tab opened. Quota-managed storage and Web Storage
                      only: the browser's HTTP cache is not counted here, and shows up as
                      the cached rows under Boot instead.
                    </div>
                  </div>
                </div>
              </div>

              <!-- TEXT. What the page SAYS, as against the four tabs about how
                   it was delivered. Local figures read the rendered document
                   without a model or network. Retained variants and named files
                   make bounded reads of committed catalogs, while generation,
                   semantic matching, and source edits remain absent. Rows, not
                   stat cards, per the house style, and every figure that needs
                   a denominator carries one. -->
              <div x-show="activeTab === 'text'" class="min-h-0 flex-1 overflow-y-auto overscroll-contain">
                <!-- The one caveat that decides whether to read the rest. An
                     app's visible text is button labels, so a word count over
                     it is a number about a toolbar. Stated as a banner rather
                     than as a footnote because it qualifies every row below. -->
                <!-- x-if, not x-show: x-show hides the element and still
                     EVALUATES its children, so the readout inside this banner
                     ran against a null textStats before the first scan and
                     threw. Caught by the fab suite, which mounts the drawer
                     without opening this tab. Anything reading textStats
                     outside the x-if below needs the same treatment. -->
                <template x-if="textStats && textStats.perRun < 6">
                  <div class="flex items-start gap-2 px-2.5 py-1.5 bg-warning/10 border-b border-warning/30 text-[13px]">
                    <i class="ph ph-warning-octagon text-warning shrink-0 mt-0.5"></i>
                    <span class="min-w-0">This page reads as an <span class="font-semibold">app</span>, not a document:
                      its text arrives in runs of
                      <span class="font-mono" x-text="textStats.perRun.toFixed(1)"></span>
                      words, which is labels rather than sentences. Read the figures below as a description of a
                      user interface.</span>
                  </div>
                </template>
                <div x-show="viaToss && !subjectReached" class="px-2.5 pt-2 flex items-center gap-1 text-[12px] text-base-content/50">
                  <i class="ph ph-disc shrink-0"></i>
                  <span>Read from the toss-render shell; the tossed page is sandboxed.</span>
                </div>

                <!-- WHAT WAS READ. A selection is the reading this tab is for,
                     so it is stated at the top rather than inferred from a
                     smaller word count. The page case says so too: silence
                     would leave a reader who selected something wondering
                     whether it was honoured. -->
                <div x-show="textScanned" class="flex items-center gap-1.5 px-2.5 pt-2 text-[12px]">
                  <i class="ph shrink-0" :class="textScope === 'selection' ? 'ph-text-align-left text-primary' : 'ph-file-text text-base-content/40'"></i>
                  <span :class="textScope === 'selection' ? 'text-primary font-semibold' : 'text-base-content/50'"
                        x-text="textScope === 'selection' ? 'Your selection' : 'The whole page'"></span>
                  <span class="text-base-content/40">·</span>
                  <button @click="textScan()" class="link link-hover text-base-content/50"
                          data-title-tip="Read again. Select a passage on the page first to scope the read to it.">rescan</button>
                  <!-- The way back out. Without it a snapshot taken at the
                       opening tap is a scope the reader cannot leave without
                       closing the drawer and tapping somewhere neutral. -->
                  <button x-show="textScope === 'selection'" @click="_selSnap = null; textScan()"
                          class="link link-hover text-base-content/50">whole page</button>
                </div>

                <div x-show="!textStats" class="text-sm text-base-content/50 italic px-3 py-6 text-center">
                  Nothing readable on this page.
                </div>

                <template x-if="textStats">
                  <div>
                    <!-- The retained variants whose text is on this page. It
                         leads because this is the contextual workflow: start
                         with the text in front of the reader, then inspect
                         prior work on the same string. Inspect only: nothing
                         here applies a variant. -->
                    <div class="border-b border-base-300/60">
                      <div class="flex items-center gap-2 px-2.5 pt-2 pb-0.5">
                        <div class="text-[12px] uppercase tracking-wider text-base-content/50 font-semibold">Retained variants</div>
                        <span x-show="textPriorState === 'loading'" class="loading loading-dots loading-xs text-primary"></span>
                        <template x-if="textPriorState === 'done' && textPrior">
                          <span class="text-[12px] text-base-content/40 tabular-nums" x-text="textPriorCount"></span>
                        </template>
                        <span class="grow"></span>
                        <a :href="TEXT_VARIANTS_PAGE" target="_blank" rel="noopener"
                           class="text-[12px] link link-hover text-primary">browse all</a>
                      </div>

                      <div x-show="textPriorState === 'error'"
                           class="px-2.5 pb-2 text-[13px] text-error break-words" x-text="textPriorError"></div>

                      <template x-if="textPriorState === 'done' && textPrior">
                        <div>
                          <div x-show="!textPriorCount"
                               class="px-2.5 pb-2 text-[13px] text-base-content/50 italic"
                               x-text="textScope === 'selection'
                                 ? 'No retained variant source text matches this selection.'
                                 : 'No retained variant source text appears on this page.'"></div>

                          <!-- Exact is edge-trimmed equality with a variant's
                               text, and that is the only match made. -->
                          <template x-for="band in textPriorBands" :key="band.key">
                            <section class="border-t border-base-300/40">
                              <div class="px-2.5 pt-2 pb-0.5 text-[11px] uppercase tracking-wider text-base-content/40 font-semibold"
                                   x-text="band.label"></div>
                              <template x-for="p in band.items" :key="p.id">
                                <article class="px-2.5 py-2 border-t border-base-300/30">
                                  <div class="flex items-start gap-1.5 min-w-0 text-[13px] leading-snug">
                                    <span class="min-w-0 break-words text-base-content/70" x-text="p.from.text"></span>
                                    <i class="ph ph-arrow-right shrink-0 mt-0.5 text-base-content/30"></i>
                                    <span class="min-w-0 break-words font-semibold" x-text="p.to.text"></span>
                                  </div>
                                  <div class="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px]">
                                    <span class="uppercase tracking-wide text-primary" x-text="p.purpose"></span>
                                    <span class="text-base-content/40" x-text="p.author"></span>
                                  </div>

                                </article>
                              </template>
                            </section>
                          </template>

                          <template x-for="(warning, wi) in textPrior.warnings" :key="wi">
                            <div class="px-2.5 py-1.5 border-t border-warning/20 bg-warning/5 text-[12px] text-base-content/55 leading-snug"
                                 x-text="warning"></div>
                          </template>
                        </div>
                      </template>
                    </div>

                    <div class="px-2.5 pt-2 pb-0.5 text-[12px] uppercase tracking-wider text-base-content/50 font-semibold">Body</div>
                    <div class="px-2.5 pb-2 space-y-1">
                      <div class="flex items-baseline justify-between gap-2 text-sm">
                        <span class="text-base-content/70">Words</span>
                        <span class="font-mono tabular-nums" x-text="textStats.words.toLocaleString()
                          + ' of ' + (textStats.words + textStats.chrome).toLocaleString()"></span>
                      </div>
                      <div class="flex items-baseline justify-between gap-2 text-sm">
                        <span class="text-base-content/70">Sentences</span>
                        <span class="font-mono tabular-nums" x-text="textStats.sentences.toLocaleString() + ' · ' + textStats.avg + ' avg'"></span>
                      </div>
                      <div class="flex items-baseline justify-between gap-2 text-sm">
                        <span class="text-base-content/70">Reading time</span>
                        <span class="font-mono tabular-nums" x-text="'~' + textStats.minutes + ' min'"></span>
                      </div>
                    </div>

                    <!-- The two house rules that are decidable here and are
                         checked nowhere else. Zero is the expected reading, so
                         they render quiet and only take an accent when they
                         have something to report.
                         BOTH ARE PROSE RULES, so they are withheld on an app.
                         Measured, and this is not a precaution: the bare-path
                         check reads 186 on the pages gallery and 53 on
                         the app, because a file browser listing file names is
                         doing exactly what it should. Reporting those as
                         findings would be the pane's loudest number and its
                         least true one. -->
                    <div x-show="textStats.perRun >= 6">
                    <div class="px-2.5 pt-2 pb-0.5 text-[12px] uppercase tracking-wider text-base-content/50 font-semibold border-t border-base-300/60">House rules</div>
                    <div class="px-2.5 pb-2 space-y-1">
                      <div class="flex items-baseline justify-between gap-2 text-sm">
                        <span class="text-base-content/70">Em dashes</span>
                        <span class="font-mono tabular-nums"
                              :class="textStats.dashes ? 'text-warning font-semibold' : 'text-base-content/40'"
                              x-text="textStats.dashes"></span>
                      </div>
                      <div class="flex items-baseline justify-between gap-2 text-sm">
                        <span class="text-base-content/70" data-title-tip="Path-shaped tokens outside any link">Bare paths</span>
                        <span class="font-mono tabular-nums"
                              :class="textStats.barePaths ? 'text-warning font-semibold' : 'text-base-content/40'"
                              x-text="textStats.barePaths"></span>
                      </div>
                    </div>
                    </div>
                    <div x-show="textStats.perRun < 6"
                         class="px-2.5 py-2 border-t border-base-300/60 text-[12px] text-base-content/50 leading-snug">
                      House rules withheld: em dashes and bare paths are prose checks, and a listing of file
                      names is not prose.
                    </div>

                    <div x-show="textStats.longest" class="border-t border-base-300/60">
                      <div class="px-2.5 pt-2 pb-0.5 text-[12px] uppercase tracking-wider text-base-content/50 font-semibold">
                        Longest sentence <span class="font-mono normal-case tracking-normal text-base-content/40" x-text="textStats.longest + ' words'"></span>
                      </div>
                      <div class="px-2.5 pb-3 text-[13px] text-base-content/70 leading-snug" x-text="textStats.longestText"></div>
                    </div>

                    <!-- MATCH, in two lists that answer two questions.
                         REGISTERED is the primary: which curated, described
                         files this text names, looked up by exact string from
                         about 400 known paths. OTHER PATHS is the leftover
                         regex lane: path-shaped strings nothing has
                         registered, split by whether the repo actually holds
                         them. The order is the confidence order. -->
                    <div class="border-t border-base-300/60">
                      <div class="flex items-center justify-between gap-2 px-2.5 pt-2 pb-0.5">
                        <div class="text-[12px] uppercase tracking-wider text-base-content/50 font-semibold">Registered files named</div>
                        <span x-show="textMatchState === 'loading'" class="loading loading-dots loading-xs text-primary"></span>
                        <!-- template x-if, not x-show. x-show and x-text on one
                             element BOTH evaluate; x-show only toggles display.
                             So a guard written as x-show does not protect the
                             readout beside it, which is the same mistake the
                             app banner made and the reason it is an x-if too. -->
                        <template x-if="textMatchState === 'done' && textMatch">
                          <span class="text-[12px] text-base-content/40"
                                x-text="textMatch.hits.length + ' of ' + textMatch.known"></span>
                        </template>
                      </div>

                      <div x-show="textMatchState === 'error'" class="px-2.5 pb-2 text-[13px] text-error break-words" x-text="textMatchError"></div>

                      <template x-if="textMatchState === 'done' && textMatch">
                        <div>
                          <div x-show="!textMatch.isHub" class="px-2.5 pb-2 text-[12px] text-base-content/50 leading-snug">
                            The registries live in the hub repo, so nothing is looked up for
                            <span class="font-mono" x-text="textMatch.repo"></span>.
                          </div>
                          <div x-show="textMatch.isHub && !textMatch.hits.length" class="px-2.5 pb-2 text-[13px] text-base-content/50 italic">
                            This text names no registered file.
                          </div>

                          <template x-for="h in textMatch.hits" :key="h.path">
                            <div class="border-t border-base-300/40">
                              <div class="flex items-baseline gap-1.5 px-2.5 pt-1.5 min-w-0">
                                <i class="ph ph-check text-success text-[13px] shrink-0"></i>
                                <a :href="h.blob" target="_blank"
                                   class="font-mono text-[13px] truncate min-w-0 link link-hover" x-text="h.path"></a>
                                <span x-show="h.tag" class="text-[11px] uppercase tracking-wide text-base-content/40 shrink-0" x-text="h.tag"></span>
                                <!-- A deployed page's own address is a better
                                     gloss than any sentence about it. -->
                                <a x-show="h.live" :href="h.live" target="_blank"
                                   class="shrink-0 text-[12px] link link-hover text-primary" data-title-tip="Open the live page">open</a>
                              </div>
                              <div x-show="h.what" class="px-2.5 pb-1.5 pl-[1.9rem] text-[12px] text-base-content/60 leading-snug" x-text="h.what"></div>
                              <div x-show="!h.what" class="px-2.5 pb-1.5 pl-[1.9rem] text-[12px] text-base-content/30 italic leading-snug">
                                registered in <span class="font-mono" x-text="h.from"></span>, with no description
                              </div>
                            </div>
                          </template>

                          <!-- A registry that would not read costs descriptions,
                               not rows. Said out loud, because an absent gloss
                               and a failed fetch rendered identically before
                               and made a broken registry look like a file
                               nobody had bothered to describe. -->
                          <div x-show="textMatch.failed.length" class="px-2.5 py-1.5 border-t border-base-300/40 text-[12px] text-warning leading-snug">
                            Could not read <span class="font-mono" x-text="textMatch.failed.join(', ')"></span>,
                            so anything they describe is missing its description here.
                          </div>

                          <template x-if="textMatch.other.length">
                            <div class="border-t border-base-300/60">
                              <div class="px-2.5 pt-2 pb-0.5 text-[12px] uppercase tracking-wider text-base-content/50 font-semibold">
                                Other paths named
                                <span class="font-mono normal-case tracking-normal text-base-content/40" x-text="textMatch.other.length"></span>
                              </div>
                              <div class="px-2.5 pb-1.5 text-[12px] text-base-content/50 leading-snug">
                                Path-shaped and unregistered. A tick means the repo holds the file at
                                <span class="font-mono" x-text="textMatch.ref"></span>.
                              </div>
                              <!-- A path known NOT to exist is not a link. The
                                   row already says the repo does not hold it,
                                   so offering a tap that lands on a 404 says
                                   the opposite of what the row just said. -->
                              <template x-for="o in textMatch.other" :key="o.path">
                                <a :href="o.exists === false ? null : o.blob"
                                   :target="o.exists === false ? null : '_blank'"
                                   class="flex items-baseline gap-1.5 px-2.5 py-1 border-t border-base-300/40"
                                   :class="o.exists === false ? 'cursor-default' : 'hover:bg-base-200/60'">
                                  <i class="ph text-[13px] shrink-0"
                                     :class="o.exists === true ? 'ph-check text-base-content/40'
                                           : o.exists === false ? 'ph-x text-base-content/30' : 'ph-minus text-base-content/20'"></i>
                                  <span class="font-mono text-[13px] truncate min-w-0"
                                        :class="o.exists === false ? 'text-base-content/40 line-through' : 'text-base-content/70'"
                                        x-text="o.path"></span>
                                  <span x-show="o.exists === false" class="text-[11px] uppercase tracking-wide text-base-content/30 shrink-0">not in repo</span>
                                </a>
                              </template>
                              <div x-show="textMatch.truncated" class="px-2.5 py-1.5 text-[12px] text-warning">
                                The repo tree came back truncated, so a cross here may be the tree's fault.
                              </div>
                            </div>
                          </template>
                        </div>
                      </template>
                    </div>

                    <!-- What this pane deliberately does not do. Named in the
                         UI rather than only in the doc, because an analysis
                         surface that stays silent about its own boundary is
                         read as complete. -->
                    <div class="px-2.5 py-2 border-t border-base-300/60 text-[12px] text-base-content/50 leading-snug">
                      Literal retained variants and registered file names only, and no model. The estate
                      keeps no committed vocabulary keyed by the words prose actually uses, so terms of art
                      and semantic neighbours are not looked up here.
                    </div>
                  </div>
                </template>
              </div>

              <div x-init="_crumbD('d:render-body')" x-show="activeTab === 'render'" class="min-h-0 flex-1 flex flex-col">
                <div x-show="!path" class="text-sm text-base-content/50 italic px-3 py-6 text-center">
                  No page path detected on this URL.
                </div>
                <template x-if="path">
                  <div class="p-2 flex flex-col gap-2 min-h-0 flex-1">
                    <!-- THE GUIDE: the branch's own account of itself, which is
                         its guide PR body. The list that used to fill this space
                         answered "what other refs exist", a question worth one
                         bar and a dropdown, not a whole tab. This answers "what
                         is this branch, and what should I look at", which is the
                         question you actually have while standing in a preview.
                         The body is written to be that answer (see
                         docs/CONVERSATION.md), so the fab is reading a document
                         that already exists rather than inventing a report.
                         The links inside it are re-aimed on the way in: a blob
                         link to a page becomes a toss of that page at this ref,
                         a blob link to markdown or data becomes a data-view
                         read. So the guide stops being a list of addresses to
                         copy and becomes the thing it describes, one tap deep. -->
                    <div x-init="_crumbD('d:rb-guide')" class="min-h-0 flex-1 flex flex-col">
                      <!-- THE PR CARD'S HEAD (owner, 2026-12-08: "structure it a
                           little more intentionally, confidently, as the PR
                           info for this branch that has been designated"). A
                           BRANCH VIEW label with the frisbee, then the PR's
                           number and state badge, then its title (below, in
                           the body). Off the default branch only: the default
                           branch is what branch views are measured against,
                           so it keeps the plain standing report. -->
                      <div class="flex items-center justify-between gap-2 mb-1 shrink-0" data-branch-view-head>
                        <div x-show="branchViewLabel" class="flex items-center gap-1.5 min-w-0" data-branch-view-label>
                          <span aria-hidden="true" class="text-lg leading-none">🥏</span>
                          <span class="text-[12px] font-bold uppercase tracking-widest text-base-content/70">Branch view</span>
                          <i x-show="branchNote" class="ph ph-key text-warning/80" :data-title-tip="branchNote"></i>
                        </div>
                        <i x-show="!branchViewLabel && branchNote" class="ph ph-key text-warning/80" :data-title-tip="branchNote"></i>
                        <!-- The PR walk. A branch outlives its PR here: a merge
                             ends the PR, the next push opens another, and the
                             merged one's body is often the better account of
                             what the branch did. So the arrows step through
                             every PR the branch has had, newest first, and the
                             pair only appears when there is more than one. -->
                        <template x-if="guideCount > 1">
                          <div class="ml-auto flex items-center gap-0.5 shrink-0">
                            <button @click="stepGuide(1)" :disabled="guideIdx >= guideCount - 1"
                                    class="px-0.5 opacity-50 hover:opacity-100 disabled:opacity-20 transition-opacity"
                                    data-title-tip="Older PR for this branch" aria-label="Older PR">
                              <i class="ph ph-caret-left text-sm"></i>
                            </button>
                            <span class="text-[11px] font-mono opacity-50 tabular-nums"
                                  x-text="(guideIdx + 1) + '/' + guideCount"></span>
                            <button @click="stepGuide(-1)" :disabled="guideIdx <= 0"
                                    class="px-0.5 opacity-50 hover:opacity-100 disabled:opacity-20 transition-opacity"
                                    data-title-tip="Newer PR for this branch" aria-label="Newer PR">
                              <i class="ph ph-caret-right text-sm"></i>
                            </button>
                          </div>
                        </template>
                      </div>

                      <div x-show="guideBusy" class="flex justify-center py-3 shrink-0">
                        <span class="loading loading-dots loading-md opacity-50"></span>
                      </div>

                      <div x-show="!guideBusy" class="min-h-0 flex-1 overflow-y-auto overscroll-contain">
                        <template x-if="guidePr">
                          <div class="flex flex-col gap-2">
                            <div class="flex items-center gap-2 min-w-0" data-branch-view-pr>
                              <a :href="prUrl(guidePr.number)" target="_blank" rel="noopener"
                                 class="font-mono text-sm font-semibold link link-hover" x-text="'PR #' + guidePr.number"></a>
                              <span class="badge badge-sm badge-soft" :class="guideState.cls" x-text="guideState.label"></span>
                            </div>
                            <h3 class="text-base font-semibold leading-snug" x-text="guidePr.title"></h3>

                            <!-- What the body points at, lifted out of it. The
                                 prose still carries every link in place; this
                                 strip is the same set with the prose removed,
                                 for the reader who came to look rather than to
                                 read. Renderable targets only: a chip promising
                                 a render has to deliver one. -->
                            <div x-show="prTargets.length" class="flex flex-wrap gap-1">
                              <template x-for="t in prTargets" :key="t.url">
                                <a :href="t.url" @click.prevent="goTarget(t)" :data-title-tip="t.title"
                                   class="inline-flex items-center gap-1 max-w-full px-1.5 py-0.5 rounded border border-base-300 bg-base-200/60 hover:border-primary hover:text-primary transition-colors text-[12px] font-mono">
                                  <i class="ph shrink-0 text-sm" :class="t.icon"></i>
                                  <span class="truncate" x-text="t.label"></span>
                                </a>
                              </template>
                            </div>

                            <!-- Styled from kits/guide-render.js at drawer
                                 size, not from a class list here. The rules
                                 that decide whether a body is legible (list
                                 markers, link color, code, pre) are the same
                                 ones the branch page needs, and two copies of
                                 them is how one surface quietly loses its
                                 bullets. The kit carries the reason the
                                 typography plugin is not used.
                                 (No backticks in this comment: the template is
                                 a template literal and one would close it.) -->
                            <div x-show="prBodyHtml" x-html="prBodyHtml"
                                 @click="onGuideClick($event)"
                                 :class="guideBodyClass"></div>
                            <div x-show="!prBodyHtml && guidePr.body" class="text-[12px] opacity-50">Rendering…</div>
                            <div x-show="!guidePr.body" class="text-[12px] opacity-50 italic">This PR has an empty body.</div>
                          </div>
                        </template>

                        <!-- No PR, and still not blank. Two different nothings,
                             and conflating them would misreport: the default
                             branch is not missing a guide, it is the thing
                             guides are written against. Either way the STANDING
                             INFO below is shown, which is where the version chip
                             went: what commit this ref is at, which PR that code
                             came from, and how long ago. On the default branch
                             that is the only version question anyone has, and it
                             is the branch this pane is emptiest for. -->
                        <div x-show="!guidePr" class="flex flex-col gap-2 text-[13px]">
                          <!-- No prose. A ref with no PR says so in one chip; the
                               default branch says nothing, since the standing card
                               below is its whole answer. -->
                          <div x-show="(refLine || viewingRef) !== (defaultBranch || 'main')" class="text-[12px] opacity-50 italic"
                               x-text="'No pull request on ' + (refLine || viewingRef)"></div>
                          <!-- HISTORY, under a heading of its own (owner, 2026-11-02:
                               "is that part of the guide or is that below the
                               guide? I don't know what that represents"). Two
                               rows, each named for what it answers: the latest
                               pull request merged into this ref's history and
                               how many commits sit on it, and when this file
                               last changed. -->
                          <div x-show="ver" data-ref-history
                               class="mt-1 text-[12px] uppercase tracking-wider opacity-50 font-semibold">Branch history</div>
                          <div x-show="ver" class="flex flex-col gap-0.5 rounded border border-base-300/70 bg-base-200/40 px-2 py-1.5 text-[12px] min-w-0">
                            <div class="flex items-center gap-1.5 min-w-0">
                              <i class="ph ph-git-merge opacity-50 shrink-0"></i>
                              <span class="shrink-0 opacity-60">Last merge</span>
                              <template x-if="ver && ver.pr">
                                <a :href="ver.prUrl" target="_blank" rel="noopener"
                                   class="link link-hover text-primary font-mono shrink-0"
                                   :data-title-tip="ver.prTitle || ('pull request #' + ver.pr)"
                                   x-text="'#' + ver.pr"></a>
                              </template>
                              <span x-show="ver && !ver.pr" class="opacity-50">none in the last 30 commits</span>
                              <span x-show="ver && ver.pr && ver.ago" class="opacity-40 truncate ml-auto" x-text="ver && ver.ago"></span>
                            </div>
                            <div class="pl-5 text-[11px] opacity-60">
                              <span x-text="ver && (ver.since > 0 ? ver.since + ' commit' + (ver.since === 1 ? '' : 's') + ' since, up to ' : 'up to ')"></span>
                              <a :href="ver && ver.tipUrl" target="_blank" rel="noopener"
                                 class="link link-hover font-mono" x-text="'@' + (ver && ver.sha)"></a>
                            </div>
                          </div>
                          <!-- THE PAGE ITSELF: when this file last moved on this
                               ref, which the row above cannot say. One commits read
                               filtered by path (loadPageLast). -->
                          <div x-show="pageLast" data-ref-page-history
                               class="mt-1 text-[12px] uppercase tracking-wider opacity-50 font-semibold">Page history</div>
                          <div x-show="pageLast" class="flex flex-col gap-0.5 rounded border border-base-300/70 bg-base-200/40 px-2 py-1.5 text-[12px] min-w-0">
                            <div class="flex items-center gap-1.5 min-w-0">
                              <i class="ph ph-file-text opacity-50 shrink-0"></i>
                              <span class="shrink-0 opacity-60">This file last changed</span>
                              <a :href="pageLast && pageLast.url" target="_blank" rel="noopener"
                                 class="link link-hover font-mono shrink-0" x-text="'@' + (pageLast && pageLast.sha)"></a>
                              <span x-show="pageLast && pageLast.ago" class="opacity-40 shrink-0 ml-auto" x-text="pageLast && pageLast.ago"></span>
                            </div>
                            <div class="pl-5 truncate text-[11px] opacity-70"
                                 :data-title-tip="pageLast && pageLast.subject" x-text="pageLast && pageLast.subject"></div>
                          </div>
                          <!-- Other versions, once the dropdown's scan has run; the
                               caret in the ref bar is what runs it. -->
                          <button x-show="pageBranchesLoaded && otherVersions.length" @click="toggleRefMenu()"
                                  class="self-start inline-flex items-center gap-1.5 px-2 py-1 rounded border border-base-300 hover:border-primary hover:text-primary transition-colors text-[12px]">
                            <i class="ph ph-git-branch"></i>
                            <span x-text="otherVersions.length + (otherVersions.length === 1 ? ' branch carries' : ' branches carry') + ' another version'"></span>
                          </button>
                          <div x-show="verLoading" class="text-[12px] opacity-50">checking version…</div>
                          <div x-show="verError" class="text-[12px] text-error/70 break-all" x-text="verError"></div>

                          <div class="flex flex-wrap gap-1">
                            <!-- What it refreshes is the two history rows above, so
                                 it says so and does both. -->
                            <button @click="loadVersion(true); loadPageLast(); loadPageChanges(null, true)" aria-label="Refresh the branch and page history"
                                    class="inline-flex items-center gap-1.5 px-2 py-1 rounded border border-base-300 hover:border-primary hover:text-primary transition-colors text-[12px]">
                              <i class="ph ph-arrows-clockwise"></i><span>Refresh history</span>
                            </button>
                          </div>
                        </div>
                        <div class="mt-2 flex flex-col gap-2">
                          <!-- PAGE CHANGES (inquiry page-changes-abbayb): the merged
                               pull requests that changed this page's or app
                               view's own files, under the guide or the history
                               rows, whichever the pane shows,
                               newest first, each with its guide's one sentence.
                               The row pins the page at that change's merge
                               commit, so the ref bar's pin row and its ✕ bring
                               the reader back; the walkthrough icon, where the
                               guide names a stored one (look=id), opens it at
                               that same commit, where every step was made.
                               Shared files (fab.js, say) are no page's own, so a
                               change to one is not listed here. loadPageChanges. -->
                          <div x-show="pageChanges.length || pageChangesBusy || pageChangesNote" data-page-changes
                               class="mt-1 text-[12px] uppercase tracking-wider opacity-50 font-semibold">Page changes</div>
                          <div x-show="pageChangesBusy &amp;&amp; !pageChanges.length" class="text-[12px] opacity-50">reading merged changes…</div>
                          <div x-show="pageChangesNote" class="text-[12px] opacity-50" x-text="pageChangesNote"></div>
                          <ul x-show="pageChanges.length" class="flex flex-col rounded border border-base-300/70 bg-base-200/40 divide-y divide-base-300/60 text-[12px] min-w-0">
                            <template x-for="c in pageChanges" :key="c.number">
                              <li class="flex items-start gap-1.5 px-2 py-1.5 min-w-0" data-page-change>
                                <button type="button" @click="goToRef(c.ref)" :disabled="viewingRef === c.sha"
                                        :aria-label="'Show this page at the merge of #' + c.number"
                                        class="flex min-w-0 flex-1 flex-col gap-0.5 text-left rounded -mx-1 px-1 hover:bg-base-content/10 disabled:cursor-default"
                                        :class="viewingRef === c.sha &amp;&amp; 'bg-warning/10'">
                                  <span class="flex items-center gap-1.5 min-w-0">
                                    <i class="ph ph-git-merge opacity-50 shrink-0"></i>
                                    <span class="font-mono shrink-0" x-text="'#' + c.number"></span>
                                    <span class="truncate opacity-60" x-text="c.title"></span>
                                    <span x-show="c.ago" class="shrink-0 opacity-40 ml-auto" x-text="c.ago"></span>
                                  </span>
                                  <span x-show="c.sentence" class="pl-5 text-[12px] leading-snug" x-text="c.sentence"></span>
                                </button>
                                <span class="flex shrink-0 items-center gap-0.5 pt-px">
                                  <a x-show="c.walk" :href="c.walk" data-page-change-walk
                                     aria-label="Walkthrough of this change" data-title-tip="Walkthrough of this change, at its merge"
                                     class="inline-flex items-center justify-center size-5 rounded-full hover:bg-base-content/10">
                                    <i class="ph ph-footprints text-[13px] text-primary"></i>
                                  </a>
                                  <a :href="prUrl(c.number)" target="_blank" rel="noopener"
                                     :aria-label="'Pull request #' + c.number" :data-title-tip="'Pull request #' + c.number"
                                     class="inline-flex items-center justify-center size-5 rounded-full hover:bg-base-content/10">
                                    <i class="ph ph-arrow-square-out text-[12px] opacity-50"></i>
                                  </a>
                                </span>
                              </li>
                            </template>
                          </ul>
                        </div>
                        <!-- ABOUT THIS PAGE, under the guide since 2026-12-13 (inquiry
                             fab-sidebar-state-y2oe6d, questions 4 and 5): what the page
                             says through its about declaration, or the components it
                             loads, then its notes. It was the first tab, About, until
                             Render became the first and default tab. openAbout runs
                             with loadGuide when the tab opens. -->
                        <div class="mt-3 border-t border-base-300/60 pt-2 space-y-3" data-fab-about data-fab-about-content>
                          <div class="text-[12px] uppercase tracking-wider opacity-50 font-semibold">About this page</div>
                        <!-- REFRESH: what refresh means for the page on screen, as its views
                             declared it (kits/view-declarations.js), each with when it last
                             ran, then the hard refresh. A scope of its own, so the FAB's
                             state carries none of it; the registry's event redraws it, and
                             a pointer over it re-reads the ages. No timer: an interval here
                             would hold every headless test of the FAB open. -->
                        <section data-fab-refresh data-at="fab-refresh" x-data="{ rs: [], tick: 0,
                            read() { const D = window.ViewDeclarations; this.rs = D ? D.refreshes().slice() : []; this.tick++; },
                            ago(r) { const t = window.ViewDeclarations?.lastAt(r) || 0; if (!t) return 'not run yet';
                              const s = Math.round((Date.now() - t) / 1000); return s < 60 ? s + ' s ago' : s < 3600 ? Math.round(s / 60) + ' min ago' : Math.round(s / 3600) + ' h ago'; } }"
                            x-init="read(); document.addEventListener('web-tools:views-declared', () => read())" @pointerenter="tick++">
                          <div class="text-[12px] uppercase tracking-wider text-base-content/50 font-semibold mb-1">Refresh</div>
                          <template x-for="(r, i) in rs" :key="r.label">
                            <div class="flex items-center gap-2 py-1">
                              <div class="grow min-w-0">
                                <div class="text-[13px]"><span x-text="r.label"></span><span x-show="(tick, r.label === window.ViewDeclarations?.defaultRefresh()?.label)" class="text-base-content/50"> · Ctrl or Cmd+R</span></div>
                                <div class="text-[12px] text-base-content/55" x-text="(tick, r.kind + ', ' + ago(r))"></div>
                              </div>
                              <button type="button" class="btn btn-ghost btn-xs max-sm:h-11 shrink-0" :disabled="!!r.busy"
                                      @click="window.ViewDeclarations.run(r)" :aria-label="r.label">
                                <i class="ph ph-arrows-clockwise text-base" :class="r.busy && 'animate-spin'" aria-hidden="true"></i>Run</button>
                            </div>
                          </template>
                          <p x-show="!rs.length" class="text-[12px] text-base-content/55 py-1">No refresh declared for this view; the browser's reload is the refresh.</p>
                          <div class="flex items-center gap-2 py-1">
                            <div class="grow min-w-0">
                              <div class="text-[13px]">Hard refresh</div>
                              <div class="text-[12px] text-base-content/55">Clear Cache Storage and reload past the browser cache</div>
                            </div>
                            <button type="button" class="btn btn-ghost btn-xs max-sm:h-11 shrink-0" @click="hardRefresh()" aria-label="Hard refresh">
                              <i class="ph ph-arrow-clockwise text-base" aria-hidden="true"></i>Reload</button>
                          </div>
                        </section>
                        <template x-if="pageAbout">
                          <div class="space-y-3">
                            <div>
                              <div class="text-[15px] font-semibold" x-text="pageAbout.title"></div>
                              <!-- NO text-balance. CSS text-wrap:balance evens the line lengths
                                   by narrowing the measure. The description takes the
                                   drawer's full width, as a view's reading text does. -->
                              <p x-show="(pageAbout.lede || []).length" class="text-[14px] leading-6 text-base-content/80 mt-1" data-fab-about-lede>
                                <template x-for="(p, i) in (pageAbout.lede || [])" :key="i"><span><template x-if="!p.run"><span x-text="p.t"></span></template><template x-if="!!p.run"><button type="button" @click="aboutRun(p.run)" :data-title-tip="p.tip || null"
                                  class="underline decoration-dotted underline-offset-4 hover:text-primary" x-text="p.t"></button></template></span></template>
                              </p>
                            </div>
                            <template x-for="(n, i) in (pageAbout.notes || [])" :key="'n' + i">
                              <p class="text-[13px] leading-5 text-base-content/70" x-text="n"></p>
                            </template>
                            <div x-show="(pageAbout.sources || []).length" data-fab-about-sources>
                              <div class="text-[12px] uppercase tracking-wider text-base-content/50 font-semibold mb-1">Sources</div>
                              <template x-for="s in (pageAbout.sources || [])" :key="s.addr || s.path">
                                <div class="flex items-start gap-1.5 py-1">
                                  <div class="grow min-w-0">
                                    <button type="button" @click="aboutRun(s.open)" class="font-mono text-[13px] text-left break-all hover:text-primary" x-text="s.path"></button>
                                    <div class="text-[12px] text-base-content/55 flex flex-wrap gap-x-2">
                                      <span x-text="s.role"></span><span class="font-mono break-all" x-text="s.repo + ' · ' + s.ref"></span>
                                    </div>
                                    <p x-show="s.note" class="text-[12px] text-base-content/55" x-text="s.note"></p>
                                  </div>
                                  <a x-show="s.href" :href="s.href" target="_blank" rel="noopener" data-title-tip="Open on GitHub"
                                     class="btn btn-ghost btn-square btn-xs max-sm:h-11 max-sm:w-11 shrink-0 text-base-content/60" :aria-label="'Open ' + s.path + ' on GitHub'">
                                    <i class="ph ph-github-logo text-base" aria-hidden="true"></i></a>
                                </div>
                              </template>
                            </div>
                            <template x-for="(sec, i) in (pageAbout.sections || [])" :key="'s' + i">
                              <section>
                                <div class="text-[13px] text-base-content/70 flex items-baseline gap-2 mb-1">
                                  <span x-text="sec.label"></span><span class="badge badge-ghost badge-sm font-mono" x-text="sec.rows.length"></span>
                                </div>
                                <div class="space-y-2">
                                  <template x-for="r in sec.rows" :key="r.term">
                                    <div class="text-[13px]">
                                      <span class="font-mono font-semibold text-base-content/70" x-text="r.term"></span>
                                      <template x-for="t in (r.tags || [])" :key="t"><span class="badge badge-ghost badge-sm ml-1" x-text="t"></span></template>
                                      <div class="text-base-content/60" x-text="r.gloss"></div>
                                      <div x-show="(r.values || []).length" class="mt-0.5 pl-2 border-l border-base-300">
                                        <template x-for="v in (r.values || [])" :key="v.v"><div><span class="font-mono text-primary/80" x-text="v.v"></span><span x-show="v.gloss" class="text-base-content/50" x-text="' ' + v.gloss"></span></div></template>
                                      </div>
                                    </div>
                                  </template>
                                </div>
                              </section>
                            </template>
                            <div x-show="(pageAbout.links || []).length" class="flex flex-wrap gap-x-3">
                              <template x-for="l in (pageAbout.links || [])" :key="l.label">
                                <button type="button" @click="aboutRun(l.run)" class="text-[13px] text-primary hover:underline" x-text="l.label + ' ↗'"></button>
                              </template>
                            </div>
                            <button x-show="pageAbout.record" type="button" @click="aboutRun(pageAbout.record && pageAbout.record.run)"
                                    class="text-[13px] text-primary hover:underline" x-text="((pageAbout.record && pageAbout.record.label) || '') + ' ↗'"></button>
                          </div>
                        </template>
                        <template x-if="!pageAbout">
                          <div class="space-y-2">
                            <div x-show="aboutComponentGroups.length > 0"
                                 class="text-[12px] uppercase tracking-wider text-base-content/50 font-semibold"
                                 data-fab-about-components-head>Components loaded on this page</div>
                            <template x-for="g in aboutComponentGroups" :key="g.key">
                              <div class="text-[13px]">
                                <div class="flex items-center gap-1.5 flex-wrap">
                                  <i class="ph text-sm shrink-0" :class="compKind(g).icon" :data-title-tip="compKind(g).tip" aria-hidden="true"></i>
                                  <span class="font-mono font-semibold text-base-content/70" x-text="g.name"></span>
                                  <span x-show="g.shell && viaToss" class="text-[11px] uppercase tracking-wide text-base-content/40">shell</span>
                                  <a x-show="compMapHref(g)" :href="compMapHref(g)" target="_blank" rel="noopener"
                                     @click="openCompInMap(g, $event)"
                                     class="ml-auto size-5 flex items-center justify-center rounded text-base-content/50 hover:text-primary hover:bg-base-200"
                                     data-title-tip="Open in Map > Components" aria-label="Open in Map > Components">
                                    <i class="ph ph-map-trifold text-xs" aria-hidden="true"></i>
                                  </a>
                                </div>
                                <p class="text-base-content/70 leading-5 mt-0.5" x-text="g.description"></p>
                              </div>
                            </template>
                            <p x-show="aboutComponentGroups.length === 0" class="text-[13px] text-base-content/50">No description declared.</p>
                          </div>
                        </template>
                        <div class="border-t border-base-300 pt-2" data-fab-note-list>
                          <div class="flex items-center justify-between gap-2">
                            <span class="text-[13px] font-semibold text-base-content/70" x-text="noteLoaded ? notesList.length + (notesList.length === 1 ? ' note' : ' notes') : 'Notes'"></span>
                            <div class="flex items-center gap-1">
                              <button x-show="notesList.length" @click="noteCopyAll()" class="btn btn-ghost btn-xs gap-1" aria-label="Copy notes">
                                <i class="ph ph-copy"></i> Copy
                              </button>
                              <!-- The composer is the floor panel's Notes tab, so
                                   a note is written with the page in view; the notes
                                   already written stay here, beside what the page
                                   says about itself. -->
                              <button @click="openNotes()" class="btn btn-ghost btn-xs gap-1" data-fab-about-write aria-label="Write a note">
                                <i class="ph ph-chat-text"></i> Write
                              </button>
                            </div>
                          </div>
                          <span x-show="noteLoading" class="loading loading-dots loading-xs" aria-label="Loading notes"></span>
                          <template x-for="n in notesList" :key="n.id">
                            <div class="py-2 border-t border-base-200" :class="n.depth ? 'pl-3 border-l border-base-300' : ''">
                              <div class="text-[12px] text-base-content/50" :data-vote="n.vote || null"
                                   x-text="n.author + ' · ' + n.at.slice(0, 10) + (n.vote === 'up' ? ' · votes up' : n.vote === 'down' ? ' · votes down' : '')"></div>
                              <blockquote x-show="n.anchor && n.anchor.exact" class="border-l-2 border-base-300 pl-2 mt-1 text-sm italic text-base-content/60" x-text="n.anchor && n.anchor.exact"></blockquote>
                              <p class="text-sm leading-relaxed whitespace-pre-wrap break-words" x-text="n.text"></p>
                            </div>
                          </template>
                        </div>
                        </div>
                        </div>
                      </div>
                    </div>

                    <div x-show="frameError" class="text-[12px] text-error font-mono break-all shrink-0" x-text="frameError"></div>

                    <div x-init="_crumbD('d:rb-take')" class="contents"></div>
                    <!-- The take browser. A phone cannot expose the descriptions
                         that used to live only in title attributes, so a row of
                         terse buttons asked the reader to act before they knew
                         what each output contained. One house-deck door now
                         turns those outputs into full cards: swipe to compare,
                         then use the one explicit verb on the card. The page's
                         own actions follow as a plain row; the region takes are
                         Peek's verbs on the picked element. -->
                    <div class="border-t border-base-300/60 pt-2 pb-2 flex flex-col gap-1.5 shrink-0">
                      <div class="flex items-baseline gap-1.5 px-0.5">
                        <span class="text-[12px] uppercase tracking-wider opacity-40 font-semibold shrink-0">Take</span>
                        <span class="text-[12px] font-mono opacity-70 truncate" :data-title-tip="takeDetail" x-text="takeSubject"></span>
                        <span x-show="outBusy" class="loading loading-spinner loading-xs ml-auto shrink-0"></span>
                      </div>
                      <button @click="openTakeDeck()" data-fab-take-browser
                              :disabled="outBusy || !takeDeckItems.length"
                              class="btn btn-sm w-full justify-start gap-2 border-base-300 bg-base-100 shadow-none">
                        <i class="ph ph-cards-three text-lg text-primary"></i>
                        <span class="font-semibold">Browse outputs</span>
                        <span class="ml-auto font-mono text-[11px] opacity-50"
                              x-text="takeDeckItems.length"></span>
                        <i class="ph ph-caret-right text-xs opacity-40"></i>
                      </button>
                      <div x-show="pageActionRow.length" class="flex flex-wrap items-center gap-1" data-fab-page-actions>
                        <span class="text-[12px] uppercase tracking-wider opacity-40 font-semibold shrink-0 px-0.5 mr-0.5">Page</span>
                        <template x-for="a in pageActionRow" :key="a.key">
                          <button @click="runAction(a)" :data-title-tip="a.desc"
                                  :class="outBusy &amp;&amp; 'pointer-events-none opacity-60'"
                                  class="btn btn-xs btn-ghost bg-base-200 hover:bg-base-300 gap-1 font-normal px-1.5 max-w-full">
                            <i class="ph shrink-0 text-sm opacity-60" :class="a.icon"></i>
                            <span class="truncate" x-text="a.label"></span>
                            <i x-show="viaToss &amp;&amp; a.side === 'shell'"
                               class="ph ph-browsers shrink-0 text-xs opacity-40"></i>
                          </button>
                        </template>
                      </div>
                    </div>
                      <div x-show="outMsg" class="text-[12px] text-success font-mono break-all" x-text="outMsg"></div>
                      <div x-show="outError" class="text-[12px] text-error font-mono break-all" x-text="outError"></div>
                    </div>
                  </template>
                </div>
              </div>

            <!-- Compact borderless quick-links dock matching the off-site Userscripts
                 launcher: Tools, Bridge, and Antigravity primary links on the
                 left, labeled AI tools beside them. -->
            <nav data-fab-dock aria-label="Favorite links"
                 class="shrink-0 flex items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden border-t border-base-300 bg-base-100 pl-2 pr-2 pt-1 pb-[max(0.32rem,env(safe-area-inset-bottom,0px))]">
              <div class="inline-flex items-center gap-0.5 shrink-0">
                <a :href="homeUrl" @click.prevent="goHome()" aria-label="Web Tools" data-title-tip="Open Web Tools" data-fab-dock-home
                   class="inline-flex flex-col items-center justify-center gap-1 pointer-coarse:min-h-[42px] px-1.5 py-1 rounded-[7px] border border-transparent hover:bg-base-200 focus-visible:outline-none focus-visible:border-primary/60 text-base-content no-underline transition-colors shrink-0">
                  <svg viewBox="4.5 4.5 23 23" fill="#2563eb" class="size-5 shrink-0 block" aria-hidden="true"><path d="M10.5 6.474 H14.6 V11.723 A4.5 4.5 0 0 0 14.6 20.277 V25.526 H10.5 L5 16 Z M17.4 6.474 H21.5 L27 16 L21.5 25.526 H17.4 V20.277 A4.5 4.5 0 0 0 17.4 11.723 Z"/></svg>
                  <span class="text-[9.5px] font-semibold leading-none tracking-[0.01em] text-base-content/80 whitespace-nowrap">Tools</span>
                </a>
                <a :href="dockBridgeUrl || null" :target="dockBridgeUrl ? '_blank' : null" :rel="dockBridgeUrl ? 'noopener noreferrer' : null"
                   @click="!dockBridgeUrl && $event.preventDefault()"
                   aria-label="Bridge" :data-title-tip="dockBridgeUrl ? 'Open Bridge' : 'Bridge (sign in to Web Tools to load)'" data-fab-dock-bridge
                   :class="dockBridgeUrl ? '' : 'opacity-60'"
                   class="inline-flex flex-col items-center justify-center gap-1 pointer-coarse:min-h-[42px] px-1.5 py-1 rounded-[7px] border border-transparent hover:bg-base-200 focus-visible:outline-none focus-visible:border-primary/60 text-base-content no-underline transition-colors shrink-0">
                  <span class="contents" x-html="dockMark('bridge')"></span>
                  <span class="text-[9.5px] font-semibold leading-none tracking-[0.01em] text-base-content/80 whitespace-nowrap">Bridge</span>
                </a>
                <a href="https://antigravity.google.com/" target="_blank" rel="noopener noreferrer" aria-label="Antigravity" data-title-tip="Open Antigravity"
                   class="inline-flex flex-col items-center justify-center gap-1 pointer-coarse:min-h-[42px] px-1.5 py-1 rounded-[7px] border border-transparent hover:bg-base-200 focus-visible:outline-none focus-visible:border-primary/60 text-base-content no-underline transition-colors shrink-0">
                  <span class="contents" x-html="dockMark('antigravity')"></span>
                  <span class="text-[9.5px] font-semibold leading-none tracking-[0.01em] text-base-content/80 whitespace-nowrap">Antigravity</span>
                </a>
              </div>
              <span class="w-px h-6 bg-base-300 shrink-0" aria-hidden="true"></span>
              <div class="inline-flex items-center gap-0.5 shrink-0" role="group" aria-label="AI tools">
                <a href="https://claude.ai/code" target="_blank" rel="noopener noreferrer" aria-label="Claude Code" data-title-tip="Open Claude Code"
                   class="inline-flex flex-col items-center justify-center gap-1 pointer-coarse:min-h-[42px] px-1.5 py-1 rounded-[7px] border border-transparent hover:bg-base-200 focus-visible:outline-none focus-visible:border-primary/60 text-base-content no-underline transition-colors shrink-0">
                  <span class="contents" x-html="dockMark('claude')"></span>
                  <span class="text-[9.5px] font-semibold leading-none tracking-[0.01em] text-base-content/80 whitespace-nowrap">Claude Code</span>
                </a>
                <a href="https://chatgpt.com/codex" target="_blank" rel="noopener noreferrer" aria-label="Codex" data-title-tip="Open Codex"
                   class="inline-flex flex-col items-center justify-center gap-1 pointer-coarse:min-h-[42px] px-1.5 py-1 rounded-[7px] border border-transparent hover:bg-base-200 focus-visible:outline-none focus-visible:border-primary/60 text-base-content no-underline transition-colors shrink-0">
                  <span class="contents" x-html="dockMark('codex')"></span>
                  <span class="text-[9.5px] font-semibold leading-none tracking-[0.01em] text-base-content/80 whitespace-nowrap">Codex</span>
                </a>
                <a href="https://gemini.google.com" target="_blank" rel="noopener noreferrer" aria-label="Gemini" data-title-tip="Open Gemini"
                   class="inline-flex flex-col items-center justify-center gap-1 pointer-coarse:min-h-[42px] px-1.5 py-1 rounded-[7px] border border-transparent hover:bg-base-200 focus-visible:outline-none focus-visible:border-primary/60 text-base-content no-underline transition-colors shrink-0">
                  <span class="contents" x-html="dockMark('gemini')"></span>
                  <span class="text-[9.5px] font-semibold leading-none tracking-[0.01em] text-base-content/80 whitespace-nowrap">Gemini</span>
                </a>
              </div>
            </nav>

            <!-- THE LAST NODE OF THE WALK, and the crumb that separates two
                 answers the trail could not tell apart. Every mark above is a
                 node in the tree, so a trail ending at one of them says the
                 walk stopped there OR that the walk finished and something
                 after it died: the dom: mark is written from a $nextTick, which is not
                 synchronous, so the gap between the last mark and it contains
                 the browser's own layout and paint. d:end fires while the walk
                 is still running, so a trail that reaches it puts the death
                 past the DOM build entirely. -->
            <div x-init="_crumbD('d:end')" class="hidden"></div>
            </div>
          </template>

          </div>
        </div>`,

      x: 0, y: 0, sx: 0, sy: 0,
      down: false, dragged: false,
      dockBridgeUrl: '',
      // A link drag is in flight in the app (linkDrop), and over the launcher
      // or its drop wheel (linkOver, the wheel open). See the
      // 'web-tools:link-drag' listener in init. linkQuiet: a page zone or a
      // field under the pointer takes the drag, so the hint stands down.
      // dropAim: the wheel's target under the pointer ('open', 'stage'), or
      // ''.
      linkDrop: false, linkOver: false, linkQuiet: false, dropAim: '',
      // floorOver: the pointer is over the floor panel's drop face (open) or
      // the floor box (shut), so that target shows its stronger state.
      floorOver: false,
      // THE LAUNCHER COMES TO THE DROP (the owner, 2026-12-08): while a link
      // drag is in flight and no page zone or field takes it, the launcher
      // glides to the viewport's centre, so a drop does not mean carrying the
      // link to its corner. dropShift is the offset from its resting place to
      // the centre, read once at the drag's start and added to wrapStyle
      // while dropCentred; x and y never change, so nothing is persisted. It
      // returns when the drag ends (a drop, Escape, leaving the window: the
      // app's announcement lapses for each) or a zone takes the drag, unless
      // the pointer is already on the wheel. dropGlide holds the transition
      // for the trip either way; reduced motion jumps (motion-reduce).
      dropShift: null, dropGlide: false, _dropGlideT: 0,
      get dropCentred() { return !!this.dropShift && this.linkDrop && (!this.linkQuiet || this.linkOver); },
      _readDropShift() {
        this.dropShift = null;
        if (this.docked || this.tuckNow || this.stow) return;
        const r = this._wrapRect();
        if (!r || !r.width) return;
        this.dropShift = { dx: window.innerWidth / 2 - (r.left + r.width / 2), dy: window.innerHeight / 2 - (r.top + r.height / 2) };
      },
      _glideDrop() {
        this.dropGlide = true;
        clearTimeout(this._dropGlideT);
        this._dropGlideT = setTimeout(() => { this.dropGlide = false; }, 320);
      },
      // THE DROP EARS' SIZE: an ear is 80px (DROP_HALF 40), 88px lit
      // (scale-110). Adjacent ears' centres stand DROP_CHORD apart at least,
      // a lit ear's width and 8px. On the base radius of 104, adjacent ears 56
      // degrees apart (DROP_STEP) stand about 98px apart, and clear the disc,
      // ringed and grown while the pointer is over it, by about 20px.
      // Centred, up to seven ears (three built-ins and four a page declared) keep
      // that step and radius and wrap down around the disc; at a corner the
      // arc stays within a quarter turn, so more ears narrow the step and
      // push the radius out (dropSpread). The app keeps its dock pads clear
      // of the wheel's keep (dropKeep).
      DROP_R: 104, DROP_HALF: 40, DROP_STEP: 56, DROP_CHORD: 96,
      get dropSpread() {
        const n = 3 + this.dropExtras.length;
        const step = Math.min(this.DROP_STEP, this.dropCentred ? 360 / n : 90 / (n - 1));
        return { step, r: Math.max(this.DROP_R, Math.ceil(this.DROP_CHORD / 2 / Math.sin(step * Math.PI / 360))) };
      },
      // THE WHEEL'S KEEP: the boxes the disc and each ear take while the
      // ears stand, each as large as when lit (an ear 88px, the disc 62px),
      // as offsets from the disc's centre { l, t, r, b }. The app keeps its
      // dock pads 12px clear of each (app/index.html, dropPads). dropKeep is
      // their bounding box, 12px larger, to which the hit area between the
      // ears is clipped (dropBackdropStyle).
      get dropKeeps() {
        const e = Math.ceil(this.DROP_HALF * 1.1), d = 31;
        return [{ l: -d, t: -d, r: d, b: d }, ...this.dropEars.map(g => ({ l: g.dx - e, t: g.dy - e, r: g.dx + e, b: g.dy + e }))];
      },
      get dropKeep() {
        const k = this.dropKeeps;
        return { l: Math.min(...k.map(b => b.l)) - 12, t: Math.min(...k.map(b => b.t)) - 12,
          r: Math.max(...k.map(b => b.r)) + 12, b: Math.max(...k.map(b => b.b)) + 12 };
      },
      // Which way the ears open, as a sign per axis: into the page, away
      // from the nearer edge on each axis. Set at the drag's start.
      dropDir: { x: -1, y: -1 },
      // The buttons pages declared at the drag's start (the declaration
      // shape is at DROP_BUTTONS_ASK, near the top of this file).
      dropExtras: [],
      // The ears rise as soon as the launcher reaches the centre, without
      // waiting for the pointer to reach it (the owner, 2026-12-08: "the bunny
      // ear buttons can just appear when it comes center, not needing to wait
      // for me to actually hover over the fab"). Where the launcher stays home
      // (docked, tucked, or a page zone takes the drag) they still wait.
      get dropWheel() { return this.linkOver || this.dropCentred; },
      // THE EARS (the owner, 2026-12-08: "bunny ear position", no backing
      // circle; "the two bunny ear options could still be labeled cleanly"): round icon buttons on an arc about one axis,
      // the built-ins first (Stage, Go, Open), then a page's own.
      // With the launcher at the viewport's centre the axis points straight
      // up, so Go stands straight above it with Stage to its left and Open to
      // its right (the owner, 2026-12-11: "a center one and left right of
      // it"); at a
      // corner it points along the diagonal into the page. Screen degrees: 0
      // points right, 90 down, so the first ear is the left one.
      get dropEars() {
        let axis = 270;
        if (!this.dropCentred) {
          const h = this.dropDir.x < 0 ? 180 : 0;
          let v = this.dropDir.y < 0 ? 270 : 90;
          if (Math.abs(v - h) > 180) v -= 360;
          axis = (h + v) / 2;
        }
        const ears = [
          { key: 'stage', label: 'Stage', title: 'Stage the link, even a Web Tools one', icon: 'ph-tray-arrow-down' },
          { key: 'go', label: 'Go', title: 'Go: a Web Tools link opens in the app, any other link stages', icon: 'ph-arrow-square-in' },
          { key: 'open', label: 'Open', title: 'Open: leave the app for the link itself', icon: 'ph-arrow-square-out' },
          ...this.dropExtras.map(b => ({ key: 'page:' + b.id, label: b.label, title: b.label, icon: b.icon })),
        ];
        const { step, r } = this.dropSpread;
        return ears.map((g, i) => {
          const at = radialOffset(axis + (i - (ears.length - 1) / 2) * step, r);
          // The CSS translate property, not transform: Tailwind's scale-125 is
          // the scale property, which the browser applies outside transform,
          // so a translate in transform would grow with the ear and push it
          // off its place on the arc.
          return { ...g, ...at, style: { translate: (at.dx - this.DROP_HALF) + 'px ' + (at.dy - this.DROP_HALF) + 'px' } };
        });
      },
      // Style objects, not strings: a string :style replaces the element's
      // whole style attribute, x-show's display:none with it.
      // The hit area between the ears: an invisible disc 12px past a lit
      // ear's reach, centred on the launcher, so the pointer can cross from one ear
      // to the next without leaving the launcher's wrapper. A drop on it is a
      // miss (data-fab-drop empty). It is clipped to the wheel's keep
      // (dropKeep), and clip-path clips hit-testing too: with the ears
      // above the disc, the half of the disc below it took the pointer over
      // the floor panel for nothing. The app's dock pads stand above it
      // where the two meet.
      get dropBackdropStyle() {
        const r = this.dropSpread.r + this.DROP_HALF * 1.1 + 12, k = this.dropKeep;
        const at = (v) => Math.max(0, Math.round(v)) + 'px';
        return { left: -r + 'px', top: -r + 'px', width: 2 * r + 'px', height: 2 * r + 'px',
          clipPath: `inset(${at(r + k.t)} ${at(r - k.r)} ${at(r - k.b)} ${at(r + k.l)})` };
      },
      // The page buttons, read at the drag's start: this document's, at
      // once, and each framed page's as its answer arrives
      // (_dropButtonsHeard). A frame that does not load this file says
      // nothing, and gets no button.
      _askDropButtons() {
        DROP_SOURCES.clear();
        this.dropExtras = [];
        this._addDropButtons(dropButtonsIn(window), { win: window, origin: '' });
        for (const f of framesUnder(window)) try { f.postMessage({ type: DROP_BUTTONS_ASK }, '*'); } catch (e) {}
      },
      _addDropButtons(list, src) {
        const add = cleanDropButtons(list).filter(b => !DROP_SOURCES.has(b.id)).slice(0, Math.max(0, 4 - this.dropExtras.length));
        add.forEach(b => DROP_SOURCES.set(b.id, src));
        if (add.length) this.dropExtras = [...this.dropExtras, ...add];
      },
      _dropButtonsHeard(e) {
        const d = e.data;
        if (!this.linkDrop || !d || d.type !== DROP_BUTTONS || !e.source) return;
        if (!framesUnder(window).includes(e.source)) return;
        this._addDropButtons(d.buttons, { win: e.source, origin: e.origin });
      },
      // A drop on a page's button, or the reception card's copy of it: the
      // page that declared it gets its event. `drop` is { uri, text }.
      // THE RECEPTION CARD (the Stage page's markup comment says what it
      // shows). The app hands it the drop it read at release, since a
      // DataTransfer is unreadable afterwards: { uri, text, reading, lookup },
      // reading being LinkRoute.describe's and lookup the app's answer to
      // "does the estate know this?" (app/index.html, dropLookup), given as
      // a value or as a promise of one:
      //   { state: 'found', source, rows: [[label, value]…] }
      //   { state: 'missing', note, link? }   the shape matched, no record
      //   { state: 'unchecked', note }        a lookup exists but could not run
      //   { state: 'none' }                   no lookup for this kind; the
      //                                       card then shows no lookup line
      // While a promise runs the card says 'pending'; a later drop replaces
      // the card, and the earlier answer is then dropped. The page buttons
      // are the ones declared for this drag. The card leads the Stage page,
      // and the panel stays there when the card is put away or acted on.
      // THE REFERENT (kits/link-referent.js) is what the card is about: the
      // walkthrough, view, pull request, file, session or page the link
      // names, not the link. `referent` is the caller's resolve(), a value or
      // a promise; until it answers, or where none is given, the card draws
      // the kit's sketch from the address alone, and with no kit loaded a
      // bare one of its own (dropSketch).
      dropCard: null,
      receiveDrop({ uri = '', text = '', reading = null, lookup = null, referent = null } = {}) {
        const r = { kind: 'other', repo: '', ref: '', path: '', pr: '', opens: 'the Stage', ...(reading || {}) };
        const pending = !!lookup && typeof lookup.then === 'function';
        const refPending = !!referent && typeof referent.then === 'function';
        this.dropCard = { uri: String(uri), text: String(text), reading: r, buttons: this.dropExtras.map(b => ({ ...b })),
          lookup: pending ? { state: 'pending' } : (lookup || { state: 'none' }),
          ref: (!refPending && referent) || this.dropSketch(String(uri || text), r), refPending, imgFailed: false };
        const card = this.dropCard;
        if (pending) lookup.then(
          (res) => { if (this.dropCard === card) card.lookup = res || { state: 'none' }; },
          () => { if (this.dropCard === card) card.lookup = { state: 'unchecked', note: 'The lookup failed' }; });
        if (refPending) referent.then(
          (res) => { if (this.dropCard === card) { if (res) card.ref = res; card.refPending = false; } },
          () => { if (this.dropCard === card) card.refPending = false; });
        this.openFloor('stage');
      },
      dropSketch(uri, reading) {
        if (window.LinkReferent) return window.LinkReferent.sketch(uri, reading, { viewIcon: (k) => window.__app?.viewIconOf?.(k) || '' });
        let host = '';
        try { host = new URL(uri).host; } catch (e) {}
        return { noun: 'Link', icon: 'ph-link-simple', img: '', title: host || uri, sub: '', note: '', preview: '', state: null, chips: [] };
      },
      // The referent as drawn: the kit's, with what the app's lookup found
      // folded in. A session's record names it (its title, else its opening
      // ask) and gives its state; a branch the activity cache lists is marked.
      get dropRef() {
        const card = this.dropCard;
        if (!card) return { chips: [] };
        const ref = { chips: [], ...card.ref }, lk = card.lookup || {};
        if (lk.state === 'found' && card.reading.kind === 'session') {
          const row = Object.fromEntries(lk.rows || []);
          Object.assign(ref, { title: row.Title || row.Ask || ref.title, sub: [row.Record, row.Length, row.Repos].filter(Boolean).join(' · '),
            note: row.Title && row.Ask ? row.Ask : ref.note,
            state: row.State ? this.dropSessionState(row.State) : ref.state });
        }
        if (lk.state === 'found' && card.reading.kind === 'branch') ref.state = { label: 'In the activity cache', tone: 'success' };
        if (lk.state === 'missing' && card.reading.kind === 'session') ref.state = { label: 'No record yet', tone: 'warning' };
        return ref;
      },
      // A session record's State is a closing-state key ('look', 'merged');
      // the badge reads it as the reader's replies do, glyph and name
      // ("👁️‍🗨️ Have a look"), from kits/closing-state.js. A key the kit does
      // not know shows as it came.
      dropSessionState(key) {
        const CS = window.ClosingState, gloss = CS?.GLOSS?.[key];
        if (!gloss) return { label: key, tone: 'neutral' };
        const tone = { merged: 'secondary', closed: 'error', clean: 'neutral', ready: 'success', pending: 'warning', attention: 'warning' }[key] || 'neutral';
        return { label: (CS.GLYPH?.[key] ? CS.GLYPH[key] + ' ' : '') + gloss.split(':')[0], tone };
      },
      get dropCardBusy() { return !!this.dropCard && (this.dropCard.refPending || this.dropCard.lookup?.state === 'pending'); },
      // The provenance line: that this came from a dropped link, as its host
      // and path, the whole address in the tip.
      get dropCardSource() {
        const c = this.dropCard;
        if (!c) return '';
        try { const u = new URL(c.uri); return u.host.replace(/^www\./, '') + decodeURIComponent(u.pathname).replace(/\/$/, '') + (u.search || u.hash ? '…' : ''); }
        catch (e) { return c.uri || c.text; }
      },
      // A web address, which Open can leave the app for.
      get dropCardWeb() { return /^https?:\/\//i.test(this.dropCard?.uri || ''); },
      // THE CARD'S ACTIONS, BY KIND (inquiries/drop-reception-ty6mwn.md,
      // questions 6 (B) and the owner's 2026-12-15 22:07Z review): the first
      // is the card itself, so a tap on the referent opens it; the rest are
      // icons on the card's provenance line. Each is { how, label, icon, tip,
      // href? }, `how` being dropCardDo's 'stage' or 'go', or 'link', an
      // anchor to `href` in a new tab.
      //   app address, page     go; Stage. A new tab would reach the same
      //                         address, so it is not offered.
      //   session, branch       go (its deck); Stage, and the session on
      //                         claude.ai or the branch on GitHub
      //   session, no record    the session on claude.ai; Stage
      //   placed file, repo, PR go (the view it opens); Stage, and the link
      //                         itself on GitHub
      //   unplaced web address  the page, in a new tab; Stage
      //   anything else         Stage
      get dropCardActions() {
        const card = this.dropCard;
        if (!card) return [];
        const r = card.reading, lk = card.lookup || {}, k = r.kind;
        const placed = r.opens !== 'the Stage';
        const stage = { how: 'stage', label: 'Stage', icon: 'ph-tray-arrow-down', tip: 'Stage the link, even a Web Tools one' };
        const go = (label) => ({ how: 'go', label, icon: 'ph-arrow-square-in', tip: r.where ? 'Opens ' + r.where : label });
        const link = (href, label) => ({ how: 'link', href, label, icon: 'ph-arrow-square-out', tip: label + ', in a new tab' });
        let host = '';
        try { host = new URL(card.uri).host; } catch (e) {}
        const open = this.dropCardWeb ? [link(card.uri, host === 'github.com' ? 'Open on GitHub' : 'Open the page')] : [];
        if (k === 'session' && lk.state === 'missing') return lk.link ? [link(lk.link, lk.linkLabel || 'Open on claude.ai'), stage] : [stage, ...open];
        if (!placed) return [...open, stage];
        if (k === 'app address' || k === 'page') return [go('Open here'), stage];
        if (k === 'session' || k === 'branch') {
          const out = this.dropCardOutside;
          return [go('Open deck'), stage, ...(out ? [link(out.href, out.label)] : [])];
        }
        const v = r.view || '';
        return [go(!v ? 'Open here' : / page$/.test(v) ? 'Open ' + v.toLowerCase() : 'Open in ' + v), stage, ...open];
      },
      get dropCardPrimary() { return this.dropCardActions[0] || null; },
      get dropCardMore() { return this.dropCardActions.slice(1); },
      // Where a session or branch lives outside the app: the lookup's link
      // when it gave one, else claude.ai for a full session id, or GitHub for
      // a branch whose repository is named in full.
      get dropCardOutside() {
        const card = this.dropCard, r = card?.reading;
        if (!r) return null;
        if (card.lookup?.link) return { href: card.lookup.link, label: card.lookup.linkLabel || 'Open it' };
        const sid = r.kind === 'session' && String(card.uri || card.text).match(/session_[A-Za-z0-9]+/);
        if (sid) return { href: 'https://claude.ai/code/' + sid[0], label: 'Open on claude.ai' };
        const GH = window.RepoAddress?.github;
        if (GH && r.kind === 'branch' && /^[\w.-]+\/[\w.-]+$/.test(r.repo || '') && r.ref) return { href: GH.tree(r.repo, r.ref), label: 'Open on GitHub' };
        return null;
      },
      // A tap on the card or one of its icons: a link leaves in a new tab and
      // puts the card away after the click has done its default; the rest
      // take the drop as that ear would have.
      dropCardPick(a, e) {
        if (!a) { e?.preventDefault(); return; }
        if (a.how === 'link') { setTimeout(() => this.dropCardClose(), 0); return; }
        e?.preventDefault();
        this.dropCardDo(a.how);
      },
      // The lookup line speaks only when the lookup could not answer: no
      // record, or why it could not run. A running lookup is the spinner by
      // the noun, and an answer is drawn into the referent (dropRef).
      get dropCardLookupShown() { return ['missing', 'unchecked'].includes(this.dropCard?.lookup?.state) && !!this.dropCard.lookup.note; },
      async dropCardDo(how) {
        const card = this.dropCard;
        if (!card) return;
        this.dropCardClose();
        if (how.startsWith('page:')) {
          if (!this.deliverDrop(how.slice(5), card)) Alpine.store('toast')?.('warning', 'That page is no longer listening for drops', 'alert-warning', 4000);
          return;
        }
        if (typeof window.__app?.takeDropped === 'function') await window.__app.takeDropped(card, how);
        else await this.takeLinkDrop(card, how);
      },
      dropCardClose() { this.dropCard = null; },
      // ── The Stage page ─────────────────────────────────────────────────
      // The app's staged set, the array the Stage view's bench reads
      // (Alpine.store('browser').stage), drawn as rows. Only the app stages
      // (StageIntake, alpineComponents/stage.js), so elsewhere the page
      // points at it. A repo file's text is read when its row opens, with
      // the client the bench reads by (srcGh), and kept by key.
      stageOpen: '', stageTexts: {}, stageBusy: false, stageDone: '',
      stageArmed: '', stageSending: false, stageSendNote: '',
      STAGE_PREVIEW: 6000,
      get stageHere() { return !!(window.StageIntake && window.__app); },
      // One row per staged item, in the stage's own order (the order the
      // bench's bundle keeps, so Copy matches the view's block). Each row is
      // marked as the bench marks it: a ref as a file, a local item as a
      // dashed file, a note as a note, a git change as a commit.
      get floorStaged() {
        const IN = window.StageIntake, items = Alpine.store('browser')?.stage;
        if (!IN || !Array.isArray(items)) return [];
        const noted = new Set(items.map(it => it.noteFor).filter(Boolean));
        return items.map(it => {
          const key = IN.keyOf(it), hasNote = noted.has(key);
          if (it.local) return { key, it, local: true, binary: !it.isText, name: it.name, label: it.name, shown: it.name, href: '', hasNote,
            size: this.fmtB(it.size),
            icon: it.isGitChange ? 'ph-git-commit text-primary' : it.noteFor ? 'ph-chat-teardrop-text text-primary' : 'ph-file-dashed text-warning' };
          const label = window.StageLink.fmtItem(it);
          return { key, it, local: false, binary: false, name: String(it.path).split('/').pop(), label, shown: it.path, size: '', hasNote, home: floorHomeOf(it.path).label,
            icon: 'ph-file text-info', group: it.repo + (it.ref ? '@' + it.ref : ''),
            href: window.RepoAddress?.github.of(it) || '' };
        });
      },
      // The bench's grouping (stage.js groups, localItems): a card per
      // repo@ref, then one card of local items, where a note sits directly
      // under the item it is about.
      get floorStageGroups() {
        const rows = this.floorStaged, out = new Map();
        for (const r of rows) if (!r.local) {
          if (!out.has(r.group)) out.set(r.group, { key: r.group, label: r.group, icon: 'ph-git-branch', rows: [] });
          out.get(r.group).rows.push(r);
        }
        const local = rows.filter(r => r.local), notes = local.filter(r => r.it.noteFor), placed = new Set(), lrows = [];
        for (const r of local) {
          if (r.it.noteFor) continue;
          lrows.push(r);
          for (const n of notes) if (n.it.noteFor === r.key) { lrows.push(n); placed.add(n); }
        }
        lrows.push(...notes.filter(n => !placed.has(n)));
        const groups = [...out.values()];
        if (lrows.length) groups.push({ key: 'local', label: 'local', icon: 'ph-upload-simple', rows: lrows });
        return groups;
      },
      get stageSel() { return this.stageOpen ? this.floorStaged.find(r => r.key === this.stageOpen) || null : null; },
      get floorStageLocalSize() {
        const local = this.floorStaged.filter(r => r.local);
        return local.length ? this.fmtB(local.reduce((n, r) => n + (r.it.size || 0), 0)) : '';
      },
      // The declared inboxes the bench offers beside its Send (stage.js
      // destPills, over pickerRoots): the open repo's, each estate repo's,
      // and each stage target's, then each repo's projects'.
      get floorStageInboxes() {
        const shell = window.__app, RA = window.RepoAddress, s = Alpine.store('browser');
        if (!shell || !RA?.box || !s) return [];
        const roots = [], seenRoot = new Set();
        const root = (repo) => { if (repo && !seenRoot.has(repo)) { seenRoot.add(repo); roots.push(repo); } };
        root(s.repo);
        for (const r of (shell.estateRepos || [])) root(r.repo);
        for (const t of (s.config?.stage?.targets || [])) { try { root(RA.parse(t)?.repo); } catch { /* not an address */ } }
        const out = [], seen = new Set();
        const push = (label, kind, box) => {
          if (!box?.repo) return;
          const spec = box.repo + (box.ref ? '@' + box.ref : '') + ':' + (box.dir || '');
          if (seen.has(spec)) return;
          seen.add(spec);
          out.push({ label, kind, spec, dir: box.dir || '(root)' });
        };
        for (const repo of roots) {
          const cfg = (repo === s.repo && s.config) ? s.config : shell.estateConfigs?.[repo];
          if (!cfg) continue;
          push(repo.split('/').pop(), 'repo', RA.box(cfg, 'inbox', repo));
          for (const p of (shell.repoProjects?.(repo, cfg) || [])) push(p.label, 'project', p.inbox);
        }
        return out;
      },
      // A row's tap. A repo file opens in the page area above by its kind
      // (FLOOR_HOMES, through openRecentRow) and stays ringed here; a local
      // item has no address to open, so it reads in the preview here.
      stageGo(r) {
        if (!r) return;
        if (r.local) return this.stageToggle(r);
        this.stageOpen = '';
        this.recentOpened = 'stage:' + r.key;
        return this.openRecentRow({ key: 'stage:' + r.key, repo: r.it.repo, branch: r.it.ref || '', path: r.it.path });
      },
      stageSendTip(p) {
        const n = this.floorStaged.length;
        if (this.stageArmed === p.spec) return 'Tap again to send ' + n + (n === 1 ? ' file' : ' files') + ' to ' + p.spec + ' in one commit';
        return 'Send the set to ' + p.spec + ': tap, then tap again';
      },
      // SENDING FROM THE PANEL, as the bench's send() does (stage.js): one
      // commit for the whole set at the inbox's repo and branch, each repo
      // file under its own path below the inbox's folder and each local
      // item under its name, read in full before anything is written; a
      // source that cannot be read is reported and left out. Two taps, the
      // first arming the pill for 3 seconds. A set holding a git change, or
      // copying a repo file onto itself, goes to the bench instead, which
      // handles both.
      async stageSendTo(spec) {
        if (this.stageSending) return;
        const rows = this.floorStaged, dest = this._stageDest(spec);
        if (!rows.length || !dest) return;
        const selfCopy = rows.some(r => !r.local && r.it.repo === dest.repo && !dest.dir && (dest.ref || '') === (r.it.ref || ''));
        if (selfCopy || rows.some(r => r.it.isGitChange)) return this._stageAimBench(spec);
        if (this.stageArmed !== spec) {
          this.stageArmed = spec; this.stageSendNote = '';
          clearTimeout(this._stageArmT);
          this._stageArmT = setTimeout(() => { if (this.stageArmed === spec) this.stageArmed = ''; }, 3000);
          return;
        }
        this.stageArmed = '';
        clearTimeout(this._stageArmT);
        this.stageSending = true;
        const toast = Alpine.store('toast');
        try {
          const destGh = this._stageGh(dest.repo, dest.ref);
          if (!destGh.commitFiles) await window.gh?.load?.('gh-transfer.js');
          if (!destGh.commitFiles) throw new Error('gh-transfer.js unavailable');
          const G = destGh.constructor && destGh.constructor.toBase64 ? destGh.constructor : window.GH;
          const join = (dir, name) => dir ? dir.replace(/\/+$/, '') + '/' + name : name;
          const files = [], failed = [];
          for (const r of rows) {
            const to = join(dest.dir, r.local ? r.it.name : r.it.path);
            try {
              if (r.local) files.push({ path: to, content: G.toBase64(r.it.isText ? r.it.text : r.it.bytes) });
              else files.push({ path: to, content: (await this._stageGh(r.it.repo, r.it.ref).getRaw(r.it.path)).content });
            } catch (e) { failed.push(to); }
          }
          let sha = '';
          if (files.length) {
            const res = await destGh.commitFiles(files, { message: this._stageMessage(files, dest) });
            sha = String(res?.sha || '').slice(0, 7);
          }
          const where = dest.repo + (dest.dir ? ':' + dest.dir : '');
          this.stageSendNote = files.length + ' of ' + rows.length + ' sent to ' + where + (sha ? ' in ' + sha : '') + (failed.length ? '; not read: ' + failed.join(', ') : '');
          toast?.(failed.length ? 'warning' : 'paper-plane-tilt', this.stageSendNote, failed.length ? 'alert-error' : 'alert-success', 5000);
        } catch (e) {
          this.stageSendNote = 'Send failed: ' + (e?.message || e);
          toast?.('warning', this.stageSendNote, 'alert-error', 6000);
        } finally { this.stageSending = false; }
      },
      // An inbox's spec, as floorStageInboxes writes it: repo[@ref]:dir.
      _stageDest(spec) {
        const RA = window.RepoAddress, t = String(spec || '').trim();
        if (!RA) return null;
        const a = t.endsWith(':') ? RA.parseRepo(t.slice(0, -1)) : RA.parse(t);
        return a ? { repo: a.repo, ref: a.ref || '', dir: a.path || '' } : null;
      },
      // The bench's deposit message (stage.js depositMessage), word for word.
      _stageMessage(files, dest) {
        const n = files.length, where = dest.repo + (dest.dir ? ':' + dest.dir : '');
        const lines = files.slice(0, 20).map(f => '- ' + f.path);
        if (n > 20) lines.push('- …and ' + (n - 20) + ' more');
        return 'Add ' + n + ' file' + (n === 1 ? '' : 's') + ' to ' + where + ' via Web Tools\n\n' + lines.join('\n') + '\n';
      },
      // Aim the bench and open it, as the viewer's reception does
      // (viewer.js): parked on the store for a bench that mounts on the way
      // in, handed straight to one already mounted. The send then is the
      // bench's, behind its two-tap arm.
      _stageAimBench(spec) {
        const s = Alpine.store('browser');
        if (s) s.stageAim = spec;
        this.stageOpenView();
        const bench = [...document.querySelectorAll('[x-data]')]
          .map(el => { try { return Alpine.$data(el); } catch { return null; } })
          .find(d => d && typeof d.aim === 'function' && 'destSpec' in d);
        if (bench) { bench.aim(spec); if (s) s.stageAim = ''; }
      },
      _stageMark(what) {
        this.stageDone = what;
        clearTimeout(this._stageDoneT);
        this._stageDoneT = setTimeout(() => { if (this.stageDone === what) this.stageDone = ''; }, 1500);
      },
      // The app's report of what a drop on the launcher staged: the page
      // opens, on the one item when one landed.
      showStaged(added = []) {
        const IN = window.StageIntake;
        this.stageOpen = IN && added.length === 1 ? IN.keyOf(added[0]) : '';
        this.openFloor('stage');
        if (this.stageOpen) { const r = this.floorStaged.find(x => x.key === this.stageOpen); if (r) this._stageRead(r).catch(() => {}); }
      },
      stageToggle(r) {
        this.stageOpen = this.stageOpen === r.key ? '' : r.key;
        if (this.stageOpen) { this._stageRead(r).catch(() => {}); this._stageReveal(); }
      },
      // Under the list on a narrow floor, the preview can open below the
      // fold: it scrolls into view, as little as it has to.
      _stageReveal() {
        this.$nextTick?.(() => document.querySelector('[data-fab-stage-preview]')?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }));
      },
      stagePreview(r) {
        const t = r.local ? (r.binary ? null : String(r.it.text || '')) : this.stageTexts[r.key];
        if (t == null) return null;
        return t.length > this.STAGE_PREVIEW ? t.slice(0, this.STAGE_PREVIEW) + '\n…' : t;
      },
      _stageGh(repo, ref) {
        const base = Alpine.store('browser')?.gh;
        const G = base?.constructor && base.constructor !== Object ? base.constructor : window.GH;
        const inst = new G({ token: base?.token || this._savedToken(), repo });
        inst.ref = ref || '';
        return inst;
      },
      // An item's whole text: a local text's own, a repo file's as read at
      // its ref, a binary's none.
      async _stageRead(r) {
        if (r.local) return r.binary ? null : String(r.it.text || '');
        if (this.stageTexts[r.key] != null) return this.stageTexts[r.key];
        let text;
        try { text = (await this._stageGh(r.it.repo, r.it.ref).get(r.it.path)).text; }
        catch (e) { text = '// Could not read ' + r.label + ': ' + (e?.message || e); }
        this.stageTexts = { ...this.stageTexts, [r.key]: text };
        return text;
      },
      async _stageClip(text, msg) {
        const toast = Alpine.store('toast');
        try { await navigator.clipboard.writeText(text); toast?.('copy', msg, 'alert-success', 2500); return true; }
        catch (e) { toast?.('warning', 'Copy failed: ' + (e?.message || e), 'alert-error', 5000); return false; }
      },
      async stageCopy(r) {
        const text = await this._stageRead(r);
        if (text != null && await this._stageClip(text, 'Copied ' + r.name)) this._stageMark(r.key);
      },
      // The set as one block, in the bench's own format (ensureBundle): each
      // file under a `// === key ===` header, a binary as a note.
      async stageCopyAll() {
        const rows = this.floorStaged;
        if (!rows.length || this.stageBusy) return;
        this.stageBusy = true;
        try {
          const parts = await Promise.all(rows.map(async r => '// === ' + (r.local ? '(local) ' + r.name : r.label) + ' ===\n'
            + (r.binary ? '// (binary, ' + r.size + ', staged for copy)' : await this._stageRead(r))));
          if (await this._stageClip(parts.join('\n\n'), 'Copied ' + rows.length + (rows.length === 1 ? ' file' : ' files') + ' as text')) this._stageMark('copy');
        } finally { this.stageBusy = false; }
      },
      // A stage link to the app this page runs in, carrying refs and local
      // text (StageLink.mintWithLocals); a local binary cannot ride a link.
      async stageCopyLink() {
        const rows = this.floorStaged, toast = Alpine.store('toast');
        const carried = rows.filter(r => !r.binary).map(r => r.it), left = rows.length - carried.length;
        if (!carried.length) return toast?.('warning', 'Nothing to link: a local binary can\'t ride a link', 'alert-error', 5000);
        let url;
        try { url = await window.StageLink.mintWithLocals(carried, location.origin + location.pathname); }
        catch (e) { return toast?.('warning', 'Link too long: ' + (e?.message || e), 'alert-error', 6000); }
        if (await this._stageClip(url, 'Stage link copied' + (left ? ' (' + left + (left === 1 ? ' binary' : ' binaries') + ' left out)' : ''))) this._stageMark('link');
      },
      stageOpenView() {
        if (typeof window.__app?.goStage === 'function') window.__app.goStage();
        else this._go(this.appBase + '?view=stage');
      },
      // As the bench's own ✕ (rm): a note bound to the item goes with it.
      stageRemove(r) {
        const s = Alpine.store('browser'), IN = window.StageIntake;
        s.stage = (s.stage || []).filter(x => IN.keyOf(x) !== r.key && x.noteFor !== r.key);
        if (this.stageOpen === r.key) this.stageOpen = '';
      },
      stageClear() {
        Alpine.store('browser').stage = [];
        this.stageOpen = '';
      },
      deliverDrop(id, drop = {}) {
        const src = DROP_SOURCES.get(id);
        if (!src) return false;
        const detail = { id, uri: String(drop.uri || ''), text: String(drop.text || '') };
        try {
          if (src.win === window) window.dispatchEvent(new CustomEvent(DROP_BUTTON, { detail }));
          else src.win.postMessage({ type: DROP_BUTTON, ...detail }, src.origin && src.origin !== 'null' ? src.origin : '*');
          return true;
        } catch (e) { return false; }
      },
      // Read from where the launcher stands or is gliding to, so a wheel
      // opened mid-glide faces the right way. A launcher within a pixel of
      // the centre line opens up and left, as from the resting corner.
      readDropDir() {
        const r = this._wrapRect();
        if (!r || !r.width) return;
        const cx = this.dropCentred ? window.innerWidth / 2 : r.left + r.width / 2;
        const cy = this.dropCentred ? window.innerHeight / 2 : r.top + r.height / 2;
        this.dropDir = { x: cx >= window.innerWidth / 2 - 1 ? -1 : 1, y: cy >= window.innerHeight / 2 - 1 ? -1 : 1 };
      },
      openDropWheel() {
        if (this.linkOver) return;
        this.readDropDir();
        this.linkOver = true;
      },
      closeDropWheel() { this.linkOver = false; this.dropAim = ''; },
      // The pointer left the launcher's wrapper, wheel included, and not for
      // one of its own parts.
      // Centred, the ears stand without linkOver (dropWheel), so leaving
      // clears the aim either way: an ear left lit would claim a drop the
      // app reads as a miss (app/index.html, fabDropChoice).
      dropLeave(e) {
        const to = e.relatedTarget;
        if (to && this.$root.querySelector('[data-fab-wrap]')?.contains(to)) return;
        this.dropAim = '';
        if (!this.linkOver) return;
        this.closeDropWheel();
      },

      // ── Reception off the app ────────────────────────────────────────────
      // A LINK DRAGGED ONTO A PAGE OUTSIDE THE APP gets the reception it gets
      // inside (inquiries/drop-reception-ty6mwn.md in web-tools-private,
      // question 5 (A)): the launcher lights, the ears open, and a drop does
      // what the target names. Inside the app the shell announces and takes
      // the drop (app/index.html, noteLinkDrag, wireAppDrop) and this stands
      // aside, so there is one announcer per tab. It runs only in the topmost
      // window this script can reach and only while no window.__app is there:
      // a page framed by the app, or by toss-render, is reached from above.
      //
      // What it reaches. This document, and every frame under it that is
      // same-origin (toss-render's address mode, the owner's #gh= render), so
      // a drag over the framed page lights the launcher as it does in the
      // app. A frame that is cross-origin, or sandboxed without
      // allow-same-origin (toss-render's #gz=, #html= and #url= modes), hides
      // its drags, so there the launcher lights only once the pointer reaches
      // it, and stays where it stands (`stay`) rather than gliding to the
      // centre and out from under the pointer.
      //
      // What it changes. A link drop is taken only on the launcher and its
      // ears. Off them, this page and its frames keep what they did before:
      // a page's own drop handler, or the browser's navigation to the link.
      // Unlike the app, nothing here prevents that or answers with a toast.
      _recv: null,
      receptionWire() {
        if (this._recv || this.hosted) return;
        if (window.__app) return;
        try { if (window.top !== window && window.parent.document) return; } catch (e) { /* the parent is cross-origin: this is the top this script can reach */ }
        // One launcher per window receives; a holder that has left the page
        // gives way.
        const prev = window.__fabReception;
        if (prev && prev !== this) {
          if (prev.$root?.isConnected) return;
          try { prev.receptionUnwire(); } catch (e) {}
        }
        window.__fabReception = this;
        const ctl = new AbortController();
        this._recv = { ctl, on: false, quiet: false, stay: false, t: 0, docs: new WeakSet(), obs: [] };
        this._recvWindow(window, true);
        this._recvFrames(document);
      },
      receptionUnwire() {
        const r = this._recv;
        if (!r) return;
        clearTimeout(r.t);
        r.ctl.abort();
        r.obs.forEach(o => { try { o.disconnect(); } catch (e) {} });
        this._recv = null;
        if (window.__fabReception === this) window.__fabReception = null;
      },
      _recvLive() { return !!this._recv && !window.__app; },
      _recvIsLink(dt) { return Array.from(dt?.types || []).includes('text/uri-list'); },
      // A page zone or a field that takes this drag (the app's dropClaimed,
      // the same `data-own-drop` grammar): the launcher stays a target, and
      // its hint stands down.
      _recvClaimed(e) {
        const t = e.target, types = Array.from(e.dataTransfer?.types || []);
        if (!t?.closest) return false;
        if (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || '') || t.isContentEditable) return !types.includes('Files');
        const zone = t.closest('[data-own-drop]');
        if (!zone) return false;
        const k = String(zone.getAttribute('data-own-drop') ?? '').trim().split(/\s+/).filter(Boolean);
        return !k.length || (k.includes('files') && types.includes('Files'))
          || (k.includes('link') && types.includes('text/uri-list'))
          || (k.includes('text') && types.some(x => /^text\//.test(x)));
      },
      // The app's noteLinkDrag and endLinkDrag, for this launcher alone: the
      // same event, lapsing 700 ms after the last dragover.
      _recvNote(quiet, stay) {
        const r = this._recv;
        if (!r) return;
        clearTimeout(r.t);
        r.t = setTimeout(() => this._recvEnd(), 700);
        if (!r.on) r.stay = !!stay;
        else if (!stay && r.stay) r.stay = false;
        if (r.on && r.quiet === !!quiet) return;
        r.on = true; r.quiet = !!quiet;
        window.dispatchEvent(new CustomEvent('web-tools:link-drag', { detail: { active: true, quiet: !!quiet, stay: r.stay } }));
        // The resolver is wanted at the drop; fetch it while the drag is in flight.
        if (!window.LinkRoute && window.gh?.load) window.gh.load('kits/link-route.js').catch(() => {});
      },
      _recvEnd() {
        const r = this._recv;
        if (!r) return;
        clearTimeout(r.t);
        if (!r.on) return;
        r.on = false; r.quiet = false; r.stay = false;
        window.dispatchEvent(new CustomEvent('web-tools:link-drag', { detail: { active: false } }));
      },
      _recvOnFab(t) { return !!t?.closest?.('[data-fab-wrap]') && this.$root.contains(t); },
      // `own`: this launcher's document, where a drop on it is taken. In a
      // frame the drag only lights the launcher, which sits above the frame.
      _recvWindow(w, own) {
        const on = { signal: this._recv.ctl.signal, capture: true };
        const seen = (e) => {
          if (!this._recvLive() || !this._recvIsLink(e.dataTransfer)) return;
          this._recvNote(this._recvClaimed(e), own && this._recvOnFab(e.target) && !this._recv.on);
        };
        w.addEventListener('dragenter', seen, on);
        w.addEventListener('dragover', seen, on);
        w.addEventListener('drop', (e) => {
          if (!this._recvLive()) return;
          const link = this._recvIsLink(e.dataTransfer);
          this._recvEnd();
          if (!own || !link || e.defaultPrevented) return;
          const how = this._recvChoice(e.target);
          if (!how) return;
          e.preventDefault();
          e.stopPropagation();
          let uri = '', text = '';
          try { uri = (window.LinkRoute?.firstUri || ((l) => String(l || '').split(/\r?\n/).map(x => x.trim()).find(x => x && !x.startsWith('#')) || ''))(e.dataTransfer.getData('text/uri-list')); } catch (err) {}
          try { text = e.dataTransfer.getData('text/plain') || ''; } catch (err) {}
          this.takeLinkDrop({ uri, text: text || uri }, how);
        }, on);
      },
      // The app's fabDropChoice: which target a link fell on, or null. The
      // open floor panel and, shut, the floor box are targets too
      // (data-fab-drop 'info' while lit), though they sit outside the
      // launcher's wrapper.
      _recvChoice(t) {
        if (!this._recvOnFab(t) && !(t?.closest?.('[data-fab-bottom], [data-fab-floor-box]') && this.$root.contains(t))) return null;
        const how = t.closest('[data-fab-drop]')?.getAttribute('data-fab-drop') || '';
        return ['info', 'go', 'open', 'stage'].includes(how) || /^page:[\w.-]{1,40}$/.test(how) ? how : null;
      },
      // Same-origin frames, nested ones too, re-wired whenever a frame loads
      // a new document (keyed on the document, as the app's wireFrame is).
      _recvFrames(doc) {
        const r = this._recv;
        if (!r) return;
        const wire = (f) => {
          try {
            const w = f.contentWindow, d = w?.document;
            if (!w || !d || r.docs.has(d)) return;
            r.docs.add(d);
            this._recvWindow(w, false);
            this._recvFrames(d);
          } catch (e) { /* cross-origin or opaque: its drags stay its own */ }
        };
        const scan = () => doc.querySelectorAll('iframe').forEach(f => {
          if (!f.__fabRecvLoad) { f.__fabRecvLoad = true; f.addEventListener('load', () => this._recv && wire(f), { signal: r.ctl.signal }); }
          wire(f);
        });
        try {
          scan();
          const View = doc.defaultView;
          if (!View?.MutationObserver) return;
          let t = 0;
          const o = new View.MutationObserver(() => { clearTimeout(t); t = setTimeout(scan, 150); });
          o.observe(doc.documentElement, { childList: true, subtree: true });
          r.obs.push(o);
        } catch (e) {}
      },
      // The resolver's context, read against the app this launcher opens
      // (appBase) rather than this page, so a Web Tools link resolves to the
      // app address it would open there.
      _recvContext() {
        let loc;
        try { loc = new URL(this.appBase, location.href); } catch (e) { loc = location; }
        return { loc, hub: 'mehrlander/web-tools', appViews: [], estate: [], branches: {}, gesture: 'drop' };
      },
      async _recvRoute(uri) {
        try { if (!window.LinkRoute && window.gh?.load) await window.gh.load('kits/link-route.js'); } catch (e) {}
        const LR = window.LinkRoute, ctx = this._recvContext();
        if (!LR) return { route: null, reading: null };
        let route = null, reading = null;
        try { route = LR.resolve(uri, ctx); } catch (e) {}
        try { reading = LR.describe(uri, route, ctx); } catch (e) {}
        return { route, reading };
      },
      // A LINK TAKEN OFF THE APP, by the target it fell on (or the reception
      // card's button). Open goes to the link itself. Go opens it in the app:
      // an app address directly, anything else through the app's #go= address,
      // which runs the app's own link rules on it (app/index.html, goLink), so
      // a session, branch or repository file opens there as a drop inside the
      // app would. Stage opens the app on a #take= link, staging the link's
      // text as a paste of it would. The disc and the open floor panel
      // ('info') open the reception card with what the address alone says,
      // and its buttons come back here with the same three moves; the
      // estate's lookups need the app's caches, so a kind that has one says
      // the app looks it up. Each move
      // leaves in this tab: a drop is not a user activation, so a new tab
      // would meet the popup blocker.
      // Off the app, the referent is read with what this page holds: the
      // reader's token, if any, and the walkthrough kit, if loaded.
      async _recvReferent(uri, reading) {
        try { if (!window.LinkReferent && window.gh?.load) await window.gh.load('kits/link-referent.js'); } catch (e) {}
        if (!window.LinkReferent) return null;
        return window.LinkReferent.resolve(uri, reading, {
          gh: (repo, ref) => window.GH ? new window.GH({ token: window.TOKEN || '', repo, ...(ref ? { ref } : {}) }) : null,
          look: window.Look?.record ? (id) => window.Look.record(id) : null,
        });
      },
      async takeLinkDrop({ uri = '', text = '' } = {}, how = 'go') {
        const toast = Alpine.store('toast');
        if (how.startsWith('page:')) {
          if (!this.deliverDrop(how.slice(5), { uri, text })) toast?.('warning', 'That page is no longer listening for drops', 'alert-warning', 4000);
          return;
        }
        const link = uri || text;
        if (!link) return;
        if (how === 'open') {
          if (/^https?:\/\//i.test(uri)) this._recvGo(uri);
          else toast?.('warning', 'Only a web address can be opened', 'alert-warning', 4000);
          return;
        }
        const app = new URL(this.appBase, location.href);
        if (how === 'stage') { this._recvGo(app.origin + app.pathname + '#take=' + encodeURIComponent(link)); return; }
        const { route, reading } = await this._recvRoute(link);
        if (how === 'info') {
          const k = reading?.kind;
          const lookup = k === 'session' || k === 'branch'
            ? { state: 'unchecked', note: 'The app looks this up when it opens it' }
            : { state: 'none' };
          this.receiveDrop({ uri, text: text || uri, reading, lookup, referent: this._recvReferent(uri || text, reading) });
          return;
        }
        if (route?.kind === 'app') {
          try { this._recvGo(new URL(route.href, app).href); return; } catch (e) {}
        }
        this._recvGo(app.origin + app.pathname + (app.search || '') + '#go=' + encodeURIComponent(link));
      },
      _recvGo(href) { location.assign(href); },

      open: false,
      // Whether alpineComponents/path-picker.js has registered. The Render
      // tab's picker mounts wait for registration before evaluating x-data.
      pickerReady: false,
      // Latched by the first open: the drawer's body (the 121 KB of template
      // under the launcher, ~330 bindings, a nested path picker) is not built
      // until then. Every page carries the launcher; few open the drawer.
      opened: false,
      // What the page contributes to the ring (pageMenu, filled by
      // readPageMenu when the ring opens): rows placed 'radial'.
      pageMenu: [],
      // The ring's walkthrough circle, opened on a page with several
      // walkthroughs (runWalkCircle), shows this choice.
      walkChoice: false,
      _walkChoiceAt: 0,
      // The selection the page has right now, which lights the launcher (see
      // the template): { quote }. The Range and its document ride on the
      // component off the reactive path (_selRange, _selDoc), since a Range is
      // spent by handing it to the annotator, not read by a template.
      selOffer: null,
      // Whether the annotator's card is up right now, read when the notes
      // view's switch needs it: it changes under one page load.
      annOn: false,
      // Whether a probe is on the watched view, and a MIRROR rather than the
      // live read, for the reason annOn is one: `probeOn` reaches across into
      // another realm's `window.Probe`, which Alpine cannot track, so a label
      // bound to it renders once and then lies. Measured 2026-09-10 in a
      // browser: the row still worked and still read "Probe", which is the
      // worse half, since a reader with no keyboard has only this row to turn
      // the thing off and no reason to believe it will. Refreshed at menu-open
      // time and at the moment it changes.
      probeArmed: false,
      // Two more mirrors of the same cross-realm state, and refreshed in the
      // same breath. `probeHeld` puts the pause key's state on its own glyph;
      // `probeCanFile` decides which verb the send button IS, which has to be
      // known BEFORE the tap rather than after a failed write: iOS spends the
      // gesture on the first await, so a share offered as a fallback to filing
      // arrives with no transient activation left and is refused.
      probeHeld: false,
      probeCanFile: true,
      // The Snapshot row's note, handed to the kit as it is typed so the
      // reading previews it and a filed snapshot carries it.
      probeNote: '',
      // Whether this browser holds a GitHub token. TRUE until the first read,
      // so a badge never flashes over a launcher on a page that has one; init
      // settles it before paint and the read is cheap enough to repeat at
      // menu-open time, which is what catches a token saved on another surface
      // of the same page.
      hasToken: true,
      // THE BRANCH HAS MOVED PAST THIS COMMIT: { branch, ahead, sha, target } while
      // the commit on screen is behind the branch it came from, else null. A
      // render link pins one commit, so a reload keeps showing it after the
      // session behind it pushes again; the launcher's badge says so, and a
      // tap on it (or its menu row) redraws at the branch's latest commit.
      // The owner's ask, 2026-10-20, beside links that name their branch.
      newer: null,
      // Where the ref on screen stands (see refPinned and its neighbours):
      // `pin` for a commit, against the branch its link named; `line` for a
      // branch, against the default branch.
      pin: null, line: null,
      // The branch a pinned toss named (toss-render stamps it on the subject);
      // '' for any other subject, which then asks GitHub for an open PR.
      subjectBranch: '',
      _newerKey: '', _newerBusy: '', _newerAt: 0,
      // THE PIN'S FRESHNESS (inquiry fab-sidebar-state-y2oe6d, question 1,
      // 2026-12-13): when checkNewer last read the branch, shown on the ref
      // bar's pin row as "checked N ago", and a recheck every NEWER_EVERY
      // while the tab is visible and the view is pinned, so the line counts
      // from a check that is never more than that old. The tick is the
      // launcher's hidden spinner (data-fab-newer-tick), one turn every five
      // seconds, as the floor panel's clock ticks: no timer, a browser pauses
      // it in a hidden tab, and it is drawn only once a check has read the
      // branch.
      newerCheckedAt: 0, newerNow: 0, NEWER_EVERY: 120000,
      // The paste card: whether it is up, what is in its field, and what it
      // has to say about the last attempt. Held here rather than in the card
      // because the card is teleported and its lifetime is the component's.
      tokenCard: false,
      tokenDraft: '',
      tokenMsg: '',
      // THE BOTTOM PANEL'S STATE (the markup's comment says what the reader
      // sees). `bottom` is the tenant on show, '' when the panel is put away;
      // consoleOpen reads and writes it, so the drawer's saved state and the
      // fab-open event's `console: true` (kits/look.js) reach the console
      // where it now lives.
      bottom: '',
      bottomBuilt: false,
      // The standing footer (FOOTER_ON, fabFooterOn): read from the address
      // when the template is placed, since its bindings read it.
      footerOn: false,
      // How far the footer reaches up from the window's foot, in px: the
      // header and the safe area under it (_footerPad). The launcher's home
      // and its drag stand that much higher, so the disc rests on the
      // footer rather than over its controls; tucked, it keeps the corner.
      footerLift: 0,
      peekHosted: false,
      // The tab the panel showed last, which the menu's Panel label reopens.
      bottomLast: '',
      // The Notes tab shows the composer, or the annotator's card once an
      // aim has docked it there (annDocked); the toolbar switches the two.
      notesView: 'compose',
      annDocked: false,
      // The Recent tab (kits/recent-renders.js): its cards, the one featured
      // as the newest unopened, when they were read, and the card last opened, which stays
      // marked so a reader stepping through can see where they are.
      recentCards: [],
      recentNext: null,
      // The New page's body, for a host outside this component (PAGES_BODY).
      pagesBody: PAGES_BODY,
      // The legacy Front dock's (FRONT_BODY), its rows per section, and the
      // standing sessions it alone reads (loadStanding).
      frontBody: FRONT_BODY,
      FRONT_ROWS: 5,
      standingList: [], standingLoading: false, standingError: '', standingAt: 0,
      // The Finds page's rows (loadFloorFinds), the newest FLOOR_FINDS finds.
      FLOOR_FINDS: 20,
      floorFinds: [], floorFindsLoading: false, floorFindsError: '', floorFindsAt: 0,
      // The Traffic page: whether the Traffic view and its kits are loaded
      // (_floorTrafficLoad), and what to say when they could not be.
      floorTrafficReady: false, floorTrafficError: '',
      // The find panel-tip (FIND_TIP): { id, kind, pinned, x, y, w, mh } while
      // open, `kind` the hit kind of the mark that opened it ('' from the cue);
      // findHitState, a pull request's or an inquiry's state by its URL, read
      // once a panel lists it (null while reading or when it cannot be read).
      findTip: null, findTipClose: '', _findTimer: null, _findTipWired: false, findHitState: {},
      // The Threads page's rows (loadFloorThreads); floorThreadsAt clears
      // when the panel is put away, so each opening reads once.
      floorThreads: [], floorThreadsLoading: false, floorThreadsError: '', floorThreadsAt: 0,
      floorThreadsSource: '', floorThreadsMade: '', floorThreadsEngine: '',
      // The panel header's clock: a timestamp a one-second tick moves while
      // the panel is up, which every clock reading below derives from.
      clockNow: Date.now(),
      clockOn: false,
      _clockFrom: 0,
      pushTip: null, pushTipClose: '', _pushTipWired: false,
      recentLoading: false,
      recentError: '',
      recentAt: 0,
      recentOpened: '',
      // THE ADDRESSED FILTER on the Pages list, set by the app from
      // &floor.session= (app/index.html, readFloorParams): one claude.ai
      // session's work, open or landed, by its cloud id, or '' for everyone's.
      // Its landed changes (_sessionLoad) stand in for the merged search's
      // while it is set, read for the session `sessionFor` names.
      pagesSession: '', sessionChanges: [], sessionAt: 0, sessionFor: '',
      // The headlines (kits/headlines.js) from the registry's
      // progress/headlines/, and the acknowledgements the New badge's review
      // store keeps. Their pull requests are the New page's merged source.
      newsList: [], newsReviewed: {}, newsLoading: false, newsError: '', newsAt: 0, newsKind: '', newsBusy: false, _newsStore: null,
      // The New page's merged changes (_mergedLoad), one per pull request the
      // search found merged in the window, and the tones and page titles of
      // the repos its rows name (_labelsFill).
      mergedChanges: [], mergedAt: 0, mergedError: '', mergedCapped: 0, mergedCappedRepos: [], mergedPaging: {}, repoTones: {}, repoTitles: {}, _hubTitles: null,
      topicSessions: [], topicFlags: [], topicsLoading: false, topicsError: '', topicsAt: 0,
      // 'repo#n' -> the last closing state of the newest session naming that
      // pull request, for Recent's cards.
      topicStatus: {},
      get consoleOpen() { return this.bottom === 'console'; },
      set consoleOpen(v) {
        if (v) this.openFloor('console');
        else if (this.bottom === 'console') this.bottom = this.peekHosted ? 'peek' : this.probeArmed ? 'probe' : '';
      },
      consolePanelReady: false,
      // Render leads and opens first; About's content sits under its guide
      // (inquiry fab-sidebar-state-y2oe6d, questions 4 and 5, 2026-12-13).
      activeTab: 'render',
      // About shares one composer with page and selected-record notes.
      noteQuote: '', noteText: '', noteTarget: null, noteMsg: '', noteError: false, noteVote: '',
      noteScope: 'item', noteDraftKey: '', noteDrafts: {},
      noteViewport: null,
      noteItems: [], notesList: [], noteLoaded: false, noteLoading: false, noteSaving: false, noteEpoch: 0,

      TABS: FAB_SIDEBAR_TABS,

      setTab(key) {
        this.activeTab = key;
        this.noteViewportFit();
        const t = this.TABS.find(x => x.key === key);
        if (t && typeof this[t.on] === 'function') this[t.on]();
      },

      // The strip's one label. A getter rather than a second piece of state,
      // so it cannot fall out of step with activeTab, which is the failure a
      // stored copy invites and the reason the slot exists at all.
      get tabLabel() {
        return (this.TABS.find(t => t.key === this.activeTab) || {}).label || '';
      },

      // Text tab. Local figures are decidable from the rendered document with
      // no network or model. Two bounded catalog reads add registered paths and
      // retained literal variants with provenance. Semantic matching,
      // vocabulary inference, generation, and source edits are deliberately
      // absent rather than stubbed, so this pane never shows a number it cannot
      // stand behind. The design and the measured limits are in
      // docs/text-tools.md.
      //
      // The subject is the RENDERED text, which is the one body nothing else in
      // the estate can reach: every other instrument takes a corpus or a paste.
      // On a page that is an app rather than a document the figures describe a
      // toolbar, so the pane says so instead of reporting a word count nobody
      // should trust. THE DISCRIMINATOR IS MEAN WORDS PER TEXT RUN, and it was
      // picked by measurement rather than by taste. The first attempt was the
      // share of words sitting in buttons, links and labels, which does not
      // work: measured across six fab-bearing pages it put annotate (the most
      // document-like) at 2% and data-view (an app) at 9%, inverting the thing
      // it was supposed to separate. Words per run separates cleanly, because
      // an app's text arrives as thousands of one-to-three-word labels while a
      // document's arrives as sentences:
      //
      //   links 1.1 · data-view 3.0 · the app 4.0 · index 5.0    (apps)
      //   annotate 8.3 · shorter 20.0                              (prose)
      //
      // So the gate is 6, in the gap. Chrome share is still counted, as the
      // denominator on the word row, where a share is honest; it is simply not
      // load-bearing. The sample is small and covers only pages that mount a
      // fab (word-select, transform and console-playground load no lib chain,
      // so they have none), which is the honest limit of the calibration.
      textStats: null, textScanned: false, textScope: 'page',
      textPrior: null, textPriorState: 'idle', textPriorError: '',
      _textPriorEpoch: 0,
      TEXT_COLLECTION_REPO: 'mehrlander/home',
      // '' reads where the page's selection puts home, else main.
      TEXT_COLLECTION_REF: '',
      TEXT_VARIANTS_PAGE: 'https://mehrlander.github.io/web-tools/pages/text-lab.html?pane=variants',

      // Reused across scans so a re-scan does not re-walk what has not changed
      // is NOT claimed here: the walk is a few milliseconds and the DOM moves
      // under a reactive page, so every scan is a fresh read. Said out loud
      // because a cache here would be the tempting wrong optimization.
      //
      // A LIVE SELECTION IS THE SUBJECT when there is one. That is the reading
      // this tab is for: "what about this passage", asked of the passage in
      // front of you rather than of the whole document, which is the question
      // every other instrument in the estate already answers badly by taking a
      // corpus. A selection made AFTER the tab is open needs a rescan, which is
      // what the header's refresh button on this tab is for; the scan cannot
      // watch selectionchange without arming a listener on someone's page for
      // a tab they may only be glancing at.
      textScan() {
        const { root, scope } = this.textRoot();
        this.textScope = scope;
        this.textStats = this._textRead(root);
        this.textScanned = true;
        // Match runs with the read, not behind a button. It was gated at first
        // because it costs calls, and a tap is the wrong way to charge for
        // that: it hides the answer behind a decision nobody has the
        // information to make, since you cannot tell whether a page names
        // anything registered until you have looked. The reads cache per repo
        // and ref, so the cost lands once a session and the readout counts it.
        // Not awaited: the local figures render immediately and the list fills
        // in under them.
        this.textMatchRun();
        this.textPriorRun();
      },

      get textPriorCount() {
        if (!this.textPrior) return 0;
        return (this.textPrior.exact || []).length;
      },

      get textPriorBands() {
        if (!this.textPrior) return [];
        return [
          { key: 'exact', label: 'Exact source text', items: this.textPrior.exact || [] },
        ].filter(b => b.items.length);
      },

      async _textPriorLoad() {
        if (!window.TextCollection) {
          const ok = await this._selfLoad('kits/text-collection.js', () => !!window.TextCollection);
          if (!ok) throw new Error('the collection kit is unavailable');
        }
        // Resolve the saved credential at the moment of the read. window.TOKEN
        // is kept for shortcut-injected pages, but an app account switch must
        // not leave this private Home read on the credential from page boot.
        const saved = window.ghAuth?.resolve?.() || '';
        const embedded = window.TOKEN && !String(window.TOKEN).includes('🎟')
          ? window.TOKEN : '';
        const home = new window.GH({ token: saved || embedded, repo: this.TEXT_COLLECTION_REPO,
          ...(this.TEXT_COLLECTION_REF ? { ref: this.TEXT_COLLECTION_REF } : {}) });
        return window.TextCollection.load(home, { quiet: true });
      },

      async textPriorRun() {
        const body = (this.textStats && this.textStats.visible) || '';
        const epoch = ++this._textPriorEpoch;
        this.textPrior = null;
        this.textPriorError = '';
        if (!body) { this.textPriorState = 'idle'; return; }
        this.textPriorState = 'loading';
        try {
          const index = await this._textPriorLoad();
          const result = await Promise.resolve(window.TextCollection.lookup(index, body));
          if (epoch !== this._textPriorEpoch) return;
          this.textPrior = result;
          this.textPriorState = 'done';
        } catch (e) {
          if (epoch !== this._textPriorEpoch) return;
          this.textPriorError = e.message || String(e);
          this.textPriorState = 'error';
        }
      },

      // Cloned rather than held as a Range: a live Range keeps the page's own
      // nodes alive and moves under a reactive re-render, and all this needs is
      // the text that was highlighted at the moment of the tap. Cleared when
      // there is nothing selected, so a later tap cannot resurrect an old
      // passage the reader has moved on from.
      _selSnap: null,

      _grabSelection() {
        this._selSnap = null;
        try {
          const doc = this.textDoc();
          const sel = (doc.defaultView || window).getSelection();
          if (sel && sel.rangeCount && !sel.isCollapsed) {
            const frag = sel.getRangeAt(0).cloneContents();
            if ((frag.textContent || '').trim()) this._selSnap = frag;
          }
        } catch { /* a cross-origin or detached view has no selection to read */ }
      },

      // The read's subject: the selection if there is one, the document body
      // otherwise. A LIVE selection wins, since a reader who selected something
      // with the drawer already open means that one; the snapshot taken at the
      // opening tap is the fallback and is the case that actually happens. A
      // collapsed selection is a caret rather than a subject, and an empty
      // fragment is nothing, so both fall through instead of reporting a
      // document of zero words.
      textRoot() {
        const doc = this.textDoc();
        const surface = this._subjectSurface();
        try {
          const sel = (doc.defaultView || window).getSelection();
          if (sel && sel.rangeCount && !sel.isCollapsed) {
            const frag = sel.getRangeAt(0).cloneContents();
            if ((frag.textContent || '').trim()) return { root: frag, scope: 'selection' };
          }
        } catch { /* as above */ }
        if (this._selSnap) return { root: this._selSnap, scope: 'selection' };
        return { root: surface?.inline ? surface.root : doc.body, scope: 'page' };
      },

      // The same aim openAnnotate() takes, for the same reason: in a readable
      // #gh= toss the document worth reading is the SUBJECT's, not this
      // shell's. A #gz= sandbox is opaque, so the shell is all there is, and
      // the pane says which one it read rather than leaving the reader to
      // guess why the numbers describe a renderer.
      textDoc() {
        if (this.viaToss && this.subjectReached && window.__tossFrame) {
          try { return window.__tossFrame.contentWindow.document; } catch { /* cross-origin */ }
        }
        return document;
      },

      // A file can share Toss's document; HTML pages retain their readable frame.
      _subjectSurface() {
        if (!this.viaToss) return null;
        const direct = window.__tossSurface;
        if (direct?.root?.isConnected) {
          return { ...direct, doc: direct.root.ownerDocument, inline: true };
        }
        try {
          const frame = window.__tossFrame, win = frame?.contentWindow, doc = frame?.contentDocument;
          return win && doc?.body ? { win, doc, root: doc.documentElement, gh: win.gh, inline: false } : null;
        } catch { return null; }
      },
      _captureRoot() { return this._subjectSurface()?.root || this._annDoc().documentElement; },
      _captureOptions(mode) {
        const surface = this._subjectSurface();
        return { mode, ...(surface?.inline && mode !== 'element' ? { scope: surface.root } : {}) };
      },

      // Pure enough to test: takes a root, returns the figures. Kept off the
      // annotate kit because that kit's index exists to anchor quotes and skips
      // nothing this needs to skip differently; if a third reader turns up, the
      // shared walk graduates to a kit rather than growing a flag.
      //
      // A DOCUMENT IS ACCEPTED AS A ROOT and resolved to its body, because the
      // two callers hand it different things: textScan() passes a body or a
      // cloned selection fragment, and the tests pass a whole document, which
      // is the shape a reader writing one would reach for.
      _textRead(input) {
        if (!input) return null;
        const root = input.nodeType === 9 ? input.body : input;
        if (!root || !root.nodeType) return null;
        // A fragment has no ownerDocument of its own worth trusting for the
        // walker on every engine, so fall back to this realm's.
        const doc = root.ownerDocument || input.ownerDocument || document;
        if (!doc.createTreeWalker) return null;
        const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE']);
        const visibility = new WeakMap();
        const hidden = (el) => {
          if (visibility.has(el)) return visibility.get(el);
          let answer = el.hidden || el.hasAttribute('x-cloak')
            || String(el.getAttribute('aria-hidden') || '').toLowerCase() === 'true';
          if (!answer) {
            const inline = el.style || {};
            answer = inline.display === 'none' || inline.visibility === 'hidden'
              || inline.visibility === 'collapse' || inline.opacity === '0';
          }
          if (!answer) {
            try {
              const css = doc.defaultView?.getComputedStyle?.(el);
              answer = css?.display === 'none' || css?.visibility === 'hidden'
                || css?.visibility === 'collapse' || css?.opacity === '0'
                || css?.contentVisibility === 'hidden';
            } catch {}
          }
          visibility.set(el, !!answer);
          return !!answer;
        };
        // Interactive and label-bearing elements are the page's CHROME. Counted
        // separately rather than excluded, because their share is the signal
        // that decides whether the rest of the pane means anything.
        const CHROME = new Set(['BUTTON', 'A', 'LABEL', 'SUMMARY', 'OPTION', 'TH', 'NAV']);
        const walker = doc.createTreeWalker(root, 4 /* SHOW_TEXT */, {
          acceptNode: (n) => {
            for (let el = n.parentElement; el; el = el.parentElement) {
              if (SKIP.has(el.tagName) || el.hasAttribute('data-annotate-ui')
                  || el.closest?.('[x-data^="fab"]') === el || hidden(el)) return 2 /* REJECT */;
              if (el === root) break;
            }
            return 1 /* ACCEPT */;
          },
        });
        // A block that preserves whitespace keeps its runs verbatim. Memoised
        // like hidden(), since a computed-style read per ancestor per text node
        // is the one part of this walk that is not cheap.
        const PRE_TAGS = new Set(['PRE', 'TEXTAREA']);
        const preserving = new WeakMap();
        const preserves = (el) => {
          if (preserving.has(el)) return preserving.get(el);
          let answer = PRE_TAGS.has(el.tagName);
          if (!answer) {
            const inline = String(el.style?.whiteSpace || '');
            answer = inline.startsWith('pre') || inline === 'break-spaces';
          }
          if (!answer) {
            try {
              const css = String(doc.defaultView?.getComputedStyle?.(el)?.whiteSpace || '');
              answer = css.startsWith('pre') || css === 'break-spaces';
            } catch {}
          }
          preserving.set(el, !!answer);
          return !!answer;
        };
        const kept = (node) => {
          for (let el = node.parentElement; el; el = el.parentElement) {
            if (preserves(el)) return true;
            if (el === root) break;
          }
          return false;
        };

        // TWO DERIVATIONS, because the two consumers want opposite things from
        // the same walk, and one read serving both is what made this wrong.
        //
        // BODY is the prose figures. Text runs join with a SPACE inside one
        // block and a NEWLINE between blocks, and the difference decides
        // whether "longest sentence" means anything. Joining every run with a
        // newline splits a sentence that merely contains an <a> or a <code>,
        // which is most of this estate's prose; joining every run with a space
        // runs a table's cells together into one paragraph-long
        // pseudo-sentence, because a cell carries no terminal punctuation for
        // the splitter to find.
        //
        // Measured live on docs/text-tools.md rendered through the data route,
        // which is a document full of tables: the pane reported a "longest
        // sentence" of stitched-together cells, "EstateSearch.tree(repo, ref),
        // already cached per repo and ref this names a real file; here it is a
        // declared doc, 51 rows what that document is". Visibly wrong, and
        // wrong in the direction that flatters the number.
        //
        // VISIBLE is variant matching, and it must not invent a separator.
        // The retained store keeps internal whitespace significant as a matter
        // of identity (home projects/text/README.md), so a fabricated space is
        // not cosmetic: it decides whether a string matches. Trimming each run
        // and joining with a space got both directions wrong. It reported
        // "Web Tools" on a page rendering Web<em>Tools</em>, a positive claim
        // about a string the reader cannot find, and it flattened a <pre>
        // newline so that two of the seventy-one retained source texts could
        // never match anything at all. So: concatenate the runs inside a block
        // as the reader sees them, collapse whitespace the way CSS does, and
        // leave a whitespace-preserving block alone.
        let body = '', chrome = 0, runs = 0, n;
        let prevBlock = null;
        const seen = [];
        let buffer = '', bufferPre = false, bufferBlock = null;
        const closeBlock = () => {
          const text = (bufferPre ? buffer : buffer.replace(/\s+/g, ' ')).trim();
          if (text) seen.push(text);
          buffer = '';
          bufferPre = false;
        };
        while ((n = walker.nextNode())) {
          const block = this._block(n, root);
          if (block !== bufferBlock) { closeBlock(); bufferBlock = block; }
          // A whitespace-only run is dropped from the prose figures below and
          // kept here: between two inline elements it IS the separator, and
          // dropping it is what glued "Web" to "Tools".
          buffer += n.data;
          if (kept(n)) bufferPre = true;
          if (!n.data.trim()) continue;
          const text = n.data.replace(/\s+/g, ' ').trim();
          let isChrome = false;
          for (let el = n.parentElement; el && el !== root; el = el.parentElement) {
            if (CHROME.has(el.tagName)) { isChrome = true; break; }
          }
          if (isChrome) { chrome += this._words(n.data); continue; }
          // Whitespace inside a run collapses first, so the newline can mean
          // exactly one thing: a block boundary. Source formatting puts real
          // newlines inside a single text node ("of\n  them runs"), and
          // splitting on those cut sentences in half.
          if (body) body += (block === prevBlock ? ' ' : '\n');
          body += text;
          prevBlock = block;
          runs++;
        }
        closeBlock();
        const visible = seen.join('\n');
        const words = this._words(body);
        // A block boundary ends a sentence whether or not it is punctuated,
        // which is what a heading, a list item and a table cell all need.
        const sentences = body.split(/(?<=[.!?])\s+|\n/).map(s => s.trim()).filter(s => this._words(s) > 2);
        const longest = sentences.reduce((a, s) => (this._words(s) > this._words(a) ? s : a), '');
        // The two house-rule checks that are decidable from the text alone.
        // The em-dash rule is stated in docs/CONVENTIONS.md and enforced by
        // nothing in this repo; the bare-path check is the surfacing set's own
        // first primitive, Reference is a link, which nothing has ever checked
        // on a rendered page. A path inside an <a> is already a link, so only
        // the ones outside one count.
        const dashes = (body.match(/—/g) || []).length;
        const { bare: barePaths, named } = this._paths(doc, root);
        return {
          // The joined text itself, because Match searches it for known
          // strings rather than re-walking the DOM. One read, two consumers.
          body,
          // Variant matching is about the text the reader can see, including
          // links and controls, and about seeing it with the spacing it
          // actually has. Body excludes chrome and rejoins runs for the
          // sentence splitter, so it cannot serve both jobs.
          visible,
          words, chrome, runs, named,
          perRun: runs ? words / runs : 0,
          chromeShare: words + chrome ? chrome / (words + chrome) : 0,
          sentences: sentences.length,
          avg: sentences.length ? Math.round(words / sentences.length) : 0,
          longest: this._words(longest), longestText: longest.slice(0, 220),
          minutes: Math.max(1, Math.round(words / 220)),
          dashes, barePaths,
        };
      },

      _words(s) { return (s.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || []).length; },

      // The nearest block-level ancestor of a text node, or the root. A tag
      // list rather than getComputedStyle, because the read also runs over a
      // cloned selection fragment, which is not in any document and therefore
      // has no computed style to ask for. The list only has to be right about
      // what ends a sentence, so it leans inclusive: a cell, a list item and a
      // heading each end one, and a <span> or an <em> never does.
      _block(node, root) {
        const BLOCK = new Set(['P', 'DIV', 'LI', 'TD', 'TH', 'TR', 'PRE', 'BLOCKQUOTE',
          'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'SECTION', 'ARTICLE', 'ASIDE', 'MAIN',
          'HEADER', 'FOOTER', 'FIGURE', 'FIGCAPTION', 'DT', 'DD', 'CAPTION']);
        for (let el = node.parentElement; el && el !== root; el = el.parentElement) {
          if (BLOCK.has(el.tagName)) return el;
        }
        return root;
      },

      // Path-shaped tokens, in one walk, split two ways because the two answers
      // want opposite treatment of the same token:
      //
      //   bare   a path OUTSIDE any link and outside code. The house-rule count:
      //          "Reference is a link" is broken exactly here. A path in a code
      //          span is a citation rather than a reference, so it is not a
      //          violation and does not count.
      //   named  every path the text mentions, code spans INCLUDED, since a
      //          file named in a code span is still a file this page is about
      //          and is exactly what Match should resolve and link.
      //
      // The regex is deliberately narrow: two or more segments and a file
      // extension, so "and/or", a bare "docs", and a decimal never qualify.
      // Both are candidates, not verdicts. Resolving them is Match's job.
      _paths(doc, root) {
        const named = new Set();
        let bare = 0, n;
        const walker = doc.createTreeWalker(root, 4, null);
        while ((n = walker.nextNode())) {
          const el = n.parentElement;
          if (el?.closest('[x-data^="fab"], [data-annotate-ui]')) continue;
          const hits = this._pathTokens(n.data);
          if (!hits.length) continue;
          hits.forEach(h => named.add(h.path));
          if (!el?.closest('a, code, pre')) bare += hits.length;
        }
        return { bare, named: [...named].sort() };
      },

      // Path-shaped tokens in one string, with the noise dropped. ONE
      // implementation, because the house-rule count and the unregistered lane
      // were briefly using different rules and the count overstated: measured
      // on a page carrying one CDN import, Bare paths read 6 where the lane
      // listed 2, and the difference was entirely URL tails.
      //
      // Two exclusions, both from reading real output. A candidate preceded by
      // '//' is a URL's path. A candidate whose first segment is all digits is
      // a CDN version tail: 'daisyui@5/themes.css' yields '5/themes.css',
      // because '@' ends the preceding segment. Extensions may carry digits,
      // since the noise that admitted is handled by these two instead.
      PATH_RE: /\b[\w.-]+\/[\w./-]+\.[a-z][a-z0-9]{1,4}\b/g,

      _pathTokens(text) {
        const out = [];
        const re = new RegExp(this.PATH_RE.source, 'g');
        let m;
        while ((m = re.exec(text))) {
          if (text.slice(0, m.index).endsWith('//')) continue;
          if (/^\d+\//.test(m[0])) continue;
          out.push({ path: m[0], at: m.index });
        }
        return out;
      },

      // ── Match ─────────────────────────────────────────────────────────────
      // Which REGISTERED files this text names, and which other paths it names
      // that nothing has registered.
      //
      // THE OPERATION RUNS FROM THE REGISTRY, NOT FROM THE TEXT, and that is a
      // correction. The first build did the opposite: guess at path-shaped
      // strings with a regular expression, then ask the repo whether each
      // guess was real, then decorate the survivors from a registry. That
      // inverts the only part of the problem that is actually known. The
      // registered set is finite, curated and exact, so it is the input: about
      // 400 strings to look for, rather than a pattern to hope at.
      //
      // What the inversion buys, measured against the same page:
      //   no URL noise. `https://example.com/a/b.html` is path-shaped and was
      //     a candidate; it is not in the set, so it is never generated.
      //   root-level files become reachable. CLAUDE.md, README.md,
      //     package.json and package-lock.json are all registered and were all
      //     invisible, because the pattern needs a slash to fire at all.
      //   extensions with digits (.mp3, .py3) stop being invisible for the
      //     same reason: nothing is being pattern-matched.
      //   five registries instead of three, so pages/ and the portable set
      //     carry glosses too.
      //
      // THE REGEX LANE SURVIVES, demoted to its honest job: paths the text
      // names that the registry does NOT know. That is the second question,
      // and it is worth asking, since an unregistered file is either a gap in
      // the registries or a reference to something that does not exist. Only
      // that lane needs the repo tree, and only to tell those two apart.
      //
      // NO BUTTON. Both lanes run when the tab opens. The reads are cached per
      // repo and ref for the session, so the cost is paid once and the drawer's
      // readout counts it like every other call.
      textMatch: null, textMatchState: 'idle', textMatchError: '',
      _regCache: {},          // "repo@ref" -> { known: Map, failed: [paths] }

      // The registries keyed by path, and the field in each that says what a
      // row IS. Data rather than branches, so adding one is a row. `live` gives
      // a deployed URL, which is the one gloss better than a description.
      // data/design/content.csv is deliberately absent: its locators are often
      // directories rather than files, and its description classifies how
      // content was made rather than saying what the file is.
      MATCH_REGISTRIES: [
        // A blank docs.csv status is a record: gitattributes.test.mjs holds every
        // blank status to edit=write-once, so `blank` names it without loading
        // .gitattributes here.
        { path: 'docs/docs.csv',     key: 'path', what: 'subject',  tag: 'status', blank: 'record' },
        { path: 'docs/tests-authored.csv', key: 'path', what: 'protects', tag: 'kind' },
        { path: 'docs/harness.csv',  key: 'path', what: 'role',     tag: 'layer' },
        { path: 'docs/portable.csv', key: 'path', what: 'role',     tag: 'kind' },
        { path: 'pages/pages.csv',   key: 'href', what: 'note',     tag: '',
          prefix: 'pages/', alt: 'title',
          live: 'https://mehrlander.github.io/web-tools/pages/' },
      ],

      async textMatchRun() {
        if (this.textMatchState === 'loading') return;
        const body = (this.textStats && this.textStats.body) || '';
        if (!body) { this.textMatch = null; this.textMatchState = 'idle'; return; }

        this.textMatchState = 'loading';
        this.textMatchError = '';
        try {
          const repo = this.repo;
          if (!repo) throw new Error('No repo detected for this page, so there is nothing to look up.');
          const ref = this.takeRef || 'HEAD';
          const isHub = repo === 'mehrlander/web-tools';

          // Lane 1: the registered set, looked up by exact string.
          const { known, failed } = isHub ? await this._registered(repo, ref) : { known: new Map(), failed: [] };
          const { hits, spans } = this._findKnown(body, known);

          // Lane 2: path-shaped strings the registry does not know.
          const other = this._unregistered(body, spans, known);

          // Only that lane needs the tree, and only to tell a real-but-
          // unregistered file from a reference to nothing.
          let truncated = false;
          if (other.length) {
            try {
              if (!window.EstateSearch) {
                await window.gh.load('kits/estate-search.js', { by: 'alpineComponents/fab.js' });
              }
              if (!window.EstateSearch) throw new Error('kits/estate-search.js registered nothing');
              const tree = await window.EstateSearch.tree(repo, ref, window.TOKEN || '');
              const set = new Set(tree.paths);
              truncated = !!tree.truncated;
              for (const o of other) o.exists = set.has(o.path);
            } catch (e) {
              // The tree is the optional half now. Losing it costs the
              // exists/does-not-exist split, not the answer.
              for (const o of other) o.exists = null;
              this.textMatchError = `paths not checked against the tree: ${e.message || e}`;
            }
          }

          for (const h of hits) h.blob = this._blobUrl(repo, ref, h.path);
          for (const o of other) o.blob = this._blobUrl(repo, ref, o.path);
          this.textMatch = { hits, other, failed, truncated, isHub, ref, repo, known: known.size };
          this.textMatchState = 'done';
        } catch (e) {
          this.textMatchError = e.message || String(e);
          this.textMatchState = 'error';
        }
      },

      _blobUrl(repo, ref, path) {
        return window.RepoAddress.github.blob(repo, ref, path);
      },

      // path -> { what, tag, from, live }, plus the registries that would not
      // read. `failed` is reported rather than swallowed: an absent gloss and a
      // failed fetch used to render identically, which made a broken registry
      // look like a file nobody had described.
      async _registered(repo, ref) {
        const ck = repo + '@' + ref;
        if (this._regCache[ck]) return this._regCache[ck];
        const known = new Map(), failed = [];
        const gh = new window.GH({ token: window.TOKEN || '', repo, ref });
        await Promise.all(this.MATCH_REGISTRIES.map(async (r) => {
          try {
            // Every registry here is a CSV, so one reader covers all five and a
            // new one is a row rather than a shape. It was JSON.parse against
            // five nested shapes until 2026-08-18, and each registry that became
            // a CSV silently joined `failed` instead of being read.
            const rows = window.Csv.rows((await gh.get(r.path)).text);
            for (const row of rows) {
              const k = row[r.key];
              if (!k) continue;
              const full = (r.prefix || '') + k;
              if (known.has(full)) continue;          // first registry to claim a path wins
              known.set(full, {
                what: row[r.what] || (r.alt ? row[r.alt] : '') || '',
                tag: r.tag ? (row[r.tag] || r.blank || '') : '',
                from: r.path,
                live: r.live ? r.live + k : '',
              });
            }
          } catch { failed.push(r.path); }
        }));
        const out = { known, failed };
        this._regCache[ck] = out;
        return out;
      },

      // Exact-string search for each registered path, longest first so a
      // nested path claims its span before a shorter one inside it can.
      // Boundaries: the character before must not continue a name, and the
      // character after must not either, which is what keeps `docs/loader.md`
      // from firing inside `docs/loader.mdx`. A trailing '.' is allowed,
      // because a path at the end of a sentence is the common case.
      _findKnown(body, known) {
        const paths = [...known.keys()].sort((a, b) => b.length - a.length);
        const spans = [];
        const hits = [];
        const taken = (from, to) => spans.some(s => from < s[1] && to > s[0]);
        for (const p of paths) {
          let i = body.indexOf(p), found = false;
          while (i !== -1) {
            const before = i ? body[i - 1] : '';
            const after = body[i + p.length] || '';
            if (!/[\w.-]/.test(before) && !/[\w/-]/.test(after) && !taken(i, i + p.length)) {
              spans.push([i, i + p.length]);
              found = true;
            }
            i = body.indexOf(p, i + p.length);
          }
          if (found) hits.push({ path: p, ...known.get(p) });
        }
        hits.sort((a, b) => a.path.localeCompare(b.path));
        return { hits, spans };
      },

      // The regex lane, now scoped to what the registry does not know.
      // Two exclusions the first build lacked, both from reading its own
      // output: a candidate preceded by '//' is a URL's path, and a candidate
      // whose first segment is all digits is a CDN version tail
      // ('daisyui@5/themes.css' yielded '5/themes.css'). Extensions may carry
      // digits now, since the noise those admitted is handled here instead.
      _unregistered(body, spans, known) {
        const seen = new Set(), out = [];
        for (const { path: p, at } of this._pathTokens(body)) {
          if (spans.some(s => at < s[1] && at + p.length > s[0])) continue;   // already a registered hit
          if (known.has(p) || seen.has(p)) continue;
          seen.add(p);
          out.push({ path: p, exists: null });
        }
        return out.sort((a, b) => a.path.localeCompare(b.path));
      },

      groups: [],
      compIndex: null,
      compIndexLoading: false,
      compOpen: {},
      _modeTick: 0,   // forces pageToggles to repaint after a set (see pageToggles)
      consoleLogs: [],
      // How many the drawer keeps, and the ceiling the take already assumed.
      CONSOLE_CAP: 300,
      consoleDropped: 0,
      loadedScripts: [],
      highlighted: null,
      linkCopied: null,       // the Inspect row whose link was just copied

      // Traffic. trafBoot/trafGroups are snapshots taken when the tab opens or
      // on the refresh button; the readout strip is the one live figure, driven
      // by the coalesced 'traffic' event so a crawl does not re-render the
      // drawer a hundred times a second.
      trafBoot: null, trafBootGroups: [], trafRowsOpen: false,
      trafGroups: [], trafTotals: null, trafTrimmed: 0,
      trafRate: null, trafReset: '', trafStores: [], trafEstimate: 0,
      trafDbs: [], trafStoreOpen: false,
      // Which cut of the API ledger the list is showing: what was called, or
      // where it landed.
      trafCut: 'endpoint', trafRepos: [],
      trafficError: '', trafLive: { calls: 0, wire: 0 },
      // In a toss: whether the bands describe the tossed subject (its frame was
      // readable) and what the shell around it cost, so the caveat line can say
      // which of the two the numbers belong to.
      trafSubject: false, trafShellWire: 0,
      // path -> { bytes, inlined } from gh-boot's get() wrapper, for the size
      // chip on the Scripts rows. Kept per side, like the registries.
      ghFiles: {}, subjectFiles: {},

      ver: null, verLoading: false, verError: '', verLoaded: false,

      frameRef: 'main',
      // The shape the view is rendered at, in CSS px, 0 being the device's own.
      // Four presets and no free field: the useful question is "does this hold
      // up as a phone / as a desktop", which three fixed widths answer, and a
      // number box would invite tuning a width until the layout passes.
      // The numbers are Tailwind's own breakpoints plus a common phone, so each
      // one lands in the middle of a band rather than on its edge, where a page
      // is ambiguous about which rules apply: 390 is under sm (640), 820 is
      // between md (768) and lg (1024), 1280 is xl exactly, the width the widest
      // rules are written for.
      frameWidth: 0,
      WIDTHS: [
        { w: 0,    label: 'Actual',  icon: 'ph-arrows-out-line-horizontal' },
        { w: 390,  label: 'Phone',   icon: 'ph-device-mobile' },
        { w: 820,  label: 'Tablet',  icon: 'ph-device-tablet' },
        { w: 1280, label: 'Desktop', icon: 'ph-monitor' },
      ],
      pageBranches: [], pageBranchesLoading: false, pageBranchesLoaded: false,
      showAllBranches: false, _branchGh: null,
      // A documentation path's sanctioned copies (kits/doc-copies.js):
      // { doc, holders: { branch: why }, for } once read, and whether the
      // folded group of unsanctioned copies is open.
      docCopies: null, showUnsanctioned: false,
      defaultBranch: 'main', branchNote: '',
      // Does the subject's repo serve GitHub Pages? null until asked, which
      // liveTwin reads as "assume yes": the behavior every Pages-served page had
      // before the question existed.
      subjectPages: null,
      // The frame stack this document sits at the top of, outermost first, and
      // which of its layers the drawer is describing. Derived, never
      // remembered: see readLayers.
      layers: [], layerIndex: 0, _layerPick: null,
      frameError: '',

      // The ref bar's dropdown, and the guide pane's rendered body. prBodyFor
      // records which PR the rendered html belongs to, so the render runs once
      // per PR rather than on every reactive read.
      refMenu: false, ghMenu: false, ghRowsTick: 0,
      // The commit row's list (loadBranchCommits): rows, the read in flight,
      // a note when there is nothing to list, and the line the rows belong to.
      commitMenu: false, branchCommits: [], branchCommitsBusy: false, branchCommitsNote: '', _commitsFor: '',
      prBodyHtml: '', prBodyFor: null, prTargets: [], prTargetsByAddr: {},
      // Every PR ever opened for the shown branch, and which one the arrows are
      // parked on. _prsFor records the branch the list belongs to, so a ref
      // switch invalidates it without a watcher.
      prHistory: [], _prsFor: '', _prsBusy: false, guideIdx: 0,
      pageLast: null,   // { sha, url, subject, ago }: the last commit touching this file on this ref
      // The page's merged changes (loadPageChanges): rows, the read in flight,
      // a one-line reason the list is empty, and the repo|path it was read for.
      pageChanges: [], pageChangesBusy: false, pageChangesNote: '', _changesFor: '',

      // Toss adoption: when toss-render stamps window.__tossSubject, the fab
      // retargets repo/path/ref at the rendered subject; shell* keeps the
      // hosting page's own identity for the Components/Scripts link targets.
      // hosted: this copy declined to mount (a host shell owns the viewport).
      // subjectLocal: the rendered subject has no repo behind it at all (a
      // pasted clipboard payload shown through a renderer). The drawer keeps
      // its grip on the FRAME, which is what the take actions and Inspect
      // reach into, and drops every claim about a repo file.
      viaToss: false, hosted: false, subjectRoute: '', subjectVia: null,
      // Whether the subject lives in a FRAME (a toss) or in this document (a
      // file deck slide). Everything that reaches into the subject keys on
      // this rather than on `viaToss`, which conflated "I am describing
      // something other than my own page" with "that something is elsewhere"
      // for as long as tosses were the only announcer.
      subjectFramed: false,
      // The framed page's loader, { got, want } as _libOf reads it, or null
      // until it has booted or where there is no frame to read. What
      // ignoredUse and loaderRef answer from inside a toss.
      frameLib: null, _frameSampleToken: 0,
      subjectLocal: false, subjectLabel: '',
      // The second ref. An announcer that is already showing a comparison says
      // what it is comparing against (a deck slide: the changeset's merge
      // base), and the drawer takes ownership of that choice from there.
      // compareRef is the reader's override, '' meaning the announced base;
      // compareOff is the reader having asked for no comparison at all.
      subjectBase: '', subjectBaseName: '',
      compareRef: '', compareOff: false, compareMenu: false,
      subjectReads: [], subjectReached: false, payloadHtml: '',
      shellRepo: '', shellPath: '', shellRef: 'main',
      // Subject-scoped Inspect: true when the toss subject's frame was
      // readable (same-origin #gh= renders), so Inspect lists the tossed
      // page's components/scripts, not only this shell's. _subjectGh carries
      // the subject window's lib coordinates for its script/component links.
      subjectInspect: false, subjectScripts: [], _subjectGh: null,

      reads: [],
      outBusy: false, outMsg: '', outError: '',
      briefReady: false, briefLoading: false, _briefWait: null,

      repo: '',
      path: '',
      ref: 'main',
      appBase: 'https://mehrlander.github.io/web-tools/app/',

      init() {
        // Singleton guard: a hosting shell (toss-render) stamps
        // window.__fabHosted into the HTML it renders.
        // A fab booting under that stamp declines to mount, so exactly one
        // fab serves the viewport — the host's, which carries the context.
        if (window.__fabHosted) { this.hosted = true; return; }
        // THE DRAWER'S BODY IS BUILT WHEN `open` GOES TRUE, not when toggle()
        // runs, so the picker is asked for off the same signal. Keying it to
        // toggle() instead meant anything that opened the drawer another way
        // (a test setting the flag, a host calling in) built the body without
        // it. Not in init: loading it up front would put the picker back in
        // front of every page's own boot, which gh-boot moved it out of on
        // 2026-09-02.
        this.$watch('open', (v) => {
          this.noteViewportFit();
          if (v) {
            this.ensurePicker();
            this._syncBridgeUrl();
            if (this.activeTab === 'render') this.openAbout();
            else {
              if (this.activeTab === 'inspect') this.openInspect();
              // The Notes pill counts this page's notes on any tab.
              if (!this.noteLoaded) this.loadNoteItems();
            }
          }
        });
        this.$watch(() => this.noteChoice.about, () => this.noteSync());
        this.$watch('bottom', (now, was) => { this._bottomChanged(now, was); if (!now !== !was) this._liftDocks(!!now || this.footerOn); });
        // THE PANEL'S BODY IS BUILT AHEAD, once the page is idle, while the
        // panel is still put away. Built on the first tap instead, the tap
        // paid for Alpine's walk of the body and for the in-browser Tailwind
        // compiling its classes, which restyles and lays out the whole
        // document before the panel can start to slide.
        // Only where the standing footer shows, the app's case, read at idle.
        const warm = () => {
          if (!this.footerOn) return;
          if (!this.bottomBuilt) this.bottomBuilt = true;
          this.$nextTick(() => this._primeClasses());
        };
        if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(warm, { timeout: 4000 });
        if (this.bottom) this._liftDocks(true);
        this._lookStartListener = () => { if (this.bottom || this.footerOn) this._liftDocks(true); };
        window.addEventListener('look:start', this._lookStartListener);
        this._syncBridgeUrl();
        this._bridgeUrlListener = () => this._syncBridgeUrl();
        window.addEventListener('wt:bridge-url', this._bridgeUrlListener);
        if (typeof MutationObserver === 'function') {
          this._bridgeUrlObs = new MutationObserver(() => this._syncBridgeUrl());
          this._bridgeUrlObs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-wt-bridge-url'] });
        }
        // Framed guard: a page rendered inside an iframe (a Web Tools landing
        // / app-view / atlas embed, a gallery live-preview tile) doesn't get
        // its own fab either — the top window's fab owns the viewport, and the
        // host's "bust out" action opens the framed page directly when its
        // full experience is wanted. Cross-origin top access throws; treat
        // that as framed too. Opt back in with data-allow-framed on the mount.
        let framed = false;
        try { framed = window.self !== window.top; } catch (e) { framed = true; }
        if (framed && !('allowFramed' in (this.$root.dataset || {}))) { this.hosted = true; return; }
        // The drawer's hard refresh, reachable from outside the drawer. It stays
        // defined here because the fab is the page-level component and works on
        // pages that mount nothing else, so this is the one implementation and
        // the app's State view asks for it by announcement rather than
        // carrying a second copy of the cache-bust dance.
        // The title-tip kit, for the legends in the drawer's panes. Placed after the
        // two guards above, so a fab that declines to mount asks for nothing.
        // Fire and forget: the kit is delegated and reaches panes drawn later.
        if (!window.TitleTip && window.gh?.load) window.gh.load('kits/title-tip.js');
        this._hardRefreshListener = () => this.hardRefresh();
        document.addEventListener('web-tools:hard-refresh', this._hardRefreshListener);
        this._padListener = (e) => this.padUp(!!(e.detail && e.detail.shown));
        window.addEventListener('mark-pad', this._padListener);
        // A LINK DRAG IN FLIGHT LIGHTS THE LAUNCHER AS A DROP TARGET. The app
        // announces one (app/index.html, noteLinkDrag), over its own document
        // and over any page it frames, including a page that keeps its own
        // drops; this launcher sits in the app's document above the frame,
        // so a drop on it reaches the app's link rules whatever the page under
        // it does. Off the app this launcher announces for itself
        // (receptionWire, below). `stay`: the drag is seen only over the
        // launcher (a page framed without same-origin hides the rest), so it
        // lights where it stands rather than gliding out from under the
        // pointer.
        this._linkDragListener = (e) => {
          const was = this.linkDrop, centred = this.dropCentred, aim = this.dropAim;
          if (e.detail?.active && !was) { this._radialRecede(); if (e.detail?.stay) this.dropShift = null; else this._readDropShift(); this._askDropButtons(); }
          this.linkDrop = !!e.detail?.active;
          this.linkQuiet = !!e.detail?.quiet;
          if (this.linkDrop && !was) this.readDropDir();
          if (!this.linkDrop) { this.closeDropWheel(); this.dropShift = null; this.floorOver = false; }
          if (!this.linkDrop && was) this._radialReturn(!!aim);
          if (centred !== this.dropCentred) this._glideDrop();
        };
        window.addEventListener('web-tools:link-drag', this._linkDragListener);
        this._dropButtonsListener = (e) => this._dropButtonsHeard(e);
        window.addEventListener('message', this._dropButtonsListener);
        // Read after the tree's other components have run their init, so the
        // app's (which sets window.__app first thing) has said it is here.
        setTimeout(() => this.receptionWire(), 0);
        // A pad already up said so before this listened: the page booted first.
        setTimeout(() => {
          this.watchDecks();
          const up = [document, window.__tossFrame?.contentDocument].some(d => { try { return !!d?.querySelector('[data-mark-pad]:not([hidden])'); } catch (err) { return false; } });
          if (up) this.padUp(true);
        }, 0);
        // Saving or clearing a token is an account boundary. Drop results read
        // from the previous private account at once and invalidate any in-flight
        // paint by epoch. The account control reloads the page immediately, so
        // do not start another private read in the transient pre-reload document.
        this.hasToken = this._readToken();
        // Coming back from Shortcuts. Nothing else here cares about the page
        // becoming visible, so this listener exists for the token trip alone
        // and disarms itself after one return.
        this._visListener = () => {
          if (document.visibilityState !== 'visible') return;
          if (!this._awaitingToken) return;
          this._awaitingToken = false;
          this.hasToken = this._readToken();
          if (!this.hasToken) this.openTokenCard();
        };
        document.addEventListener('visibilitychange', this._visListener);
        this._authListener = () => {
          this.hasToken = this._readToken();
          this.noteEpoch++;
          this.noteItems = []; this.notesList = []; this.noteLoaded = false;
          this._textPriorEpoch++;
          this.textPrior = null;
          this.textPriorError = '';
          this.textPriorState = 'idle';
        };
        window.addEventListener('web-tools:token-changed', this._authListener);
        // Ask for the drawer from anywhere, including from inside a toss frame
        // (same-origin under #gh=, so the frame calls up to this window). The
        // swipe deck's header uses it: on a phone the deck is the whole screen
        // and the launcher is right there, but on a desktop the deck is a
        // centred panel and the fab reads as belonging to the page behind it,
        // so the deck offers its own way in rather than leaving the connection
        // to be guessed. Same announcement idiom as the hard refresh above.
        this._openDrawerListener = (e) => {
          // As toggle() opens: detect() reads the toss frame for the tabs.
          if (!this.open) { this.detect(); this.refreshLayers(); }
          this.open = true;
          if (this.bottom && this._narrow()) this.closeFloor();
          // 'about' names the Render tab, which holds About's content now.
          const t = e && e.detail && (e.detail.tab === 'about' ? 'render' : e.detail.tab);
          if (this.TABS.some((x) => x.key === t)) this.setTab(t);
          // `note: true` with the About tab asks for its note form, focused
          // and on the page's subject: the user call page's "Note on this
          // call" (alpineComponents/user-call-form.js) sends it.
          if (e && e.detail && e.detail.note && this.activeTab === 'render') {
            this.noteScope = 'page';
            this.openNotes();
          }
          // `console: true` asks for the footer's console as well, open and
          // at its newest line: a caller with something to say that does not
          // belong on its own surface logs it and points here (kits/look.js
          // does, for how the look for a missed anchor went).
          if (e && e.detail && e.detail.console) {
            this.consoleOpen = true;
            this.$nextTick(() => this.scrollConsole());
          }
        };
        window.addEventListener('web-tools:open-drawer', this._openDrawerListener);
        // Clean up the one-shot cache-bust token hardRefresh() navigates with,
        // so it neither lingers in the address bar nor rides along when the URL
        // is copied. The fresh fetch already happened; this only rewrites the bar.
        try {
          const u = new URL(location.href);
          if (u.searchParams.has('_fresh')) {
            u.searchParams.delete('_fresh');
            history.replaceState(history.state, '', u.pathname + u.search + u.hash);
          }
        } catch (e) {}
        // A real handle on this component, for the x-data expressions inside
        // the template that would otherwise call back through Alpine's scope
        // proxy. See the pathPicker mount for what that costs.
        this.self = this;
        this.footerOn = fabFooterOn(location.search);
        this.$el.innerHTML = this.template;
        this._elById = new Map();
        this._instanceCounter = 0;
        this._ensureHighlightStyle();
        this.$nextTick(() => {
          if (!this.$el.isConnected) return;
          Alpine.initTree(this.$el);
          if (!this.footerOn) return;
          this.$nextTick(() => { this._footerPad(); this.panelClock(true); this._liftDocks(true); });
        });
        // The one listener this component arms on the host document, and it
        // is armed on purpose: see _watchSelection.
        this._watchSelection(document);
        this.infer();
        this.shellRepo = this.repo; this.shellPath = this.path; this.shellRef = this.ref;
        // A top-level page that has not loaded the address kit gets it, and
        // the subject is named from its address once it lands (_topAddress).
        if (window.__tossTop && !window.RepoAddress && window.gh && window.gh.load) {
          window.gh.load('kits/repo-address.js').then(() => {
            const t = this._topAddress();
            if (t) { this.repo = this.shellRepo = t.repo; this.path = this.shellPath = t.path; }
          }).catch(() => {});
        }
        this.frameRef = this.ref || 'main';
        // A width the shell booted with (?w=) is already applied to the frame,
        // so the bar reads it rather than re-asserting it.
        this.frameWidth = window.__tossWidthNow || 0;
        this._restoreDrawer();
        // Adopt the rendered subject when hosted inside toss-render: the
        // shell stamps window.__tossSubject per render and fires the event.
        // After adoptSubject below has run at least once, so the report can say
        // what this fab was pointed at. Deliberately not awaited: a report is
        // never allowed to hold up the launcher.
        setTimeout(() => { this._reportUnfinished(); }, 1200);
        this._subjectListener = () => this.adoptSubject();
        window.addEventListener('toss-subject', this._subjectListener);
        // A FRAME THAT LOADS MAY CARRY THE SUBJECT, as the app's hosted view
        // does: its renderer announces in its own window, and the launcher
        // would learn the app's ref only when the sidebar opened and read the
        // layers (owner, 2026-12-07: blue at first paint on a budget-drs
        // branch, yellow after a double tap). So each iframe's load, and each
        // announcement inside one, reads the layers again. `load` does not
        // bubble, so it is caught on the way down.
        this._frameLoadListener = (e) => {
          const f = e.target;
          if (!f || f.tagName !== 'IFRAME') return;
          try {
            const w = f.contentWindow;
            if (w && !w.__fabLayerWatch) { w.__fabLayerWatch = true; w.addEventListener('toss-subject', () => this.refreshLayers()); }
          } catch (err) { /* cross-origin: the walk marks it sealed */ }
          this.refreshLayers();
        };
        document.addEventListener('load', this._frameLoadListener, true);
        // A draft opened in the docked card while the panel was put away (a
        // pick or a region ends in one) brings the Notes tab back, or the
        // composer would be waiting below the screen edge.
        this._draftListener = () => {
          if (!this.annDocked) return;
          this.notesView = 'card';
          if (this.bottom !== 'notes') this.openFloor('notes');
        };
        window.addEventListener('annotate:draft', this._draftListener);
        this._noteListener = e => {
          if (e.detail?.repo !== this.noteRegistry() || this.noteLoading || this.noteSaving || !this.hasToken) return;
          this.noteItems = e.detail.notes;
          this.noteLoaded = true;
          this._noteRefresh();
        };
        window.addEventListener('notes:changed', this._noteListener);
        this._noteViewportListener = () => this.noteViewportFit();
        window.visualViewport?.addEventListener('resize', this._noteViewportListener);
        window.visualViewport?.addEventListener('scroll', this._noteViewportListener);
        this.adoptSubject();
        this.refreshLayers();
        this._probeFromAddress();
        // The newer-on-branch check, here for a page that adopted no subject
        // (a ?use= pin), and again whenever the tab comes back into view,
        // which is when a reader expects a reload to show new work. No polling.
        this.checkNewer();
        this.checkLine();
        // The walkthrough badge reads the page's declaration now and again
        // once a framed page has had time to arrive.
        this.readPageWalks();
        setTimeout(() => this.readPageWalks(), 1500);
        this._newerVis = () => { if (document.visibilityState === 'visible') this.checkNewer(true); };
        document.addEventListener('visibilitychange', this._newerVis);
        // Console counts (header badges) + fallback list. Prefer the
        // retention kit (kits/console.js); fall back to gh-api's raw
        // __consoleLogs + 'consolelog' event. The rich panel, mounted
        // below, is the primary renderer once it's available.
        // CAPPED, because nothing else was. The array grew for the life of the
        // page, and the take already slices it to 300, so anything past that
        // was being kept only to be walked by the fallback list above and then
        // thrown away. The oldest go first: a console read after a failure is
        // read from the bottom.
        const capLogs = () => {
          const over = this.consoleLogs.length - this.CONSOLE_CAP;
          if (over > 0) { this.consoleLogs.splice(0, over); this.consoleDropped = (this.consoleDropped || 0) + over; }
        };
        if (window.consoleKit) {
          this._offConsole = console.subscribe(e => {
            if (e.clear) { this.consoleLogs = []; this.consoleDropped = 0; return; }
            this.consoleLogs.push({ level: e.level, msg: e.msg, time: e.time });
            capLogs();
            if (this.consoleOpen && !this.consolePanelReady) this.scrollConsole();
          });
        } else {
          this.consoleLogs = window.__consoleLogs ? [...window.__consoleLogs] : [];
          capLogs();
          this._consoleListener = e => {
            this.consoleLogs.push(e.detail);
            capLogs();
            if (this.consoleOpen && !this.consolePanelReady) this.scrollConsole();
          };
          window.addEventListener('consolelog', this._consoleListener);
        }
        // The drawer body exists from the first open on (template x-if on
        // `opened`); what needs its DOM (the console panel's host) mounts then.
        this.$watch('open', v => { if (v) this.opened = true; });
        if (this.open) this.opened = true;
        // THE RICH PANEL WAITS FOR THE CONSOLE TO BE OPENED, not for the drawer.
        // It loads two more modules and initTrees a component that renders every
        // retained line: measured here, 7,021 elements for 300 lines, roughly
        // three times the whole rest of the drawer. Doing that on the first
        // drawer open charged every reader of the Render tab for a panel that
        // was collapsed and that most of them never expand. It is also the
        // heaviest thing running in the window where an iPhone loses the web
        // process, immediately after the last node of the walk.
        this.$watch('consoleOpen', v => { if (v) this.$nextTick(() => this._mountConsolePanel()); });
        if (this.consoleOpen) this.$nextTick(() => this._mountConsolePanel());

        this.loadedScripts = window.__loadedScripts ? window.__loadedScripts.map(s => ({ ...s })) : [];
        this._scriptsListener = () => {
          this.loadedScripts = window.__loadedScripts ? window.__loadedScripts.map(s => ({ ...s })) : [];
        };
        window.addEventListener('loadedscripts', this._scriptsListener);

        // Per-file bytes for those same rows (gh-boot wraps get() to fill
        // window.__ghFiles). A separate event because a cached load fires this
        // and not 'loadedscripts', and vice versa for a deduped one.
        this.ghFiles = window.__ghFiles ? { ...window.__ghFiles } : {};
        this._filesListener = () => { this.ghFiles = window.__ghFiles ? { ...window.__ghFiles } : {}; };
        window.addEventListener('ghfiles', this._filesListener);

        // read() registry (gh-boot wraps read() to populate window.__reads) —
        // drives the Bundle affordance's "page + N data files" count.
        this.reads = window.__reads ? [...window.__reads] : [];
        this._readsListener = () => { this.reads = window.__reads ? [...window.__reads] : []; };
        window.addEventListener('reads', this._readsListener);

        // Traffic: the readout strip tracks the ledger's running totals (kept
        // by gh-boot apart from the rows, so trimming an old call does not
        // deflate the figure). The boot read is taken once, lazily, since
        // Resource Timing does not change after load; a resource added later
        // (a lazy kit, an image) shows up on the next refresh.
        this._trafficTick();
        this._trafficListener = () => this._trafficTick();
        window.addEventListener('traffic', this._trafficListener);
        // The page pill names the page in view from here on.
        this._pageIdentWatch();
      },

      destroy() {
        this._footerPad(false);
        cancelAnimationFrame(this._floorLiftRaf);
        if (this._offConsole) this._offConsole();
        if (this._consoleListener) window.removeEventListener('consolelog', this._consoleListener);
        if (this._scriptsListener) window.removeEventListener('loadedscripts', this._scriptsListener);
        if (this._readsListener) window.removeEventListener('reads', this._readsListener);
        if (this._trafficListener) window.removeEventListener('traffic', this._trafficListener);
        if (this._pageIdentListener) {
          clearTimeout(this._pageIdentT);
          document.removeEventListener('click', this._pageIdentListener, true);
          document.removeEventListener('keyup', this._pageIdentListener, true);
          window.removeEventListener('popstate', this._pageIdentListener);
          for (const e of ['hashchange', 'toss-subject-route', 'toss-subject-mark']) window.removeEventListener(e, this._pageIdentListener);
        }
        if (this._filesListener) window.removeEventListener('ghfiles', this._filesListener);
        if (this._subjectListener) window.removeEventListener('toss-subject', this._subjectListener);
        if (this._frameLoadListener) document.removeEventListener('load', this._frameLoadListener, true);
        if (this._lookSlotListener) window.removeEventListener('look:slot', this._lookSlotListener);
        if (this._lookStartListener) window.removeEventListener('look:start', this._lookStartListener);
        if (this._bridgeUrlListener) window.removeEventListener('wt:bridge-url', this._bridgeUrlListener);
        if (this._bridgeUrlObs) this._bridgeUrlObs.disconnect();
        if (this._draftListener) window.removeEventListener('annotate:draft', this._draftListener);
        if (this._noteListener) window.removeEventListener('notes:changed', this._noteListener);
        window.visualViewport?.removeEventListener('resize', this._noteViewportListener);
        window.visualViewport?.removeEventListener('scroll', this._noteViewportListener);
        if (this._authListener) window.removeEventListener('web-tools:token-changed', this._authListener);
        if (this._openDrawerListener) window.removeEventListener('web-tools:open-drawer', this._openDrawerListener);
        if (this._padListener) window.removeEventListener('mark-pad', this._padListener);
        if (this._linkDragListener) window.removeEventListener('web-tools:link-drag', this._linkDragListener);
        if (this._dropButtonsListener) window.removeEventListener('message', this._dropButtonsListener);
        this.receptionUnwire();
        if (this._hardRefreshListener) document.removeEventListener('web-tools:hard-refresh', this._hardRefreshListener);
        if (this._visListener) document.removeEventListener('visibilitychange', this._visListener);
        if (this._newerVis) document.removeEventListener('visibilitychange', this._newerVis);
      },

      // Take on (or drop) the toss subject. The subject is what the viewer is
      // actually looking at, so repo/path/ref — and everything downstream:
      // header identity, version readout, page links, the render tab — follow
      // it. Cleared subject (an inline #gz= toss, or back to the input panel)
      // restores the shell's own identity.
      // toss-render's OWN delivery params. Everything else a fragment can carry
      // is a ROUTE key, whose value addresses the content. Mirrored from
      // docs/routes-modes.csv, which owns the table; node/test/routes-manifest
      // fails if they drift.
      // `u` is url's SHORT ALIAS. It was the one member of this list the
      // registry did not describe, pinned in routes-manifest.test.mjs as a
      // known gap, and it gained a row on 2026-09-17 when `carries` became the
      // boundary the visit log (kits/visit-log.js, retired 2026-12-15) filtered a stored visit on: a mode the table
      // omits is invisible to anything reading the table to decide what may be
      // stored, which is the one gap an allowlist cannot fail safe through.
      _TOSS_MODES: ['gh', 'gz', 'html', 'url', 'u'],

      // The same routed subject the shell now stamps, DERIVED FROM THE ADDRESS
      // when the shell did not stamp one.
      //
      // This is the deployed-shell problem in its sharpest form. toss-render is
      // served from main, so the re-stamp that makes a routed subject the file
      // rather than the app is invisible until it merges, and a viewer opening
      // a #data= toss today still gets a drawer titled pages/data-view.html. A
      // fab is lib, so ?use= reaches it, and a fab can always read the top-level
      // fragment: the address said which file was asked for before any of this
      // began. So derive it here, and let the shell's own stamp win the moment
      // it exists. This is a compatibility path, not a second implementation,
      // and it needs no route map: it only has to tell a route key from one of
      // toss-render's own, which is the short list above.
      _routedFromAddress(stamped) {
        let hash = '';
        try { hash = String(location.hash || ''); } catch (e) { return null; }
        // One key per fragment, read by slice, as toss-render reads it: a '&'
        // inside the value is part of the address, not a sibling param.
        const m = hash.replace(/^#/, '').match(/^([A-Za-z][\w-]*)=([\s\S]*)$/);
        if (!m || this._TOSS_MODES.includes(m[1])) return null;
        let raw = m[2];
        try { raw = decodeURIComponent(raw); } catch (e) {}
        // A trailing frag belongs to the renderer, and a ?query to the page.
        const a = this._addrParts(raw.split('#')[0]);
        if (!a) return null;
        const path = a.path.split('?')[0];
        // Nothing to correct if the shell already mounted the file itself,
        // which is what a route resolving to a plain page would look like.
        if (path === stamped.path) return null;
        return { repo: a.repo, ref: a.ref, path, route: m[1],
                 via: { repo: stamped.repo, ref: stamped.ref || 'main', path: stamped.path } };
      },

      adoptSubject() {
        // In a readable toss the page a reader selects text on is the subject
        // frame's, so its document is watched as well. Each render is a new
        // frame document; the WeakSet in _watchSelection makes this idempotent.
        //
        // THE FRAME'S LOAD IS WATCHED TOO, because the shell announces a
        // subject as it STARTS the frame's load (toss-render's showAddress sets
        // the subject right after assigning the frame a new src). A launcher
        // that is already up when the event fires reads the document being
        // replaced, and every selection in the page that replaces it went
        // unheard: measured 2026-10-20 by re-tossing with the launcher
        // running, and seen on a phone, where the subject's fetch is slow
        // enough that the launcher is up first on an ordinary first load.
        try {
          const f = window.__tossFrame;
          const d = f && f.contentDocument;
          if (d && d.body) this._watchSelection(d);
          if (f) {
            if (!this._framesWatched) this._framesWatched = new WeakSet();
            if (!this._framesWatched.has(f)) {
              this._framesWatched.add(f);
              f.addEventListener('load', () => {
                try { const n = f.contentDocument; if (n && n.body) this._watchSelection(n); } catch (e) {}
              });
            }
          }
        } catch (e) { /* cross-origin: nothing to watch */ }
        // What the drawer was aimed at before this announcement, so the reset
        // below can be about what CHANGED rather than about everything.
        const was = { repo: this.repo, ref: this.ref, path: this.path };
        // The thing on screen changed, so a layer picked against the old stack
        // is not a preference to carry forward.
        this._layerPick = null;
        // Reactive copy: the take menu has to re-render when a toss re-addresses.
        this.payloadHtml = window.__tossPayload || '';
        const s0 = window.__tossSubject;
        // A shell too old to know about routes stamps only the renderer. Read
        // the route off the ADDRESS instead, which this fab can always see.
        const s = this._resolveSubject(s0);
        // `local` is the subject with no repo: a pasted payload the shell is
        // showing through a renderer. Without this branch the drawer took the
        // renderer's own address as the subject and reported that you were
        // looking at web-tools@main:pages/data-view.html, which is the document
        // mounted and not the thing being read. Same failure showRoute fixes
        // for a routed toss, and it cannot be fixed the same way, since a paste
        // has no address to re-stamp with.
        if (s && (s.repo || s.local)) {
          this.viaToss = true;
          this.subjectLocal = !!s.local;
          this.subjectLabel = s.label || '';
          this.repo = s.repo || '';
          this.path = s.path || '';
          this.ref = s.ref || 'main';
          this.subjectBranch = s.branch || '';
          // A ROUTED subject is a file the renderer could not show as a page,
          // so an app is showing it instead: `route` is the door it came
          // through and `via` is the app. Everything the drawer says about
          // WHAT you are looking at follows the file above; the take grid,
          // which reaches into the frame's dom for real, follows `via`.
          this.subjectRoute = s.route || '';
          // A routed subject may name the app showing it, and need not. A toss
          // does, because the renderer knows which page it routed through. An
          // IN-DOCUMENT subject (a file deck slide, route 'deck') does not, and
          // should not have to: this fab already recorded what page it is
          // mounted on, before any adoption, so it fills that in itself rather
          // than asking every announcer to work out what app it is inside.
          this.subjectVia = s.via
            || ((s.route && this.shellRepo && this.shellPath)
                ? { repo: this.shellRepo, ref: this.shellRef || 'main',
                    path: this.shellPath }
                : null);
          // What the announcer is already comparing against, which is what
          // makes the compare bar appear at all. A subject that offers none
          // (an ordinary page, a toss) has no second version in play.
          this.subjectBase = s.base || '';
          this.subjectBaseName = s.baseName || s.base || '';
        } else {
          // No subject in this window: a frame below may still hold one (the
          // app's hosted view, whose renderer announces to this window), so
          // the layers are read again, as opening the sidebar reads them.
          if (!this.viaToss) { this.refreshLayers(); return; }
          this.viaToss = false;
          this.repo = this.shellRepo;
          this.path = this.shellPath;
          this.ref = this.shellRef;
          this.subjectBranch = '';
          this.subjectRoute = ''; this.subjectVia = null;
          this.subjectLocal = false; this.subjectLabel = '';
          // The subject that owned the comparison has gone, so the choice goes
          // with it and the channel is left empty rather than holding a pair
          // that names a branch nothing on screen is showing.
          this.subjectBase = ''; this.subjectBaseName = '';
          this.compareRef = ''; this.compareOff = false;
          window.__compareRef = null;
        }
        this._afterIdentityChange(was);
        this.refreshLayers();
      },

      // Everything that has to happen once the drawer is pointed somewhere new,
      // whichever way it got there: an announcement adopted, or a layer picked.
      _afterIdentityChange(was) {
        this.subjectFramed = this.viaToss && !!window.__tossFrame;
        this.frameRef = this.ref || 'main';
        this.refMenu = false; this.commitMenu = false;
        this.compareMenu = false;

        // ── What actually has to be thrown away ────────────────────────────
        //
        // A toss re-addresses rarely and changes everything when it does, so
        // this used to drop the lot. A file deck announces on EVERY SWIPE and
        // changes only the path: same repo, same ref, one file along. Dropping
        // the lot there re-ran the whole branch scan per swipe
        // (branchesForPath, then one REST compare PER branch row through
        // loadDivergence, then the PR list) and re-parsed the guide body,
        // which is what made the drawer visibly reload while the reader was
        // just moving between files. Reported 2026-08-14.
        //
        // So the invalidation splits by what each thing is keyed on. The guide,
        // the version chip and the default branch belong to repo + REF. The
        // branch scan is the one genuinely per-file answer here ("which
        // branches carry a different version of THIS file"), so it alone
        // reloads on a swipe.
        const refChanged = this.repo !== was.repo || this.ref !== was.ref;
        const pathChanged = this.path !== was.path;
        if (this.repo !== was.repo) { this._div = {}; this._scan = {}; this.subjectPages = null; }
        if (refChanged) {
          // The comparison is a pair, so it survives a swipe (same branch, one
          // file along) and does not survive the branch changing under it.
          this.compareRef = ''; this.compareOff = false;
          this.ver = null; this.verLoaded = false; this.verError = '';
          // defaultBranch is a property of the repo just dropped, and
          // previewRef compares against it, so carrying a stale 'master' into a
          // main-defaulted repo would re-mislabel main as a preview. 'main' is
          // the guess until loadPageBranches says otherwise.
          this.defaultBranch = 'main';
          // prBodyFor back to null (not ''), which is the "nothing rendered
          // yet" state rather than "rendered a PR-less ref".
          this.prBodyHtml = ''; this.prBodyFor = null; this.prTargets = [];
          // The PR walk is the ref's, so it goes with the ref.
          this.prHistory = []; this._prsFor = ''; this.guideIdx = 0;
        }
        if (refChanged || pathChanged) {
          this.pageBranches = []; this.pageBranchesLoaded = false; this.branchNote = '';
          this.docCopies = null; this.showUnsanctioned = false;
          this.pageLast = null;
          setTimeout(() => this.readPageWalks(), 300);
        }
        if (refChanged) { this.checkNewer(); this.checkLine(); }
        // Both scans fall back to the hub repo when `repo` is empty, which is
        // right for a page whose repo could not be inferred and wrong for a
        // subject that HAS no repo: it would list web-tools' branches beside a
        // pasted CSV and invite rendering it at one.
        if (this.open && !this.subjectLocal) {
          if (refChanged) this.loadVersion();
          // A ref change re-reads the guide; a swipe (same ref, one file along)
          // re-reads only the file's own last change. The branch scan re-runs
          // when the dropdown is next opened, not here.
          if (this.activeTab === 'render') {
            if (refChanged) this.loadGuide();
            else if (pathChanged) this.loadPageLast();
          }
        }
        // Text is a lens on the selected layer too. Repointing the layer while
        // this tab is open must replace its page/selection read; otherwise the
        // identity strip changes while the figures and retained variants remain
        // attached to the layer just left.
        if (this.open && this.activeTab === 'text' && (refChanged || pathChanged)) {
          this.textScan();
        }
      },

      infer() {
        const ds = this.$root.dataset || {};
        if (ds.appBase) this.appBase = ds.appBase;
        if (ds.ref) this.ref = ds.ref;

        // A top-level toss's tab address is the renderer's, so the page's own
        // address names it instead (see _topAddress).
        const top = this._topAddress();
        if (top) { this.repo = top.repo; this.path = top.path; return; }

        if (ds.repo) {
          this.repo = ds.repo;
          this.path = ds.path || '';
          return;
        }

        const id = this._fromPagesUrl(location);
        if (!id) { if (ds.path) this.path = ds.path; return; }
        this.repo = id.repo;
        // THE ADDRESS WINS WHEREVER IT NAMES A FILE; a declaration fills in
        // only where it cannot. /web-tools/app/ infers the DIRECTORY, so the
        // drawer's identity read `app` and every pane under it described a
        // folder: the branch scan asked which branches carry a different
        // version of a directory, and the github menu linked a tree. The app
        // has declared data-path="app/index.html" all along and it was being
        // discarded.
        //
        // The declaration does NOT get to override a file address, and that
        // is not caution: a declaration goes stale where an address cannot,
        // and three pages under pages/scratch/ still name the path they had
        // before they moved. An address is the file being served.
        const namesAFile = /\.[^/]+$/.test(id.path || '');
        this.path = namesAFile ? id.path : (ds.path || id.path);
      },

      // The launcher is a drag handle, and `touch-none` is not enough to hold a
      // drag inside a sheet-presented in-app browser: the host dismisses on the
      // web view's SCROLL, and only a cancelled touch event stops one from
      // reaching it (measured on device; docs/ios-sheet-drags.md). Alpine binds
      // this non-passive, since it sets passive only for an explicit .passive
      // modifier, so preventDefault here actually cancels.
      //
      // The menu's rows are skipped: cancelling touchstart also suppresses the
      // compatibility CLICK, and those rows are activated by click. The disc
      // itself is a div driven by pointer events, so it loses nothing.
      //
      // AN ANCHOR IS A ROW TOO, and this read 'button' alone until 2026-09-20,
      // which is how the credential rows shipped dead on every touch device.
      // They are anchors because that is the only form that hands a custom
      // scheme to the system reliably, and cancelling touchstart takes an
      // anchor's activation with the compatibility click, so the tap did
      // nothing at all: no navigation, no click handler, and therefore not even
      // the report the row carries for a hand-off nothing accepts. Measured
      // from the device against a control: the identical shortcuts:// link
      // tapped in a chat client filed its row, and tapped here filed nothing.
      //
      // The general rule this missed, stated so the next row does not repeat
      // it: a guard that cancels a gesture on a whole subtree has to name every
      // element the subtree activates, and the menu's vocabulary is button and
      // a. node/test/fab-menu.test.mjs holds the two together by reading the
      // template rather than by trusting this list.
      holdTouch(e) {
        if (e.target && e.target.closest && e.target.closest(TAPPABLE)) return;
        e.preventDefault();
      },

      LONG_PRESS: 800,
      onDown(e) {
        // SNAPSHOT THE PAGE'S SELECTION BEFORE THIS TAP DESTROYS IT.
        // Pressing anywhere outside a selection collapses it, and the launcher
        // is outside every selection by construction, so by the time the drawer
        // is open the passage the reader had highlighted is gone. Measured: the
        // Text tab's selection scope never fired once, because the only way to
        // reach the tab is the tap that clears its subject.
        //
        // This is one line's worth of listener on the fab's OWN element. The
        // host document IS watched now (selectionchange, _watchSelection, since
        // 2026-09-08), for the selection offer above the launcher; this
        // snapshot stays because it is taken at the tap, which is the last
        // moment the selection exists, and the offer's own reading is
        // debounced and may have been dropped by the reader already.
        this._grabSelection();
        // A LIT LAUNCHER HOLDS A PASSAGE, and in the launcher's own document
        // this press is what collapses it: the debounced read then clears the
        // offer, often before the release arrives (taps measured 59 to 732ms
        // against a 180ms settle). The pair is kept here so the release can
        // take what the reader lit the launcher with.
        this._tapSel = this.selOffer && this._selRange ? { range: this._selRange, doc: this._selDoc } : null;
        // A SECONDARY BUTTON IS NOT A TAP AND NOT A DRAG. It flips the header
        // and nothing else, which the button number settles here rather than
        // leaving to onContextMenu's flag: see the note on _secondary.
        if (this._secondary(e)) return;
        // A press inside a single tap's wait holds it for the release (tap).
        if (this._tapPend) { clearTimeout(this._tapPend.t); this._tapPend.held = true; }
        // A press on the docked launcher readies it to be picked up where it
        // stands, as a translated launcher, but it stays in the dock until a
        // drag actually starts (onMove): a tap or a long press leaves it
        // there, drawn over the dock, so the glyph never drops behind the
        // dock while the menu is up, and a release a phone loses cannot strand
        // it there.
        this._fromDock = this.docked;
        if (this._fromDock) {
          this.x = this.lookSlot.left - 8 - (window.innerWidth - this.HOME - 56);
          this.y = this.lookSlot.top - 8 - (window.innerHeight - this.HOME - 56);
        }
        this.down = true;
        this.dragged = false;
        this.tuckAim = false;
        this.padAim = false;
        this._dragFrom = { x: this.x, y: this.y };
        this.sx = e.clientX - this.x;
        this.sy = e.clientY - this.y;
        e.currentTarget.setPointerCapture(e.pointerId);
        // A press held in place is the long press (the header switch); a
        // press that moves is the drag this launcher has always been. The
        // timer is cancelled by either, so the two gestures never both fire,
        // and a fired long press eats the pointerup so it is not also a tap.
        //
        // 450ms WAS TOO SHORT FOR A TAP, which is not a taste call: a reader
        // reported the launcher dead, and a probe logging pointer timings on
        // their own phone came back 59, 563, 595 and 732ms for four ordinary
        // taps. Three of the four were long presses by that threshold, so the
        // long-press menu of the day opened, the fired long press ate the
        // pointerup, and the drawer never came. From the outside that is a button that does nothing.
        //
        // LONG_PRESS clears their slowest tap. It is still a threshold, so a
        // slower press than any measured will read as a hold again; what has
        // changed is that an ordinary tap on a phone no longer does.
        this._lpFired = false;
        this._clearLongPress();
        this._lpTimer = setTimeout(() => {
          this._lpTimer = null;
          if (this.dragged) return;
          this._lpFired = true;
          this._tapSettle();
          this.longPress();
        }, this.LONG_PRESS);
      },

      _clearLongPress() {
        if (this._lpTimer) { clearTimeout(this._lpTimer); this._lpTimer = null; }
      },

      // WHICH BUTTON, WHICH IS THE ONLY ORDER-FREE READING OF A RIGHT-CLICK.
      //
      // The first fix for "right-click also opens the drawer" (2026-09-08) was
      // onContextMenu's `_lpFired = true` alone, on the stated premise that a
      // right-click "delivers pointerdown and pointerup AROUND the contextmenu
      // event". That premise is platform-specific and it is where the bug
      // survived: macOS and Linux raise the context menu on the PRESS, so the
      // flag is set before pointerup reads it, while Windows raises it on the
      // RELEASE, so pointerup ran first with the flag still false, toggled the
      // drawer, and the long-press menu of the day then opened over an open
      // drawer. Reproduced in jsdom by dispatching the two orders against this
      // component (node/test/fab-menu.test.mjs, "right-click flips the header
      // without toggling the drawer, in either platform's event order").
      //
      // PointerEvent.button carries the same fact on every event of the
      // gesture, before any of them, so reading it decides without knowing
      // which platform is underneath. Primary press and every touch or pen
      // contact report 0; a right-click reports 2 and a middle-click 1, and
      // pointercancel reports -1, which is why the test is `> 0` rather than
      // a truthiness check that would also swallow the cancel path.
      //
      // onContextMenu's flag STAYS, and not as belt and braces: Safari on
      // macOS reports button 0 for a ctrl+click and raises contextmenu from
      // it, so that gesture arrives here as an ordinary press and the flag is
      // the only thing that spends it.
      _secondary(e) { return !!e && typeof e.button === 'number' && e.button > 0; },

      // Right-click does what the long press does, and has to spend the
      // gesture the same way: the flag onUp reads is what stops the release
      // from counting as a tap as well.
      onContextMenu() {
        this._clearLongPress();
        this._tapSettle();
        this._lpFired = true;
        this.longPress();
      },

      // THE LONG PRESS SHOWS OR HIDES THE HEADER, and does nothing else (the
      // owner, 2026-12-10: "Like full screen mode"). The header belongs to the
      // page, which says so through its toggles contract: the entry keyed
      // 'header', { on, set }, the same one the drawer's Render tab renders.
      // Read here by the narrow scan readPageMenu uses, since detect() runs
      // only when the drawer opens. A page that declares no header toggle
      // gets nothing, not even the buzz.
      longPress() {
        this.closeRadial();
        this.walkChoice = false;
        const t = this._headerToggle();
        if (!t) return false;
        try { if (navigator.vibrate) navigator.vibrate(8); } catch (e) {}
        try { t.set(!t.on); } catch (e) { return false; }
        return true;
      },
      _headerToggle() {
        let found = null;
        this._scanPage((data) => {
          if (found) return;
          const list = Array.isArray(data?.toggles) ? data.toggles : [];
          const t = list.find(x => x && x.key === 'header' && typeof x.set === 'function');
          if (t) found = t;
        });
        return found;
      },

      // WHAT THE PAGE PUTS ON THE RING. The third opt-in contract, beside
      // `actions` (verbs surfaced in the drawer's take grid) and `toggles`
      // (state on the Render tab's bar): `menu`, rows of { label, icon, run }
      // plus an optional `title` and `buttons`, of which the ones carrying
      // place: 'radial' become circles (radialItems).
      //
      // Read here rather than off this.groups, because groups is detect()'s
      // output and detect() only runs when the DRAWER opens; the ring and the
      // long press come first. This scan (_scanPage) is the narrow half of
      // detect's: the x-data elements and one property off each, no
      // highlighting, no script registry, no instance ids. Cheap enough to
      // redo on every gesture, which also keeps it honest on a page whose
      // components mount late.
      //
      // Same aim as detect: inside a readable #gh= toss the subject's rows lead,
      // since the subject is the page the reader is looking at. A #gz= sandbox
      // is opaque and contributes nothing, which is the ordinary silent case
      // rather than an error.
      // The walkthroughs the page in view declares for look links, by name,
      // and the move that starts one there through that window's look kit.
      // Read from the framed page in a readable toss, as Peek and the
      // annotator aim.
      pageWalks: [],
      _subjectWin() {
        if (this.viaToss && this.subjectReached && window.__tossFrame) {
          try { if (window.__tossFrame.contentWindow.document) return window.__tossFrame.contentWindow; } catch (e) {}
        }
        return window;
      },
      _declaredWalks() {
        try {
          const el = this._subjectWin().document.getElementById('look-walkthroughs');
          const all = JSON.parse(el?.textContent || '{}');
          return all && typeof all === 'object' ? all : {};
        } catch (e) { return {}; }
      },
      readPageWalks() {
        const all = this._declaredWalks();
        this.pageWalks = Object.keys(all).filter(k => Array.isArray(all[k]) && all[k].length);
      },
      async startWalk(name) {
        const steps = this._declaredWalks()[name];
        if (!Array.isArray(steps)) return;
        this.open = false;
        const look = await this._lookIn(this._subjectWin());
        if (look?.start) look.start(steps);
        else this.outMsg = 'The look kit could not be loaded into this page';
      },
      // Each mounted component's own data, the subject's first, then the
      // shell's, the launcher's own subtree and an inline subject's skipped
      // on the shell side. A component whose getters throw is passed over.
      _scanPage(fn) {
        const surface = this._subjectSurface();
        const scan = (doc, A, side) => {
          const nodes = [...(doc.matches?.('[x-data]') ? [doc] : []), ...doc.querySelectorAll('[x-data]')];
          nodes.forEach(el => {
            if (side === 'shell' && this.$root.contains(el)) return;
            if (side === 'shell' && surface?.inline && surface.root.contains(el)) return;
            try { fn(el._x_dataStack?.[0] || A.$data(el), side); } catch (err) {}
          });
        };
        if (surface) {
          try {
            const { win, doc } = surface;
            if (win.Alpine) scan(surface.inline ? surface.root : doc, win.Alpine, 'subject');
          } catch (e) {}
        }
        scan(document, Alpine, 'shell');
      },
      // The rows a page places on the ring: `menu` entries carrying
      // place: 'radial'. Rows without it had the long-press menu, which is
      // gone, so they are read and left unshown.
      readPageMenu() {
        const rows = [];
        this._scanPage((data, side) => {
          const list = Array.isArray(data?.menu) ? data.menu : [];
          for (const m of list) if (m && m.label) rows.push({ ...m, side });
        });
        this.pageMenu = rows;
      },

      // Run a contributed row. The menu is already closed by the time this is
      // called (the click handler closes it first), so a row that opens
      // something of its own is not fighting a menu still painting over it.
      // A rejected promise is reported the way a failed action is, rather than
      // reaching the console as an unhandled rejection nobody sees on a phone.
      runMenuRow(m) {
        if (!m || typeof m.run !== 'function') return;
        try {
          const r = m.run();
          if (r && typeof r.catch === 'function') r.catch(e => { this.outError = (e && e.message) || String(e); });
        } catch (e) {
          this.outError = (e && e.message) || String(e);
        }
      },

      // ── The paste row ────────────────────────────────────────────────────
      //
      // Two endings, and which one runs is decided by the DOCUMENT rather than
      // by anything the page declares. A document that can SHOW the stage takes
      // its own paste and stays put; every other one parks the paste and leaves
      // for the app. The test for the first is a mounted component exposing
      // pasteAnywhere, which is the app's own method and is as good as a
      // declaration: a page that can take a paste to a Stage it is rendering
      // has one, and nothing else does. Read off each element's OWN scope for
      // the reason readPageMenu is (Alpine's $data answers the merged stack, so
      // every component nested inside the shell would claim the shell's method).
      _stageHost() {
        for (const el of document.querySelectorAll('[x-data]')) {
          if (this.$root.contains(el)) continue;
          try {
            const data = el._x_dataStack?.[0] || Alpine.$data(el);
            if (data && typeof data.pasteAnywhere === 'function') return data;
          } catch (err) {}
        }
        return null;
      },

      // Warmed when the ring opens, which is the whole reason the Paste circle
      // can work on a page that has never staged anything. Reading the
      // clipboard has to ride the tap's own user activation, so the circle
      // must not await a fetch before it reads; the tap that opens the ring
      // and the tap on the circle are two gestures, and the time between them
      // is free to spend on loading.
      // Both files are small (io.js 8K, this kit under 4K) and neither is the
      // 233K stage component, which is exactly what carrying flavors rather
      // than staged items buys: the deciding half stays on the app.
      _warmPaste() {
        if (!window.gh || typeof window.gh.load !== 'function') return;
        if (!window.io?.pasteItems) this._selfLoad('kits/io.js', () => !!window.io?.pasteItems).catch(() => {});
        if (!window.StageHandoff) this._selfLoad('kits/stage-handoff.js', () => !!window.StageHandoff).catch(() => {});
      },

      // NOTHING IS AWAITED BEFORE THE CLIPBOARD READ. io.pasteItems() is the
      // first thing this touches, so the read rides the tap that asked for it;
      // the kit load happened on the press, and a tap fast enough to beat it
      // is told so rather than failing as a clipboard problem.
      //
      // The report is the other half of running off the app. A toast is
      // invisible here (only the app renders the toast container) and the
      // menu has closed by the time this runs, so a failure opens the drawer on
      // the Render tab, where outError is already the line every take reports
      // on. Success needs no report: the navigation is the feedback.
      pasteToStage() {
        // Nothing here rejects. The row is wired straight to the markup rather
        // than through runMenuRow (which is for contributed rows and carries
        // its own catch), so a rejection would reach nobody as an unhandled
        // one; every ending reports through the drawer instead.
        // The host's method is called SYNCHRONOUSLY, not through a promise
        // chain: it reads the clipboard on the far side and that read has to
        // ride this tap's user activation, so nothing may sit in front of it,
        // a microtask included.
        const host = this._stageHost();
        if (host) {
          try {
            return Promise.resolve(host.pasteAnywhere())
              .catch(e => this._reportInDrawer((e && e.message) || String(e)));
          } catch (e) {
            this._reportInDrawer((e && e.message) || String(e));
            return Promise.resolve();
          }
        }
        if (!window.io?.pasteItems) {
          this._reportInDrawer('the clipboard kit is still loading; tap Paste again');
          return Promise.resolve();
        }
        return window.io.pasteItems().then(async (flavors) => {
          if (!flavors || !flavors.length) throw new Error('Nothing came off the clipboard');
          if (!window.StageHandoff) {
            const ok = await this._selfLoad('kits/stage-handoff.js', () => !!window.StageHandoff);
            if (!ok) throw new Error('the handoff kit is unavailable (kits/stage-handoff.js failed to load)');
          }
          await window.StageHandoff.put(flavors);
          this._go(this.appBase + '?view=stage');
        }).catch((e) => {
          this._reportInDrawer((e && e.message) || String(e));
        });
      },

      // A message with nowhere else to go. The drawer is the fab's own surface
      // and the Render tab is where outError already renders, so opening it is
      // how a menu row reports on a page that has no chrome of its own.
      _reportInDrawer(msg) {
        this.outError = msg;
        this.activeTab = 'render';
        this.open = true;
      },

      // ── The credential ───────────────────────────────────────────────────
      //
      // Read rather than remembered. Two same-origin surfaces can save a token
      // between two paints of this component (the app's own account control is
      // one), and gh-auth announces every such change, so the cost of asking
      // again is one localStorage hit and the cost of not asking is a badge
      // that lies.
      _readToken() { return !!this._savedToken(); },
      // The saved token itself, through gh-auth.js, which owns the read. The
      // FAB mounts after gh-boot's BOOT list, so ghAuth is there; the direct
      // read is the one fallback, for a host that loads the FAB without it.
      _savedToken() {
        try { return window.ghAuth ? window.ghAuth.resolve() : (localStorage.getItem('ghToken') || ''); } catch (e) { return ''; }
      },

      // Where "Get token" goes: the gesture router, carrying a label rather
      // than a shortcut name. Naming the router is what makes the device side
      // a one-line change instead of a second install, and an unknown label
      // there falls back to the back-tap menu rather than to silence.
      get tokenUrl() { return runShortcut(GESTURE_ROUTER, TOKEN_LABEL); },

      // Where "Test the bridge" goes. Everything the sender can decide, the
      // sender decides, so the payload carries the one fact the log has no
      // other way to learn: which browsing context tapped it. navigator
      // .standalone is the iOS answer and the display-mode query is everyone
      // else's; either one is enough, so both are asked and the first that
      // says standalone wins.
      get bridgeUrl() {
        let mode = 'browser';
        try {
          if (window.navigator.standalone) mode = 'standalone';
          else if (window.matchMedia('(display-mode: standalone)').matches) mode = 'standalone';
        } catch (e) {}
        // standalone/browser does not separate a phone from a laptop, and the
        // two fail for different reasons: a desktop browser may have no handler
        // at all. maxTouchPoints is the coarse answer that iPadOS does not lie
        // about, unlike the user-agent string.
        let plat = 'desktop';
        try { if ((navigator.maxTouchPoints || 0) > 1) plat = 'touch'; } catch (e) {}
        return runShortcut('Log-Repo', JSON.stringify({
          op: 'web-fab', name: 'bridge', mode, plat,
          page: location.pathname.split('/').pop() || 'index.html'
        }));
      },

      // ── Handing a custom scheme to the system ───────────────────────────
      //
      // The anchor's own href does the work; this only WATCHES, because a scheme nothing is registered for fails in
      // total silence. There is no error event, no rejected promise and no
      // change to the page: a desktop browser with no Shortcuts app and a tap
      // that was never made are indistinguishable from script. That silence is
      // what sent the first report back as "it did not work on desktop" with
      // nothing to say whether the link was wrong or the platform was.
      //
      // WHAT IS OBSERVABLE IS LEAVING. A handoff the system takes backgrounds
      // this document, which fires visibilitychange or pagehide first. So arm
      // both, wait, and if the document is still here and still visible, say
      // so and show the exact URL that was tried. A reader who can see the
      // string can test it somewhere that does have a handler.
      //
      // IT REPORTS A CONDITION, NOT A VERDICT, and the difference is not
      // pedantry. A modal "Open in Shortcuts?" prompt leaves the page visible
      // while it is up, so a wait that expires under one would call a working
      // link broken. The elapsed check covers the other direction: a timer
      // that comes back far later than it was set for was throttled, which
      // only happens to a document that went away, so that reads as leaving.
      runShortcutRow(ev, url) {
        if (!url) return;
        // A Get token tap is the one whose answer comes back on the clipboard,
        // so the return trip is part of the row rather than a second gesture
        // the reader has to remember to make.
        if (url === this.tokenUrl) this._awaitingToken = true;
        let left = false;
        const mark = () => { left = true; };
        const onVis = () => { if (document.visibilityState === 'hidden') mark(); };
        window.addEventListener('pagehide', mark);
        document.addEventListener('visibilitychange', onVis);
        const at = Date.now();
        setTimeout(() => {
          window.removeEventListener('pagehide', mark);
          document.removeEventListener('visibilitychange', onVis);
          if (left || document.visibilityState === 'hidden') return;
          if (Date.now() - at > 4000) return;
          this._reportInDrawer(
            'This page never went away, so nothing here took the link. That is '
            + 'what a browser with no Shortcuts app does, and also what a blocked '
            + 'hand-off looks like; only a device with the app tells them apart. '
            + 'Tried: ' + url);
        }, 2000);
      },

      // Raising the card, from the no-token badge or from the way back. _warmPaste
      // loads the clipboard kit now so the button inside has something to call
      // without awaiting on the tap that presses it, which is the rule
      // pasteToStage carries: iOS spends a tap's user activation on the first
      // await, and a clipboard read that arrives after one is refused.
      openTokenCard() {
        this.tokenMsg = '';
        this.tokenDraft = '';
        this._warmPaste();
        this.tokenCard = true;
      },

      // The clipboard button. It FILLS the field rather than saving, so what
      // arrived is visible before it is committed: a read that returns the
      // wrong thing is the case worth seeing, and saving it silently would
      // spend the trip and fail later as a 401 on some unrelated request.
      pasteIntoToken() {
        this.tokenMsg = '';
        if (!window.io || !window.io.pasteItems) {
          this.tokenMsg = 'the clipboard kit is still loading; paste into the field instead';
          return Promise.resolve();
        }
        return window.io.pasteItems().then((flavors) => {
          const t = this._tokenFromFlavors(flavors);
          if (t) { this.tokenDraft = t; return; }
          this.tokenMsg = this._noTokenOnClipboard(flavors);
        }).catch((e) => {
          // A refused read is the ordinary case on iOS, not a fault: the field
          // is still there and the platform's own Paste still fills it.
          this.tokenMsg = 'Could not read the clipboard ('
            + ((e && e.message) || String(e)) + '). Paste into the field instead.';
        });
      },

      // Saving is where the shape is checked, whichever route filled the field.
      // gh-auth owns the write and the announcement; the reload is what
      // repo.js's own account control does, and for the same reason: a token
      // is an account boundary and half a page painted without one is not
      // worth reconciling.
      saveTokenDraft() {
        const t = String(this.tokenDraft || '').trim();
        if (!t) { this.tokenMsg = 'Nothing in the field yet'; return; }
        if (!this._looksLikeToken(t)) {
          this.tokenMsg = 'That is ' + t.length + ' characters and does not look like a '
            + 'GitHub token (ghp_, github_pat_, or 40 hex characters)';
          return;
        }
        window.ghAuth.save(t);
        this.tokenDraft = '';
        this.tokenCard = false;
        location.reload();
      },

      // GitHub's own prefixes, plus the 40-hex classic token. Refusing what
      // does not match is the point: a wrong string saved here fails later as
      // a 401 on some unrelated read, which is the silent failure this whole
      // section exists to end. The rule lives with the credential, in gh-auth,
      // where the app's This browser view reads it too.
      _looksLikeToken(t) {
        return !!window.ghAuth?.looksLikeToken?.(t);
      },

      // A GitHub token is one word, and the clipboard usually offers the same
      // string more than once: a copy from a web page arrives as text/plain and
      // text/html, and the second is the token wrapped in tags. So this takes
      // the first flavor that IS a token rather than the first flavor, asking
      // the same question saveTokenDraft asks, from the one place that answers
      // it. Two copies of that test would be two answers to give a reader.
      _tokenFromFlavors(flavors) {
        for (const f of (flavors || [])) {
          if (!f || f.kind !== 'text') continue;
          const t = String(f.text || '').trim();
          if (this._looksLikeToken(t)) return t;
        }
        return '';
      },

      // Say what WAS there, since "nothing looks like a token" on its own
      // cannot tell an empty clipboard from a token with a newline on it.
      _noTokenOnClipboard(flavors) {
        const texts = (flavors || []).filter(f => f && f.kind === 'text');
        if (!texts.length) return 'Nothing on the clipboard to read';
        const longest = texts.reduce((n, f) => Math.max(n, String(f.text || '').trim().length), 0);
        return 'Nothing on the clipboard looks like a GitHub token ('
          + texts.length + ' text flavor' + (texts.length === 1 ? '' : 's')
          + ', longest ' + longest + ' characters)';
      },

      // The menu's third built-in row. One fixed address, the deployed app at
      // the default branch, which is what "home" has to mean here: every other
      // way back out of a view is relative to the view (the ref bar re-renders
      // THIS page elsewhere, returnToLive drops a ?use= pin), and none of them
      // reaches the app from a page that was never part of it.
      //
      // Read off appBase rather than written out again, so a page that
      // re-points the app (data-app-base) re-points its way home too.
      // No _handOffDrawer: the drawer describes the view being left, and there
      // is nothing on the far side for it to say.
      get homeUrl() { return this.appBase; },
      goHome() { this._go(this.homeUrl); },
      // THE TRAFFIC PAGE's view and the two kits it reads: traffic.js for the
      // arithmetic and traffic-log.js for the browser's stores. The app's
      // pre-build has all three; elsewhere they load the first time the page
      // opens. Loading traffic-log.js starts nothing (its header).
      // THE FLOOR TABS IN FILES OF THEIR OWN (FLOOR_PARTS): which have
      // loaded, which could not, and the handles the mounted ones gave.
      floorPartReady: {}, floorPartError: {}, floorParts: {},
      async _floorPartLoad(key) {
        const p = FLOOR_PARTS[key];
        if (!p || this.floorPartReady[key]) return;
        const ok = () => !!(window.__floorParts && window.__floorParts[key]);
        if (!ok() && window.gh?.load) {
          this._floorPartBusy = this._floorPartBusy || {};
          if (this._floorPartBusy[key]) return;
          this._floorPartBusy[key] = true;
          try { await this._selfLoad(p.file, ok); } finally { this._floorPartBusy[key] = false; }
        }
        if (ok()) { this.floorPartReady[key] = true; this.floorPartError[key] = ''; }
        else this.floorPartError[key] = 'This tab could not be loaded on this page.';
      },
      // A mounted FLOOR_PARTS component's handle (FLOOR_PARTS' comment).
      floorPartHandle(key, h) { this.floorParts[key] = h; },
      async _floorTrafficLoad() {
        const ready = () => !!(window.Traffic && window.TrafficLog && window.__trafficViewRegistered);
        if (ready()) { this.floorTrafficReady = true; return; }
        if (this._floorTrafficLoading) return;
        this._floorTrafficLoading = true;
        this.floorTrafficError = '';
        try {
          if (window.gh?.load) {
            if (!window.Traffic) await this._selfLoad('kits/traffic.js', () => !!window.Traffic);
            if (!window.TrafficLog) await this._selfLoad('kits/traffic-log.js', () => !!window.TrafficLog);
            if (!window.BrowserPerf) await this._selfLoad('kits/browser-perf.js', () => !!window.BrowserPerf).catch(() => {});
            if (!window.__trafficViewRegistered) await this._selfLoad('alpineComponents/traffic-view.js', () => !!window.__trafficViewRegistered);
          }
        } finally { this._floorTrafficLoading = false; }
        this.floorTrafficReady = ready();
        if (!this.floorTrafficReady) this.floorTrafficError = 'The Traffic view could not be loaded on this page.';
      },
      _routeLabel(k) { return window.__app?.routeLabel ? window.__app.routeLabel(k) : (k || ''); },
      // THE PAGE PILL's face (floorPageIdent). Read again after a tap, a key,
      // a history move or the panel opening (_pageIdentWatch), since an app
      // view's tab is in its markup, not in state. The route's name comes from
      // docs/app-routes.csv once the shell has joined it, and before that from
      // the header's own nav label, then the key.
      pageIdent: floorPageIdent(),
      _pageIdentRead() {
        const a = window.__app;
        const hosted = this._pageIdentHosted(a);
        if (hosted) {
          const next = floorPageIdent({ hosted });
          const was = this.pageIdent;
          if (next.full !== was.full || next.short !== was.short || next.tip !== was.tip || next.img !== was.img || next.icon !== was.icon) this.pageIdent = next;
          return;
        }
        let route = '', tab = '';
        if (a && a.view && !this.viaToss) {
          const k = a.view;
          route = this._routeLabel(k);
          if (!route || route === k) {
            let nav = null;
            try { nav = (a.estateNav || []).find(n => n.view === k); } catch (e) {}
            route = nav?.label || (k.charAt(0).toUpperCase() + k.slice(1));
          }
          try {
            const strip = a.tabStrips?.(document)?.[0];
            const on = strip && [...strip.querySelectorAll('[role="tab"]')].find(t => t.getAttribute('aria-selected') === 'true');
            tab = on && a.tabLabel ? a.tabLabel(on) : '';
          } catch (e) {}
        }
        // A page the fab could not place in a repo (served off GitHub Pages,
        // as on a local preview) is still named by the file its address serves.
        let path = this.path;
        if (!path && !this.viaToss) { try { path = location.pathname; } catch (e) {} }
        const next = floorPageIdent({ route, tab, viaToss: this.viaToss, repo: this.repo, path });
        if (next.full !== this.pageIdent.full || next.short !== this.pageIdent.short || this.pageIdent.img || this.pageIdent.icon) this.pageIdent = next;
      },
      // The app view hosting another page (?app=): its label, the file, its
      // mark and its route. The route is what the shell keeps in its own
      // fragment for the framed page (onSubjectRoute, goAppView), less the
      // shell's and a walkthrough's keys; before the first stamp, the view's
      // query, where a cold ?app=…&view=… link puts it.
      _pageIdentHosted(a) {
        const v = a && a.view === 'app' ? a.appView : null;
        if (!v) return null;
        const drop = [].concat(a.SHELL_FRAGMENT_KEYS || [], a.LOOK_FRAGMENT_KEYS || []);
        let route = '';
        try {
          route = String(location.hash || '').replace(/^#/, '').split('&')
            .filter(seg => seg && !drop.includes(seg.split('=')[0])).join('&');
        } catch (e) {}
        if (!route) route = String(v.query || '').replace(/^\?/, '');
        let img = '';
        try { img = (window.__tossSubjectMark && window.__tossSubjectMark.icon) || ''; } catch (e) {}
        const file = v.repo && v.path ? v.repo + (v.ref ? '@' + v.ref : '') + ':' + v.path : (v.path || '');
        return { label: v.label || '', file, route, img, icon: v.icon || '' };
      },
      _pageIdentWatch() {
        if (this._pageIdentListener) return;
        this._pageIdentListener = () => {
          clearTimeout(this._pageIdentT);
          this._pageIdentT = setTimeout(() => this._pageIdentRead(), 120);
        };
        document.addEventListener('click', this._pageIdentListener, true);
        document.addEventListener('keyup', this._pageIdentListener, true);
        window.addEventListener('popstate', this._pageIdentListener);
        // A hosted app moves inside its frame, where a tap or key never
        // reaches this document: its route writes and its mark arrive as the
        // renderer's announcements, and a typed fragment as hashchange.
        window.addEventListener('hashchange', this._pageIdentListener);
        window.addEventListener('toss-subject-route', this._pageIdentListener);
        window.addEventListener('toss-subject-mark', this._pageIdentListener);
        this.$watch('repo', this._pageIdentListener);
        this.$watch('path', this._pageIdentListener);
        this._pageIdentRead();
        setTimeout(() => this._pageIdentRead(), 1500);
      },
      // The window the Traffic page reads: in a readable toss the tossed
      // page's, as the sidebar's Traffic tab reads it; else this one.
      _floorTrafficSource() {
        if (this.viaToss) { try { const sub = window.__tossFrame?.contentWindow; if (sub && sub.__traffic) return sub; } catch (e) {} }
        return window;
      },
      _syncBridgeUrl() {
        const raw = document.documentElement.getAttribute('data-wt-bridge-url')
          || window.__app?.bridgeUrl
          || (() => { try { return localStorage.getItem('wt_bridge_url') || ''; } catch { return ''; } })();
        const trimmed = String(raw || '').trim();
        let norm = '';
        if (trimmed) {
          try {
            const u = new URL(trimmed);
            const isLocal = u.hostname === '127.0.0.1' || u.hostname === 'localhost';
            if (u.protocol === 'https:' || (u.protocol === 'http:' && isLocal)) {
              norm = u.origin + (u.pathname === '/' ? '/' : u.pathname);
            }
          } catch {}
        }
        this.dockBridgeUrl = norm;
      },
      dockMark(key) {
        if (key === 'bridge') {
          return '<svg viewBox="0 0 24 24" fill="#0f766e" class="size-5 shrink-0 block" aria-hidden="true"><path d="M5 3.5 H19 A2.5 2.5 0 0 1 21.5 6 V19.5 A1 1 0 0 1 20.5 20.5 H17 V13.5 A5 5 0 0 0 7 13.5 V20.5 H3.5 A1 1 0 0 1 2.5 19.5 V6 A2.5 2.5 0 0 1 5 3.5 Z"/></svg>';
        }
        if (key === 'antigravity') {
          return '<svg viewBox="0 0 24 24" class="size-5 shrink-0 block" aria-hidden="true"><defs><clipPath id="fab-ag-clip"><path d="M12 2.2C14.5 2.2 15.9 5.3 17.1 10.6C18.1 15.1 19.6 18.2 21.2 20.0C21.9 20.8 21.3 21.8 20.2 21.8C18.6 21.8 17.1 20.3 15.7 17.7C14.6 15.6 13.5 13.8 12 13.8C10.5 13.8 9.4 15.6 8.3 17.7C6.9 20.3 5.4 21.8 3.8 21.8C2.7 21.8 2.1 20.8 2.8 20.0C4.4 18.2 5.9 15.1 6.9 10.6C8.1 5.3 9.5 2.2 12 2.2Z"/></clipPath><linearGradient id="fab-ag-blue" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#3b82f6"/><stop offset="100%" stop-color="#1d75ff"/></linearGradient><radialGradient id="fab-ag-green" cx="28%" cy="34%" r="45%"><stop offset="0%" stop-color="#57c84d"/><stop offset="55%" stop-color="#34a853" stop-opacity=".85"/><stop offset="100%" stop-color="#34a853" stop-opacity="0"/></radialGradient><radialGradient id="fab-ag-red" cx="70%" cy="30%" r="44%"><stop offset="0%" stop-color="#ee4b3f"/><stop offset="55%" stop-color="#ea4335" stop-opacity=".85"/><stop offset="100%" stop-color="#ea4335" stop-opacity="0"/></radialGradient><radialGradient id="fab-ag-gold" cx="47%" cy="13%" r="32%"><stop offset="0%" stop-color="#ffbe0b"/><stop offset="55%" stop-color="#f59e0b" stop-opacity=".85"/><stop offset="100%" stop-color="#f59e0b" stop-opacity="0"/></radialGradient></defs><g clip-path="url(#fab-ag-clip)"><rect width="24" height="24" fill="url(#fab-ag-blue)"/><rect width="24" height="24" fill="url(#fab-ag-green)"/><rect width="24" height="24" fill="url(#fab-ag-red)"/><rect width="24" height="24" fill="url(#fab-ag-gold)"/></g></svg>';
        }
        return window.assistantMark?.svg?.(key, { cls: 'size-5 shrink-0 block' }) || '';
      },

      // ── THE RADIAL: what a tap opens ─────────────────────────────────────
      //
      // A tap on the launcher used to open the sidebar outright. Since
      // 2026-12-06 it opens a ring of small circles round the disc instead,
      // each a place the launcher can take the reader, at the owner's ask:
      // "an array of little circles coming up around it for options". The
      // directions follow the owner's sketch, so the
      // circles open into the quarter above and to the left of the disc, the
      // way into the page from its corner: the floor panel at the bottom
      // end, Paste and Note between, and the arrow pad at the top end (owner,
      // 2026-12-08 20:42Z), evenly spaced (owner, 2026-12-07: "focused top
      // and left", so the launcher can sit farther into the corner). 
      // A DOUBLE TAP opens the sidebar ("2 quick taps I can learn"; the
      // owner, 2026-12-09: "Double click or double tap would bring up side
      // bar"): a second tap on the disc within DOUBLE_TAP_MS of the first,
      // which waits that long before it raises the ring (tap, below). A later
      // tap on the disc, a tap anywhere else, or Escape puts the ring away.
      //
      // THE DOINK IS RETIRED (the owner, 2026-12-09, inquiry
      // floor-footer-xquzyv). A drag into a band along the bottom or right
      // edge toggled the floor panel or the sidebar; the floor panel's header
      // now stands as the app's footer and opens the panel on a tap, and the
      // double tap reaches the sidebar, so a drag only moves the launcher,
      // tucks it in the bottom-right corner or raises the pad in the
      // bottom-left one.
      //
      // THE RING HOLDS FOUR since 2026-12-07, when the owner trimmed it:
      // "Don't need the hide option, don't need the open side bar option,
      // don't need the docking options (either of them). Keep the others."
      // The sidebar is the second tap, hiding is a drag into the corner, and
      // docking left the launcher altogether on 2026-12-08: a view docks by a
      // drag onto the app's dock zones, or by its ?dock= address.
      //
      // THE FLOOR PANEL'S CIRCLE IS A SWITCH: it opens the panel on the view
      // shown last (openPanel, New when none) and puts an open panel away, and
      // shows pressed while the panel is up. The probe left the ring on
      // 2026-12-08 and stays on the panel's footer (FLOOR_TOOLS).
      //
      // A PAGE MAY ADD CIRCLES. A contributed menu row carrying
      // `place: 'radial'` joins the ring, one circle per button where it has
      // buttons (a verb's variants, such as beside and below), else one for
      // the row. They continue the ring below the floor panel's circle, after
      // the walkthrough circle where the page declares walkthroughs.
      //
      // THE LAUNCHER STEPS IN TO MAKE ROOM where it has to. At its home
      // (HOME, 24px off the corner) the ring fits as it stands; a disc
      // dragged nearer an edge has no room on that side, so opening the ring
      // there slides the disc in until every circle fits the window, the way raising the
      // arrow pad does (padNudge), and closing the ring slides it back unless
      // a drag has moved it since.
      radial: false,
      radialBloom: false,
      _radialAt: 0,
      _radialFrom: null,
      // THE RING'S SIZE (owner, 2026-12-07: "the one with the circles", a
      // ring of smaller circles, closer and spread wider). A circle is 30px
      // (RADIAL_HALF 15) on a radius of 56. The four built-in circles spread
      // evenly from 180-t to 270+t degrees, where t = asin((28 - 15) / 56):
      // the disc's half less a circle's half, over the radius. That puts the
      // first circle (the floor panel's) flush with the disc's bottom and the
      // pad's flush with its right, so the ring reads as one piece with the
      // disc. The ring's four, in order from the bottom end, follow the owner
      // (2026-12-08 20:42Z): "one for the floor panel, one for notes, one for
      // the control pad, one for paste. I think paste and notes could be the
      // center two. Floor panel would be bottom and control pad would be top.
      // We have Probe but we'd remove that one." An earlier reading the same
      // day had taken the floor panel and Peek off the ring; Peek stays on
      // the panel's footer, beside the probe.
      RADIAL_R: 56,
      RADIAL_HALF: 15,
      get radialArc() {
        const t = Math.asin((28 - this.RADIAL_HALF) / this.RADIAL_R) * 180 / Math.PI;
        const from = 180 - t, step = (90 + 2 * t) / 3;
        return { from, step };
      },
      // THE LAUNCHER'S HOME, px in from the right and bottom edges, the
      // wrapper's right-[24px] and the default of its --fab-bottom. It was 62
      // from 2026-12-06, so a ring that reached right and down fit round the
      // disc at home; since 2026-12-07 the ring opens up and to the left, so
      // the disc is back at 24, where it stood before (owner: "move the fab
      // back a little more into the corner"). The ring reaches 77px from the
      // disc's centre (RADIAL_R 56, a circle's half 15, a 6px gap), all of it
      // into the page but the 13px by which the end circles meet the disc's
      // own edges. The slide (radialFit) stays for a disc dragged against the
      // top or left of the window.
      HOME: 24,
      _radialBuiltin() {
        return [
          { key: 'floor', label: this.bottom ? 'Put the floor panel away' : 'Floor panel', icon: 'ph-square-half-bottom', deg: this.radialArc.from,
            pressed: !!this.bottom, run: () => this.bottom ? this.closeFloor() : this.openPanel() },
          { key: 'paste', label: 'Paste to the Stage', icon: 'ph-clipboard-text', deg: this.radialArc.from + this.radialArc.step, run: () => this.pasteToStage() },
          { key: 'note', label: 'Write a page note', icon: 'ph-note-pencil', deg: this.radialArc.from + 2 * this.radialArc.step,
            pressed: this.bottom === 'notes', run: () => this.openNotes() },
          { key: 'pad', label: this.padOn ? 'Arrow pad off' : 'Arrow pad', icon: 'ph-arrows-out-cardinal', deg: this.radialArc.from + 3 * this.radialArc.step,
            pressed: this.padOn, run: () => this.padOn ? this.lowerPad() : this.raisePad() },
        ];
      },
      get radialItems() {
        const out = this._radialBuiltin();
        const extra = [];
        // THE WALKTHROUGH CIRCLE, only where the page declares walkthroughs:
        // one starts at once, several open a choice (runWalkCircle).
        if (this.pageWalks.length) extra.push({
          label: this.pageWalks.length > 1 ? 'Walkthroughs' : 'Walkthrough: ' + this.pageWalks[0],
          icon: 'ph-footprints', key: 'walk', run: () => this.runWalkCircle(),
        });
        for (const m of this.pageMenu) {
          if (m.place !== 'radial') continue;
          extra.push(...(m.buttons && m.buttons.length ? m.buttons : [m]));
        }
        // The page's circles continue the ring below the first circle's, at the
        // ring's own step.
        extra.forEach((b, i) => out.push({
          key: b.key || 'page:' + b.label, label: b.title || b.label, icon: b.icon || 'ph-dot-outline',
          deg: this.radialArc.from - this.radialArc.step * (i + 1), pressed: !!b.pressed,
          ...(b.key === 'walk' ? { run: b.run } : { row: b }),
        }));
        return out.map(r => ({ ...r, ...radialOffset(r.deg, this.RADIAL_R) }));
      },
      radialStyle(r) {
        const k = this.radialBloom ? 1 : 0.3;
        return `transform:translate(${Math.round(r.dx * k)}px,${Math.round(r.dy * k)}px) scale(${this.radialBloom ? 1 : 0.5});opacity:${this.radialBloom ? 1 : 0}`;
      },
      openRadial() {
        this._radialHeld = null;
        this.walkChoice = false;
        this.readPageMenu();
        this.readPageWalks();
        // The Paste circle reads the clipboard on its own tap, so the two
        // small kits it needs load now, while the ring blooms.
        this._warmPaste();
        this.probeArmed = this.probeOn;
        this.radial = true;
        this.radialBloom = false;
        this._radialAt = Date.now();
        this._radialFrom = null;
        if (!this.docked && !this.tuckNow) {
          const r = this._wrapRect();
          const fit = r && r.width ? radialFit(r, this.radialItems, window.innerWidth, window.innerHeight) : { dx: 0, dy: 0 };
          if (fit.dx || fit.dy) {
            this._radialFrom = { x: this.x, y: this.y, to: { x: this.x + fit.dx, y: this.y + fit.dy } };
            this._slide(this.x + fit.dx, this.y + fit.dy);
          }
        }
        // THE BLOOM starts as soon as the ring is drawn: once Alpine has shown
        // it, reading a layout value makes the browser settle the circles at
        // their start (scale 0.3 at the disc), so setting radialBloom then
        // runs the transition. Until 2026-12-08 it waited two animation
        // frames and ran for 200ms; the owner asked for it "just a touch
        // quicker", so it starts a frame or two sooner and runs 130ms.
        this.$nextTick(() => {
          if (!this.radial) return;
          void this.$root.querySelector('[data-fab-radial]')?.offsetWidth;
          this.radialBloom = true;
        });
        try { if (navigator.vibrate) navigator.vibrate(6); } catch (e) {}
      },
      // `back` false leaves the launcher where it stands: a drag that began
      // on the ring's launcher owns its place from then on.
      closeRadial(back = true) {
        if (!this.radial) return;
        this.radial = false;
        this.radialBloom = false;
        const f = this._radialFrom;
        this._radialFrom = null;
        if (back && f && this.x === f.to.x && this.y === f.to.y) this._slide(f.x, f.y);
      },
      // THE RING RECEDES FOR A LINK DRAG (the owner, 2026-12-08 20:50Z): "if
      // it has the circle of icons out, but we then drag something over the
      // page, and so the fab runs center, the circle of icons should recede
      // so they don't interfere with the drop options. They can come back I
      // suppose when the fab goes back to the corner." At the drag's start
      // the ring folds in by its own close, the launcher left where it stands
      // so the glide to the centre starts from there. When the drag ends, the
      // ring comes back once the launcher has glided home (RADIAL_RETURN_MS,
      // past _glideDrop's 320), unless the reader opened or closed something
      // meanwhile or the drop opened something: a drop on one of the
      // launcher's targets (dropAim set as the drag ended, the only place
      // the app takes a link), the reception card, a surface, or another
      // address. A ring that stays away slides the
      // launcher back from where the ring had stepped it in.
      _radialHeld: null,
      RADIAL_RETURN_MS: 360,
      _radialRecede() {
        if (!this.radial) return;
        const from = this._radialFrom;
        this.closeRadial(false);
        this._radialHeld = { from, bottom: this.bottom, open: this.open, href: location.href };
      },
      _radialReturn(dropped = false) {
        const held = this._radialHeld;
        if (!held) return;
        if (dropped) held.dropped = true;
        clearTimeout(this._radialReturnT);
        this._radialReturnT = setTimeout(() => {
          if (this._radialHeld !== held) return;
          this._radialHeld = null;
          const quiet = !held.dropped && !this.linkDrop && !this.radial && !this.dropCard && !this.walkChoice
            && this.bottom === held.bottom && this.open === held.open && location.href === held.href;
          if (quiet) {
            this.openRadial();
            if (held.from && !this._radialFrom) this._radialFrom = held.from;
          } else if (held.from && this.x === held.from.to.x && this.y === held.from.to.y) this._slide(held.from.x, held.from.y);
        }, this.RADIAL_RETURN_MS);
      },
      // The click that ends the tap which opened the ring lands outside it,
      // as the walkthrough choice's does; it is not a dismissal.
      radialOutside() {
        if (Date.now() - this._radialAt < 400) return;
        this.closeRadial();
      },
      runRadial(r) {
        // Close first and slide back, so a circle that moves the launcher
        // itself (Hide, the pad) starts from where the reader left it.
        this.closeRadial();
        if (r.row) return this.runMenuRow(r.row);
        r.run();
      },
      runWalkCircle() {
        if (this.pageWalks.length === 1) return this.startWalk(this.pageWalks[0]);
        if (!this.pageWalks.length) return;
        this.walkChoice = true;
        this._walkChoiceAt = Date.now();
      },
      walkChoiceOutside() {
        if (Date.now() - this._walkChoiceAt < 400) return;
        this.walkChoice = false;
      },
      _slide(x, y) {
        this.padNudge = true;
        this.x = x; this.y = y;
        clearTimeout(this._slideT);
        this._slideT = setTimeout(() => { this.padNudge = false; }, 250);
      },

      // THE TAP, from a pointer or from the keyboard (Enter or Space on the
      // focused disc).
      //
      // TWO QUICK TAPS OPEN THE DRAWER, whatever else is up (the owner,
      // 2026-12-10: "a simpler rule of quick taps open it regardless of other
      // patterns"). A tap that lands within DOUBLE_TAP_MS of the one before
      // it is the second of a pair, read off the time of the last tap alone
      // and not off the ring, the floor panel or the drawer. It puts away
      // what the first tap opened (the ring, the walkthrough choice) and
      // opens the drawer, or leaves it open. A third quick tap starts a new
      // pair rather than closing the drawer at once.
      //
      // A SINGLE TAP keeps its meanings, in this order: with the arrow pad up
      // it takes the pad off; with a passage held it takes the passage; an
      // open drawer or floor panel closes; an open ring or walkthrough choice
      // is put away; otherwise the ring opens.
      //
      // THE TWO MEANINGS A SECOND TAP WOULD UNDO WAIT FOR IT (the owner,
      // 2026-12-10: "it is a little janky that it comes out when I want to
      // double click to bring out the sidebar"). Opening the ring and closing
      // the drawer are the single taps whose effect the pair reverses: the
      // ring bloomed and folded, or the drawer slid shut and out again. Those
      // two wait DOUBLE_TAP_MS for a second tap (_tapPend), and the disc keeps
      // its pressed look while they wait (tapWait), so the pause reads as the
      // tap still landing. The other meanings run at once, because the pair
      // does not reverse them: the pad stays down, the floor panel stays shut
      // and the ring stays away under an open drawer, and a held passage
      // opens the drawer the pair asks for anyway (and is read now, while the
      // selection still exists).
      //
      // A PRESS THAT STARTS INSIDE THE WAIT HOLDS IT (onDown pauses the
      // timer), because the release decides: taps measured on the owner's
      // phone ran 59 to 732ms from press to release, so a second tap begun in
      // time can end after the window. That press released as a tap is the
      // second of the pair; turned into a drag or a long press it ends the
      // wait (_tapSettle), a waiting close then running and a waiting ring
      // dropped, as the ring of old was folded by the drag.
      //
      // The keyboard does not wait (tapKey): Enter or Space opens the ring at
      // once, and two presses inside the window are still the pair.
      _tapAt: 0,
      _tapPend: null,
      tapWait: false,
      tap(held, now = Date.now(), immediate = false) {
        const second = !!this._tapPend?.held || (this._tapAt && now - this._tapAt <= this.DOUBLE_TAP_MS);
        this._tapAt = second ? 0 : now;
        if (second) { this.openDrawer(); return; }
        this._tapSettle(true);
        this.walkChoice = false;
        if (this.padOn) { this.lowerPad(); return; }
        if (held && !this.open) { this.closeRadial(); this.noteSelection(held); return; }
        if (this.open) { this.closeRadial(); this._tapDefer('close', immediate); return; }
        if (this.bottom) { this.closeRadial(); this.closeFloor(); return; }
        if (this.radial) { this.closeRadial(); return; }
        this._tapDefer('ring', immediate);
      },
      _tapRun(kind) {
        if (kind === 'close') { if (this.open) this.toggle(); }
        else this.openRadial();
      },
      _tapDefer(kind, immediate) {
        if (immediate) return this._tapRun(kind);
        // The wait is matched by its id: Alpine hands back a proxy of the
        // stored object, so an identity test against `p` would never hold.
        const p = { kind, held: false, t: null, id: (this._tapSeq = (this._tapSeq || 0) + 1) };
        p.t = setTimeout(() => {
          if (this._tapPend?.id !== p.id) return;
          this._tapPend = null;
          this.tapWait = false;
          this._tapRun(kind);
        }, this.DOUBLE_TAP_MS);
        this._tapPend = p;
        this.tapWait = true;
      },
      // Ends a wait without a second tap. `run` true runs whatever waits (a
      // later single tap, so the first tap's meaning is not lost); false
      // runs a waiting close and drops a waiting ring (a drag or long press).
      _tapSettle(run = false) {
        const p = this._tapPend;
        if (!p) return;
        clearTimeout(p.t);
        this._tapPend = null;
        this.tapWait = false;
        if (run || p.kind === 'close') this._tapRun(p.kind);
      },
      openDrawer() {
        const p = this._tapPend;
        if (p) { clearTimeout(p.t); this._tapPend = null; this.tapWait = false; }
        this.closeRadial();
        this.walkChoice = false;
        if (!this.open) this.toggle();
      },
      DOUBLE_TAP_MS: 500,
      tapKey() { this.tap(null, Date.now(), true); },

      onMove(e) {
        if (!this.down) return;
        const nx = e.clientX - this.sx;
        const ny = e.clientY - this.sy;
        if (!this.dragged && Math.hypot(nx - this.x, ny - this.y) > 4) {
          this.dragged = true; this._clearLongPress(); this._tapSettle();
          if (this._fromDock && this.docked) this.dockDrag = true;
          this.closeRadial(false);
        }
        const L = this._dragLimits();
        this.x = Math.min(L.x[1], Math.max(L.x[0], nx));
        this.y = Math.min(L.y[1], Math.max(L.y[0], ny));
        // Both limits on one side meet in a corner: the bottom-right one
        // tucks the launcher, the bottom-left one turns it into the pad.
        // Neither does anything while the pad is up.
        const low = this.dragged && !this.padOn && !this.dockDrag && ny >= L.y[1];
        const aim = low && nx >= L.x[1];
        const pad = low && nx <= L.x[0];
        if ((aim && !this.tuckAim) || (pad && !this.padAim)) { try { if (navigator.vibrate) navigator.vibrate(8); } catch (err) {} }
        this.tuckAim = aim;
        this.padAim = pad;
      },

      onUp(e) {
        // The release of a secondary press, which onDown never armed. It is
        // dropped here rather than allowed to fall through, because on a
        // platform that raises the context menu on the RELEASE this event
        // arrives before onContextMenu has set the flag below.
        if (this._secondary(e)) { this.down = false; this.dragged = false; return; }
        const wasDragged = this.dragged;
        const wasLong = this._lpFired;
        const aimed = this.tuckAim && e?.type !== 'pointercancel';
        const padAimed = this.padAim && e?.type !== 'pointercancel';
        this.tuckAim = false;
        this.padAim = false;
        this._clearLongPress();
        this._lpFired = false;
        this.down = false;
        this.dragged = false;
        const held = this._tapSel;
        this._tapSel = null;
        this._fromDock = false;
        if (this.dockDrag) {
          // Measured before dockDrag drops, which puts it back in the slot.
          const r = this._wrapRect();
          this.dockDrag = false;
          const s = this.lookSlot;
          if (wasDragged && s) {
            if (r && Math.hypot(r.left - s.left, r.top - s.top) > 48) {
              // Out of the slot: the walkthrough ends and the launcher stays,
              // the dock shrinking into it where it was dropped.
              this._preDock = null;
              this.lookSlot = null;
              this._endWalk();
              return;
            }
            this._flipFrom(r);
            return;
          }
        }
        if (wasDragged && aimed && this._dragFrom) {
          this.x = this._dragFrom.x; this.y = this._dragFrom.y;
          this.hide();
          return;
        }
        // The pad is the launcher, so it stays in the corner it was dropped in.
        if (wasDragged && padAimed) { this.raisePad('left'); return; }
        if (wasDragged || wasLong) return;
        this.tap(held);
      },

      // CRASH BREADCRUMB. A web-process crash is not a JS exception: no handler
      // runs, nothing on the page can report it, and the tab is replaced by
      // Safari's "A problem repeatedly occurred". The only channel that outlives
      // the process is storage, so each stage of a tap writes its name before it
      // runs and the whole trail is dropped when the tap completes. A key left
      // behind names the stage that did not return, and the page reads it on the
      // NEXT load (pages/audit-render.html, paintFaults). Every call is wrapped:
      // an instrument that can throw is a second defect (snag
      // diagnostic-took-the-page-down), and a browser refusing storage (private
      // mode, quota) must cost nothing.
      //
      // A TRAIL, NOT A MARK. One overwritten key names the last stage entered
      // and nothing else, and the reported failure is a freeze of a couple of
      // seconds before the process dies: what that shape needs is where the
      // time went and where the memory went, which only a sequence shows. Each
      // stage records its own elapsed reading and the JS heap where the browser
      // offers one (Safari does not, so the field is often null and the timings
      // carry the diagnosis alone).
      // THE TRAIL FILES ITSELF, FROM ANY PAGE. The crash report lived in
      // pages/audit-render.html, which meant every test had to be run on that
      // one page: the moment a control needed a different page or a different
      // delivery, the answer came back as a sentence in chat instead of a file.
      // The trail belongs to the fab, so the reporting does too. A tap that
      // never finished is found on the next load here, filed with whatever the
      // address says the case is, and cleared.
      //
      // It files ONLY when there is an unfinished tap to report, which is rare
      // and always interesting, so an ordinary reader of an ordinary page
      // writes nothing. kits/page-report carries the rest of the gates.
      async _reportUnfinished() {
        let raw = null;
        try { raw = localStorage.getItem('fab:step'); } catch { }
        if (!raw) return;
        try { localStorage.removeItem('fab:step'); } catch { }
        let trail = null;
        try { trail = JSON.parse(raw); } catch { }
        window.__fabCrumb = trail || raw;
        try {
          if (!window.PageReport) await this._selfLoad('kits/page-report.js', () => !!window.PageReport);
          if (!window.PageReport) return;
          window.PageReport.watch();
          const q = new URLSearchParams(location.search);
          await window.PageReport.send({
            // The case tag is the whole point of the matrix: a link carries
            // ?case=<name> and the filed report says which cell it came from,
            // so several tests can be run in any order without anyone having
            // to remember or relay which was which.
            // From the trail, not from this page: see the stamp in _crumb.
            case: trail?.where?.case || null,
            where: trail?.where || null,
            filedOn: q.get('case') || null,
            reason: 'fab tap never finished',
            crumb: trail ? { stage: trail.steps?.at(-1)?.stage, steps: trail.steps, at: trail.at } : { raw },
            // The two delivery variables that decide what the fab is even
            // running: which lib ref, and whether the page came through a toss.
            use: trail?.where?.use || null,
            viaToss: !!window.__tossSubject || !!window.__tossFrame || !!window.__fabHosted,
            hosted: !!window.__fabHosted,
            subject: (() => { try { return window.__tossSubject || null; } catch { return null; } })(),
            fabRef: this.ref || null,
            offRef: !!this.offRef,
            width: (() => { try { return { w: innerWidth, h: innerHeight, dpr: devicePixelRatio }; } catch { return null; } })(),
          });
        } catch (e) { }
      },

      // `soft` marks a write that must never START a trail, only join one that
      // is open. The async completions are soft: they land whenever the network
      // does, and a late one arriving after the trail was cleared used to open a
      // fresh trail holding one entry, which then reported itself on the next
      // load as a tap that never finished. The trail belongs to the key, so
      // anything that can arrive late has to say it is a passenger.
      // DETAIL IS OPT-IN. The coarse trail (a handful of marks) stays on for
      // everyone, because a crash in the wild is exactly what nobody is set up
      // to catch. The per-node marks along the drawer's build are a dozen more
      // synchronous localStorage writes per open, which is not a price to charge
      // a reader who is not debugging anything. `?crumb=1` in the address, or
      // the `fab:crumb` key, turns them on.
      get _crumbDetail() {
        try {
          if (/[?&]crumb=1\b/.test(location.search)) return true;
          return localStorage.getItem('fab:crumb') === '1';
        } catch { return false; }
      },
      _crumbD(stage, soft) { if (this._crumbDetail) this._crumb(stage, soft); },

      _crumb(stage, soft) {
        try {
          const t = Date.now();
          let trail = JSON.parse(localStorage.getItem('fab:step') || 'null');
          // A STALE TRAIL IS NOT THIS TAP'S. Appending to whatever was in
          // storage merged a crashed session's trail with a fresh tap: one
          // filed report carried two taps and a stage from a build that had
          // already been withdrawn, spanning 42 seconds. Ten seconds is well
          // past any tap and well short of a reader coming back to the page.
          if (trail && !(t - (trail.at || trail.start || 0) < 10000)) trail = null;
          if (!trail && soft) return;
          // WHERE THE TAP HAPPENED, STAMPED AT TAP TIME. The report used to read
          // the case tag and the address off the page that FILED it, which is
          // the next page opened, not the one that crashed. Running a matrix in
          // order therefore shifted every result by one cell: tap A, crash,
          // open B, and B's fab files A's trail wearing B's tag. Six cells came
          // back looking identical because they were, in the sense that each
          // was the previous cell's crash. Found 2026-09-08 by a cell the
          // reader had confirmed WORKS filing a trail that stopped dead.
          trail = trail || { start: t, steps: [], where: (() => {
            try {
              const q = new URLSearchParams(location.search);
              return { case: q.get('case') || null, use: q.get('use') || null,
                       lp: q.get('lp') || null, url: location.href.slice(0, 300),
                       frame: !!document.getElementById('frame'),
                       subject: !!window.__tossSubject, hosted: !!window.__fabHosted };
            } catch { return null; }
          })() };
          const heap = (() => { try { return performance.memory
            ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null; } catch { return null; } })();
          trail.steps.push({ stage, ms: t - trail.start, heap });
          trail.at = t;
          // Capped, because a stage reached in a loop must not grow the key
          // without bound on a device that is already short of memory.
          if (trail.steps.length > 24) trail.steps.splice(0, trail.steps.length - 24);
          localStorage.setItem('fab:step', JSON.stringify(trail));
        } catch {}
      },
      _crumbDone() {
        try { localStorage.removeItem('fab:step'); } catch {}
      },

      toggle() {
        this._crumb('toggle:enter');
        if (this.open) { this.close(); this._crumbDone(); return; }
        this._crumb('detect');
        this.detect();
        this._crumb('refreshLayers');
        this.refreshLayers();
        this._crumb('open');
        this.open = true;
        if (this.bottom && this._narrow()) this.closeFloor();
        // The take grid states its own scope ("2 own modules · 5 vendor"), so the
        // brief kit has to be in hand when the drawer opens rather than on hover
        // of a menu that no longer exists. Still lazy: nothing loads until then.
        // THE ASYNC THREE, AND WHEN THEY SETTLE. Their start crumbs said only
        // that they were kicked off, all three inside six milliseconds, which
        // is why they read as innocent. What they actually do happens later,
        // in the same one-to-two-second window where the device freezes: a
        // module load, two API reads, a markdown render. So each one now marks
        // its own completion, and a trail that carries one of those marks
        // before it stops puts the death after that work rather than in the
        // paint.
        const settles = (name, p) => { try { Promise.resolve(p)
          .then(() => this._crumbD(name + ':ok', true), () => this._crumbD(name + ':err', true)); } catch { } };
        this._crumb('ensureBrief');
        settles('ensureBrief', this.ensureBrief());
        this._crumb('loadVersion');
        settles('loadVersion', this.loadVersion());
        // Render is the default tab, so read its guide on open the same way
        // clicking the tab would (a tab already open fires no click). The
        // branch scan is the dropdown's and waits for it; see loadGuide.
        this._crumb('loadGuide');
        if (this.activeTab === 'render') settles('loadGuide', this.loadGuide());

        // PAST HERE IS NOT THIS COMPONENT'S WORK, WHICH IS THE POINT. The first
        // trail off a device (2026-09-08) put every stage above inside ten
        // milliseconds, then died: the freeze a reader sees for a couple of
        // seconds is not in any of them, so the interesting question is what
        // the browser does with the drawer after the state flips. Splitting the
        // old single `paint` crumb into three separates the answers that were
        // sharing one name.
        //
        //   dom:<n>   Alpine has finished building the drawer, and n is how
        //             many elements the document holds now. Missing means the
        //             build itself did not survive.
        //   frame1    the browser laid out and painted it once.
        //   (cleared) it painted twice, so the drawer is up.
        this._crumb('paint');
        // TIMERS, NOT $nextTick AND NOT requestAnimationFrame. Both were used
        // here and NEITHER EVER FIRED ON THE DEVICE: a filed trail from a tap
        // that opened the drawer perfectly well stops at d:end exactly like one
        // from a tap that killed the tab. So the absence of the frame marks was
        // never evidence of anything, and two rounds of "the browser died
        // drawing" rested on it. Measured 2026-09-08 by running a control that
        // was known to work and getting the same trail back.
        //
        // A setTimeout fires on a timer the page cannot starve by not painting,
        // so these three say something the earlier pair could not: t0 means the
        // task after the open ran at all, t300 means the tab was alive 300ms
        // later, and a cleared key means it survived a second and a half.
        setTimeout(() => this._crumb('t0:' + (() => { try { return document.querySelectorAll('*').length; } catch { return '?'; } })()), 0);
        setTimeout(() => this._crumb('t300'), 300);
        setTimeout(() => this._crumbDone(), 1500);
      },

      // THE PICKER IS THE FAB'S OWN DEPENDENCY, so the fab loads it rather than
      // trusting each host to. gh-boot pairs them in FAB_BOOT and every page
      // that hand-loads the fab restates that pair from memory; ten of the
      // eleven that do dropped this half. Loading it here means the pairing is
      // stated where the need is, and a host that already has it pays a load()
      // the registry dedupes to nothing.
      //
      // Fire-and-forget from toggle(): the drawer must open on the tap that
      // asked for it, so the picker appears a moment later rather than the
      // drawer waiting on a network read. Tried once per mount, since a second
      // failure would be the same failure.
      ensurePicker() {
        if (this.pickerReady || this._pickerTried) return;
        this._pickerTried = true;
        const load = window.gh && window.gh.load;
        // NO LOADER MEANS NOTHING TO WAIT FOR. Every real host has one (the
        // pre-build supplies a gh of its own), so this is the harness's path:
        // a test that registers the component by hand should get the picker,
        // not a control gated forever on a fetch that cannot happen. Where the
        // component is genuinely absent this throws exactly as it did before,
        // which is no worse and is not a state any page reaches.
        if (!load) { this.pickerReady = true; return; }
        load.call(window.gh, 'alpineComponents/path-picker.js', { by: 'alpineComponents/fab.js' })
          .then(() => { this.pickerReady = true; })
          .catch(() => {});   // no picker beats a thrown drawer
      },

      // Hard refresh: emulate Cmd/Ctrl+Shift+R where the browser gives no
      // gesture for it (Safari on iOS). Two levers: clear the Cache Storage API
      // (service-worker / PWA caches) and reload through a one-shot cache-bust
      // token so the top-level HTML is re-fetched instead of served from the
      // browser's HTTP cache. location.replace keeps the token out of history;
      // init() strips it back out of the address bar on the fresh load.
      async hardRefresh() {
        this._handOffDrawer();
        try {
          if (window.caches && caches.keys) {
            const keys = await caches.keys();
            await Promise.all(keys.map(k => caches.delete(k)));
          }
        } catch (e) {}
        try {
          const u = new URL(location.href);
          u.searchParams.set('_fresh', Date.now().toString(36));
          location.replace(u.toString());
        } catch (e) {
          location.reload();
        }
      },

      close() {
        this.open = false;
        this.clearHighlight();
      },

      // BACK TO THE SELECTION (the owner's call, 2026-10-20). A passage taken
      // from the page and not yet filed is selected again when the Notes
      // tab is left (_bottomChanged; it was the drawer closing while the
      // composer lived in About), so the launcher lights for it and the platform's own Copy is
      // back; the tap that opened the drawer becomes undoable. What was
      // written stays in the field, and a tap on the relit launcher returns
      // to it. After the blur above, since WebKit's selection is also a
      // focused field's caret.
      _noteReselect() {
        const r = this._noteRange, d = this._noteDoc;
        if (!r || !d || !this.noteQuote) return;
        const K = this._annKit();
        if (K && K.pend) K.pend(null);
        try {
          if (!d.body || !d.body.contains(r.startContainer)) return;   // the page moved on
          const sel = d.defaultView.getSelection();
          sel.removeAllRanges();
          sel.addRange(r);
        } catch (e) {}
      },

      _noteRepend() {
        const K = this._annKit();
        const t = window.Alpine && window.Alpine.raw ? window.Alpine.raw(this.noteTarget) : this.noteTarget;
        if (K && K.pend && t) K.pend(t);
      },

      // Run a page action. If its run() resolves to a string, flash it as
      // feedback (e.g. "Copied"); errors surface the same way.
      //
      // A subject-side action's closure belongs to the frame's window, and
      // calling it from a click in this drawer leaves that document unfocused.
      // Measured: that alone rejects a clipboard write with NotAllowedError,
      // "Document is not focused" — activation propagates to a same-origin
      // child frame, focus does not. So focus the frame before invoking. That
      // one line covers every action that copies, including the io.copy ones,
      // whose document.hasFocus() branch is the same fault seen from the other
      // side; no page has to know it is being run from outside.
      //
      // Navigation cannot be fixed that way, because `location.href = ...`
      // inside the frame moves the FRAME, which is the opposite of what an
      // action like the app's bust-out means. An action that navigates
      // returns { nav } instead of doing it, and the FAB performs it here,
      // where the address bar is.
      async runAction(a) {
        this.outError = ''; this.outMsg = '';
        const subject = a.side === 'subject';
        try {
          if (subject) { try { window.__tossFrame?.contentWindow?.focus(); } catch (err) {} }
          const m = await a.run();
          if (m && typeof m === 'object' && m.nav) { location.href = m.nav; return; }
          const msg = typeof m === 'string' ? m : (m && typeof m === 'object' ? m.msg : '');
          if (msg) {
            this.outMsg = msg;
            setTimeout(() => { if (this.outMsg === msg) this.outMsg = ''; }, 1400);
          }
        } catch (e) {
          // The throw crossed a window boundary, so it is the SUBJECT's failure,
          // not the drawer's, and the reader cannot see which window it came
          // from. Say so. (`e instanceof Error` is false across realms; reading
          // `.message` still works, which is why nothing here tests the type.)
          const msg = (e && e.message) || String(e);
          this.outError = subject ? 'In ' + (a.from || 'the subject') + ': ' + msg : msg;
          setTimeout(() => { this.outError = ''; }, 2500);
        } finally {
          // Hand focus back, so the drawer the reader is still looking at keeps
          // the keyboard.
          if (subject) { try { window.focus(); } catch (err) {} }
        }
      },

      detect() {
        this.clearHighlight();
        this._elById = new Map();
        this._instanceCounter = 0;

        // One scan per document. `shell` marks this hosting page's own
        // components (vs the toss subject's). Actions are collected from BOTH
        // sides: a subject's closures do belong to its window, but that governs
        // how they are INVOKED (see runAction), not whether they can be reached.
        // Collecting shell-side only meant the drawer named the subject in its
        // header and then offered the renderer's buttons underneath it, unmarked.
        // `shell` rides out on each group so pageActions can attribute them.
        const surface = this._subjectSurface();
        const scan = (doc, A, shell) => {
          const groups = {};
          const nodes = [...(doc.matches?.('[x-data]') ? [doc] : []), ...doc.querySelectorAll('[x-data]')];
          nodes.forEach(el => {
            if (shell && this.$root.contains(el)) return;
            if (shell && surface?.inline && surface.root.contains(el)) return;

            const attr = el.getAttribute('x-data') || '';
            const m = attr.trim().match(/^([a-zA-Z_$][\w$]*)/);
            if (!m) return;
            const name = m[1];
            const key = (shell ? 'shell:' : 'page:') + name;

            if (!groups[key]) groups[key] = { key, name, shell, description: '', actions: [], modeSrc: null, aboutSrcs: [], instances: [] };

            const id = '__fab_' + (this._instanceCounter++);
            const label = this._labelFor(el);
            groups[key].instances.push({ id, name, label });
            this._elById.set(id, el);

            // Read the page's opt-in contract off the live component data: a
            // one-line `description` (shown under the name), an `actions`
            // array ({ label, icon, run }) the FAB surfaces as page buttons,
            // and a `toggles` array of on/off controls for the Render tab.
            //
            // `actions` is copied out, `toggles` is not: an action is a verb, so
            // a snapshot of closures is the whole of it, while a toggle is STATE
            // and its `value` has to be read at paint time or the bar would
            // show whichever segment was lit when the drawer was last opened.
            // So the component's own data object is held (modeSrc) and its
            // getter re-read through pageToggles.
            //
            // READ FROM THE ELEMENT'S OWN SCOPE, not $data(el). Alpine's $data
            // returns the merged data STACK, so every component nested inside
            // another one answers for its host's properties too: on the app
            // that meant fourteen components each reporting the shell's
            // contract as their own. It showed up the day `toggles` arrived (one
            // bar per nested component, all wired to the same state) and was
            // already there, quietly, for `description` and `actions`, which
            // only escaped notice because the values were empty in the cases
            // anyone looked at. `_x_dataStack[0]` is the scope this element's
            // own x-data created; $data stays as the fallback, so a build that
            // stops exposing the stack degrades to the old behavior rather
            // than to nothing.
            let data = null;
            try { data = el._x_dataStack?.[0] || A.$data(el); } catch (err) {}
            if (data && (!groups[key].description || !groups[key].actions.length || !groups[key].modeSrc || !groups[key].aboutSrcs.length)) {
              try {
                if (typeof data.description === 'string' && !groups[key].description) groups[key].description = data.description;
                if (Array.isArray(data.actions) && data.actions.length) groups[key].actions = data.actions;
                if (!groups[key].modeSrc && Array.isArray(data.toggles) && data.toggles.length) groups[key].modeSrc = data;
              } catch (err) {}
            }
            // `about` is held, not copied, for the reason `toggles` is: it is
            // the page's live state (which Map tab is open), read at paint time
            // through pageAbout. Every instance is held with its element, since
            // a swipe deck renders its neighbouring slides beside the one in
            // view and pageAbout reads the one on screen.
            try { if (data && 'about' in data) groups[key].aboutSrcs.push({ data, el }); } catch (err) {}
          });
          return Object.values(groups).sort((a, b) => a.name.localeCompare(b.name));
        };

        const shellGroups = scan(document, Alpine, true);

        // Inspect scans the selected surface, excluding the FAB and shell components.
        this.subjectInspect = false;
        this.subjectScripts = [];
        this.subjectFiles = {};
        this.subjectReads = [];
        this.subjectReached = false;
        this._subjectGh = null;
        let subjectGroups = [];
        if (surface) {
          try {
            const { win, doc } = surface;
            if (win && doc) {
              // Reaching the frame and finding Alpine in it are two questions.
              // A page can boot lib without Alpine, or carry no chain at all, and
              // its registries are still worth reading: the take menu needs them
              // even when there is no component tree to scan.
              this.subjectReached = true;
              this.subjectScripts = win.__loadedScripts ? win.__loadedScripts.map(s => ({ ...s })) : [];
              this.subjectFiles = win.__ghFiles ? { ...win.__ghFiles } : {};
              this.subjectReads = win.__reads ? win.__reads.map(r => ({ path: r.path, value: r.value })) : [];
              const gh = surface.gh || win.gh;
              this._subjectGh = { repo: gh?.repo || 'mehrlander/web-tools',
                                  ref: gh?.ref || 'main',
                                  base: gh?.loadBase || '' };
              if (win.Alpine) {
                this._ensureHighlightStyle(doc);
                subjectGroups = scan(surface.inline ? surface.root : doc, win.Alpine, false);
                this.subjectInspect = true;
              }
            }
          } catch (e) {}
        }

        this.groups = subjectGroups.concat(shellGroups);
      },

      _labelFor(el) {
        if (el.id) return '#' + el.id;
        const marker = el.getAttribute('data-marker');
        if (marker) return '[' + marker + ']';
        const tag = el.tagName.toLowerCase();
        const cls = (el.getAttribute('class') || '').split(/\s+/).filter(Boolean)[0];
        return cls ? tag + '.' + cls : tag;
      },

      // THE LOOK KIT IN THE WINDOW THAT HOLDS AN INSTANCE, loaded there where
      // that window can load it (a tossed page that boots no loader cannot,
      // and keeps the outline this list has always drawn).
      async _lookIn(win) {
        if (win.Look?.linkTo) return win.Look;
        try {
          if (win.gh?.load) { await win.gh.load('kits/land.js'); await win.gh.load('kits/look.js'); }
        } catch (e) {}
        return win.Look?.linkTo ? win.Look : null;
      },
      // An instance's look anchor: component:<name>, and #n where its document
      // mounts the name more than once, n counted as the look kit counts it
      // (every x-data element whose value opens with the name, in page order).
      _componentAt(el) {
        const name = ((el.getAttribute('x-data') || '').trim().match(/^([a-zA-Z_$][\w$]*)/) || [])[1];
        if (!name) return '';
        const opens = new RegExp('^\\s*' + name.replace(/[$]/g, '\\$&') + '(?![\\w$])');
        const all = [...el.ownerDocument.querySelectorAll('[x-data]')]
          .filter(e => !e.closest('[data-look]') && opens.test(e.getAttribute('x-data') || ''));
        return 'component:' + name + (all.length > 1 ? '#' + (all.indexOf(el) + 1) : '');
      },
      // A link that points at the instance, for someone else: the page's own
      // address with the look kit's keys, nested in this shell's address
      // where the instance is in the page a toss frames.
      async copyComponentLink(id) {
        const el = this._elById.get(id);
        const at = el && this._componentAt(el);
        const surface = this._subjectSurface();
        const direct = at && surface?.inline && surface.root.contains(el);
        const look = at && await this._lookIn(window);
        const url = direct && window.__tossDataLink ? window.__tossDataLink({ show: at })
          : look ? look.linkTo(at, '', el.ownerDocument !== document) : '';
        if (!url) return;
        try { await navigator.clipboard.writeText(url); } catch (e) { return; }
        this.linkCopied = id;
        setTimeout(() => { if (this.linkCopied === id) this.linkCopied = null; }, 1500);
      },

      async highlight(id) {
        if (this.highlighted === id) { this.clearHighlight(); return; }
        this.clearHighlight();
        const el = this._elById.get(id);
        if (!el) return;

        // THROUGH THE LOOK KIT'S OVERLAY where the instance's window has the
        // kit: the ring is drawn over the page rather than as a class on the
        // element, which a scrolling box around the element could clip, and a
        // component with no box of its own is ringed by what it draws. The
        // card names what is ringed and ends it; the outline below remains
        // for a window the kit cannot be loaded into.
        const win = el.ownerDocument.defaultView || window;
        const at = this._componentAt(el);
        const look = at && await this._lookIn(win);
        if (look && look.find(at)) {
          this.highlighted = id;
          this._highlightLook = look;
          win.addEventListener('look:stop', () => {
            if (this.highlighted === id) { this.highlighted = null; this._highlightLook = null; }
          }, { once: true });
          look.start([{ at, say: at.slice('component:'.length) }], { wait: 0 });
          return;
        }

        const rect = el.getBoundingClientRect();
        const tagged = [];
        if (rect.width > 0 && rect.height > 0) {
          el.classList.add('__fab-highlight');
          tagged.push({ el, cls: '__fab-highlight' });
        } else {
          const kids = Array.from(el.children);
          if (kids.length === 1) {
            kids[0].classList.add('__fab-highlight');
            tagged.push({ el: kids[0], cls: '__fab-highlight' });
          } else {
            kids.forEach(k => {
              k.classList.add('__fab-highlight-multi');
              tagged.push({ el: k, cls: '__fab-highlight-multi' });
            });
          }
        }

        this.highlighted = id;
        this._highlightEls = tagged;
        if (tagged.length) tagged[0].el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      },

      clearHighlight() {
        if (!this.highlighted) return;
        if (this._highlightLook) {
          const look = this._highlightLook;
          this._highlightLook = null;
          this.highlighted = null;
          look.stop();
          return;
        }
        if (this._highlightEls) {
          this._highlightEls.forEach(({ el, cls }) => el.classList.remove(cls));
          this._highlightEls = null;
        }
        this.highlighted = null;
      },

      _ensureHighlightStyle(doc) {
        doc = doc || document;
        if (doc.getElementById('__fab-highlight-style')) return;
        const style = doc.createElement('style');
        style.id = '__fab-highlight-style';
        style.textContent =
          '.__fab-highlight {' +
          '  outline: 3px dashed var(--color-primary, #f59e0b) !important;' +
          '  background-color: color-mix(in srgb, var(--color-primary, #f59e0b) 18%, transparent) !important;' +
          '  box-shadow: inset 0 0 0 3px color-mix(in srgb, var(--color-primary, #f59e0b) 65%, transparent) !important;' +
          '}' +
          '.__fab-highlight-multi {' +
          '  outline: 3px dashed var(--color-warning, #f59e0b) !important;' +
          '  background-color: color-mix(in srgb, var(--color-warning, #f59e0b) 18%, transparent) !important;' +
          '  box-shadow: inset 0 0 0 3px color-mix(in srgb, var(--color-warning, #f59e0b) 65%, transparent) !important;' +
          '}';
        doc.head.appendChild(style);
      },

      linksFor(filePath, repo, ref) {
        const r = repo || this.repo;
        if (!r) return [];
        ref = ref || this.ref;
        const p = filePath;
        const params = new URLSearchParams({ repo: r, ref });
        if (p) params.set('file', p);
        return [
          { l: 'Source', i: 'ph-github-logo',
            u: window.RepoAddress.github.blob(r, ref, p) },
          { l: 'Web Tools', i: 'ph-tree-structure',
            u: this.appBase + '?' + params.toString() },
          { l: 'github.dev', i: 'ph-pencil-simple',
            u: 'https://github.dev/' + r + '/blob/' + ref + (p ? '/' + p : '') }
        ];
      },

      get pageLinks() { return this.linksFor(this.path); },
      // Page-contributed buttons, flattened across every component that exposes
      // an `actions` array. An action may name the take group it belongs in
      // (`group: 'Copy'`), which is how toss-render files "Copy toss link" with
      // the other clipboard outputs instead of standing apart; anything that
      // does not declare one lands under "Page".
      // Carry the contributing component through, so a take row can say where an
      // action came from, and which SIDE it came from: inside a toss the drawer
      // carries the subject's actions and this renderer's at once, and the two
      // can offer the same bare label ("Link" from both). `from` names the
      // component, `side` names the window it lives in, which is also what
      // runAction needs to invoke it correctly.
      get pageActions() {
        return this.groups.flatMap(g => (g.actions || []).map(a =>
          ({ ...a, from: g.name, side: g.shell ? 'shell' : 'subject' })));
      },

      // Page-contributed STATE, the counterpart to pageActions and the same
      // question this tab's own controls ask: the ref bar is which code is
      // running, the width presets are what shape it is laid out at, and a
      // contributed toggle is whatever else the page is being presented at.
      // A row is { key, label, icon, on, title, set }. There is no `hint`: the
      // row has one line to spend and a control that needs a paragraph is the
      // wrong control.
      //
      // BINARY on purpose. The first cut took a general `modes` list, each a
      // segmented bar of its own, and the app's had three segments naming
      // the whole shell. Two of them were the sidebar, which already answers
      // to the header's hamburger and to the address, so the drawer was
      // carrying a duplicate control and a row of chrome to hold it. What is
      // left is the part with no other owner, and a binary needs no row.
      //
      // Re-read from the component on every paint (modeSrc), not copied at
      // scan time, so the lit state is the page's live answer. In this window
      // that is enough on its own, since the page's getter is reactive and this
      // getter reads through it. Across the toss boundary it is not: a subject
      // frame runs its own Alpine, whose reactivity this shell's effects do not
      // observe, so setPageToggle bumps _modeTick to force the repaint the
      // subject cannot ask for.
      get pageToggles() {
        this._modeTick;
        return this.groups.flatMap(g => {
          let list = [];
          try { list = Array.isArray(g.modeSrc?.toggles) ? g.modeSrc.toggles : []; } catch (err) {}
          return list.map(t => ({ ...t, from: g.name, side: g.shell ? 'shell' : 'subject' }));
        });
      },

      // THE TUCK (the launcher's comment says what the reader sees). A page's
      // mark pad says when it comes and goes, as a `mark-pad` event on its own
      // window and on the one framing it; while it is up the launcher tucks
      // away unless the reader has brought it back, and the pad is told where
      // to stand through --mark-pad-bottom on the page's root, the frame's
      // too in a toss, since the pad is the page's and this may be the
      // renderer's.
      // The menu's Hide (`hidden`) tucks it the same way with no pad, and
      // holds through the pad coming and going, until the handle is used.
      tucked: false,
      tuckKept: false,
      hidden: false,
      deckOpen: false,
      // A pad's tuck gives way to an open drawer, since the drawer covers
      // the pad and the launcher is how the drawer closes. The reader's own
      // Hide holds over it: the handle brings the launcher back, and a tap
      // on the launcher then closes the drawer.
      get tuckNow() { return !this.docked && (this.hidden || (this.tucked && !this.open)); },
      padUp(up) {
        if (!up) this.tuckKept = false;
        this.setTucked(this.hidden || (up && !this.tuckKept));
      },
      hide() { const was = this.tuckNow; this.hidden = true; this.tuckKept = false; this.setTucked(true, was); },
      // The tab is 26px, flush in the corner, over an open deck's footer too.
      // The pad stands 8px above the tab, or above the deck's footer,
      // measured, where that is higher, since a deck's footer is the deck's
      // to size. `was` is the picture before the caller moved `hidden`,
      // which tuckNow also reads.
      setTucked(on, was = this.tuckNow) {
        this.tucked = on;
        this._travel(was, this.tuckNow);
        const floor = Math.max(this.deckOpen ? this.deckFloor() : 0, 26);
        for (const doc of this.tuckDocs()) {
          try {
            if (on) doc.documentElement.style.setProperty('--mark-pad-bottom', `${floor + 8}px`);
            else doc.documentElement.style.removeProperty('--mark-pad-bottom');
          } catch (err) { /* a frame we may not reach */ }
        }
      },
      // How far up the open deck's footer reaches: the deck's bottom band,
      // the panel's fourth grid row (kits/swipe-deck.js), measured from the
      // bottom of the window it is in.
      deckFloor() {
        for (const doc of this.tuckDocs()) {
          try {
            const panel = doc.querySelector('.sd-overlay')?.firstElementChild;
            const foot = panel && [...panel.children].find(e => doc.defaultView.getComputedStyle(e).gridRowStart === '4');
            const r = foot && foot.getClientRects().length ? foot.getBoundingClientRect() : null;
            if (r && r.height) return Math.max(0, Math.round(doc.defaultView.innerHeight - r.top));
          } catch (err) { /* a frame we may not reach */ }
        }
        return 0;
      },
      tuckDocs() {
        const out = [];
        for (const doc of new Set([document, window.__tossFrame?.contentDocument])) { try { if (doc && doc.documentElement) out.push(doc); } catch (err) { /* cross-origin */ } }
        return out;
      },
      // Whether a deck is open is the deck kit's fact, kept on the root of the
      // document it opened in, the page's own in a toss.
      // Peek says the same way which edge its panel is docked on
      // (data-peek-open, kits/peek.js); while that is the bottom, a launcher
      // that would sit over the panel stands on its top edge instead
      // (peekLift, the panel's measured height plus a gap), and one already
      // above it stays put. yShown is the y the launcher is drawn at; the
      // HOME is its home's distance from the bottom.
      peekLift: 0,
      get yShown() {
        const lift = this.peekLift;
        return lift ? Math.min(this.y, this.HOME - lift) : this.y;
      },
      watchDecks() {
        const read = () => {
          const open = this.tuckDocs().some(d => d.documentElement.hasAttribute('data-deck-open'));
          if (open !== this.deckOpen) { this.deckOpen = open; if (this.tucked) requestAnimationFrame(() => this.setTucked(true)); }
          let lift = 0;
          for (const doc of this.tuckDocs()) {
            try {
              if (doc.documentElement.getAttribute('data-peek-open') !== 'bottom') continue;
              const r = doc.querySelector('[data-peek-panel]')?.getBoundingClientRect();
              if (r && r.height) { lift = Math.round(r.height) + 12; break; }
            } catch (err) { /* a frame we may not reach */ }
          }
          this.peekLift = lift;
          const look = this.tuckDocs().find(d => { try { return d.documentElement.hasAttribute('data-look-open'); } catch (err) { return false; } }) || null;
          if (look !== this._lookDoc) this._lookWatch(look);
        };
        for (const doc of this.tuckDocs()) {
          try { new MutationObserver(read).observe(doc.documentElement, { attributes: true, attributeFilter: ['data-deck-open', 'data-peek-open', 'data-look-open'] }); } catch (err) { /* no observer here */ }
        }
        // A later toss subject announces its slot to the host, whose initial
        // document observers cannot see a replaced child document.
        this._lookSlotListener = read;
        window.addEventListener('look:slot', this._lookSlotListener);
        read();
      },
      untuck() { const was = this.tuckNow; this.hidden = false; this.tuckKept = true; this.setTucked(false, was); },

      // THE TRAVEL between the launcher's place and the handle, which until
      // now was a cut: the disc vanished and the handle appeared. `stow` is
      // the phase the wrapper's bindings read. 'out' carries the disc to the
      // handle's spot at the handle's size (STOWED) and fades it; the handle
      // then grows out of the corner. Back out, the disc is first put at that
      // spot with no transition ('at'), painted there, and only then carried
      // home ('back'). The tuck itself is never delayed: `tucked` and the
      // pad's floor change at once, and the phase is the picture of it.
      // STOWED moves the disc's centre (HOME 24px + 28px in from the right, the
      // FAB's bottom + 28px up) onto the handle's (13px in from each edge)
      // and scales 56px to 26px.
      stow: '',
      STOWED: 'translate(39px, calc(var(--fab-bottom, 24px) + 15px)) scale(0.46)',
      _stowN: 0,
      _travel(was, now) {
        if (was === now) return;
        const n = ++this._stowN;
        let still = false;
        try { still = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches; } catch (err) {}
        if (still || typeof requestAnimationFrame !== 'function') { this.stow = ''; return; }
        const end = (ms) => setTimeout(() => { if (n === this._stowN) this.stow = ''; }, ms);
        if (now) { this.stow = 'out'; end(200); return; }
        this.stow = 'at';
        requestAnimationFrame(() => requestAnimationFrame(() => {
          if (n !== this._stowN) return;
          this.stow = 'back';
          end(300);
        }));
      },

      // DRAGGED INTO THE CORNER, the launcher tucks, the way the menu's Hide
      // does. The corner is where both of the drag's limits meet (onMove's
      // clamp), so the reader has to push the disc against the right edge and
      // the bottom together; on arriving there it shrinks and dims (tuckAim)
      // so the release is a choice, and pulling it back out cancels. It comes
      // back, on a tap of the handle, to where the drag started.
      tuckAim: false,
      _dragFrom: null,

      // THE ARROW PAD (the markup's comment says what the reader sees). The
      // menu's Pad raises it where the launcher stands, and a drag into the
      // bottom-left corner raises it there, the way a drag into the
      // bottom-right one tucks: on arriving, the disc grows and shows the
      // pad's mark (padAim), so the release is a choice. The chevrons stand
      // 46px out from the disc, so while they are up the drag keeps the disc
      // that far inside the window (PAD_ROOM), and raising the pad slides the
      // launcher in to make the room (padNudge). The corners do nothing while
      // it is up; a tap on the launcher takes it off where it stands.
      padOn: false,
      padAim: false,
      padHeld: '',
      padNudge: false,
      PAD_ROOM: 46,
      _padRep: null,
      PAD: [
        { key: 'ArrowUp', label: 'Up', icon: 'ph-caret-up', at: 'left-1/2 -translate-x-1/2 bottom-full mb-0.5' },
        { key: 'ArrowLeft', label: 'Left', icon: 'ph-caret-left', at: 'top-1/2 -translate-y-1/2 right-full mr-0.5' },
        { key: 'ArrowRight', label: 'Right', icon: 'ph-caret-right', at: 'top-1/2 -translate-y-1/2 left-full ml-0.5' },
        { key: 'ArrowDown', label: 'Down', icon: 'ph-caret-down', at: 'left-1/2 -translate-x-1/2 top-full mt-0.5' },
      ],
      // The drag's limits on x and y: the disc may reach each edge of the
      // window (HOME px past its home on the right and the bottom), or stop
      // PAD_ROOM short of it while the pad is up.
      _dragLimits() {
        const size = 56, edge = this.HOME, m = this.padOn ? this.PAD_ROOM : 0, lift = this.footerLift;
        return {
          x: [-(window.innerWidth - size - edge) + m, edge - m],
          y: [-(window.innerHeight - size - edge - lift) + m, edge - m],
        };
      },
      raisePad(corner) {
        this.walkChoice = false;
        this.padOn = true;
        const L = this._dragLimits();
        const clamp = (v, [lo, hi]) => Math.min(hi, Math.max(lo, v));
        const x = corner === 'left' ? L.x[0] : clamp(this.x, L.x);
        const y = corner === 'left' ? L.y[1] : clamp(this.y, L.y);
        if (x !== this.x || y !== this.y) {
          this.padNudge = true;
          this.x = x; this.y = y;
          setTimeout(() => { this.padNudge = false; }, 250);
        }
      },
      lowerPad() { this.padRelease(); this.padOn = false; },
      // IN A WALKTHROUGH'S DOCK. kits/look.js keeps a slot between the dock's
      // arrows where a FAB is on screen and says so on its root
      // (data-look-open); the launcher stands in the slot (lookSlot, its
      // viewport position, the toss frame's offset added) and follows it
      // frame by frame as the reader drags the dock. It slides in from where
      // it stood and back there when the walkthrough ends (_flipFrom). While
      // docked it is drawn over the look kit's layer (2147483000), which it
      // otherwise sits under, or the dock would cover it. A tap
      // opens the ring and a long press flips the header, as anywhere; a drag that
      // takes it more than 48px from the slot ends the walkthrough and leaves
      // it where it was dropped, which is why the dock has no corner ✕.
      lookSlot: null,
      dockDrag: false,
      flip: null,
      flipGo: false,
      _lookDoc: null,
      _lookDocWas: null,
      _lastDock: null,
      _lookRaf: 0,
      _preDock: null,
      get docked() { return !!this.lookSlot && !this.dockDrag; },
      get menuLeft() {
        const cx = this.docked ? this.lookSlot.left + 28 : window.innerWidth - this.HOME - 28 + this.x;
        return cx < window.innerWidth / 2;
      },
      get wrapStyle() {
        const f = this.flip;
        if (this.docked) {
          return `left:${this.lookSlot.left}px;top:${this.lookSlot.top}px;right:auto;bottom:auto;transform:`
            + (f ? `translate(${f.dx}px,${f.dy}px)` : 'none');
        }
        if (this.stow === 'out' || this.stow === 'at') return 'transform:' + this.STOWED;
        if (this.tuckNow) return 'transform:none';
        const c = this.dropCentred ? this.dropShift : null;
        return (this.footerLift ? `--fab-bottom:${this.HOME + this.footerLift}px;` : '') + `transform:translate(${this.x + (f ? f.dx : 0) + (c ? c.dx : 0)}px,${this.yShown + (f ? f.dy : 0) + (c ? c.dy : 0)}px)`;
      },
      // Where the launcher's box stands to centre its glyph on the slot, in
      // this window's coordinates (a toss frame's offset added). Docked, the
      // box is 40px, so its edge stays off the dock's arrows either side of a
      // 32px slot.
      _frameOffset(doc) {
        if (doc === document || !window.__tossFrame) return { x: 0, y: 0 };
        const f = window.__tossFrame.getBoundingClientRect();
        return { x: f.left, y: f.top };
      },
      _slotRect(doc) {
        const slot = doc?.querySelector('[data-look-fab-slot]');
        if (!slot) return null;
        const r = slot.getBoundingClientRect(), o = this._frameOffset(doc);
        return { left: Math.round(r.left + o.x + (r.width || 40) / 2 - 20), top: Math.round(r.top + o.y + (r.height || 40) / 2 - 20) };
      },
      _dockRect(doc) {
        const el = doc?.querySelector('[data-look="dock"]');
        if (!el) return null;
        const r = el.getBoundingClientRect(), o = this._frameOffset(doc);
        return { left: r.left + o.x, top: r.top + o.y, width: r.width, height: r.height, radius: 14 };
      },
      // The launcher's own edge and face, read off the disc as drawn, so the
      // dock wears exactly what the launcher wears in any theme.
      ghost: null,
      ghostGo: false,
      _skin: null,
      get ghostStyle() {
        const g = this.ghost;
        return g ? `left:${g.left}px;top:${g.top}px;width:${g.width}px;height:${g.height}px;border-radius:${g.radius}px;border-color:${g.edge};background:${g.face}` : '';
      },
      _readSkin() {
        try {
          const cs = getComputedStyle(this.$root.querySelector('[data-fab-wrap] > [role=button]'));
          // The dock takes a lighter wash of the face than the disc wears,
          // since it carries a paragraph rather than one glyph.
          return { edge: cs.borderTopColor, face: cs.backgroundColor,
                   soft: `color-mix(in oklab, ${cs.backgroundColor} 35%, var(--color-base-100, #fff))` };
        } catch (err) { return null; }
      },
      _skinDock(doc, skin) {
        try {
          const st = doc.documentElement.style;
          if (skin) { st.setProperty('--look-dock-edge', skin.edge); st.setProperty('--look-dock-face', skin.soft); st.setProperty('--look-dock-edge-w', '1.5px'); }
          else { st.removeProperty('--look-dock-edge'); st.removeProperty('--look-dock-face'); st.removeProperty('--look-dock-edge-w'); }
        } catch (err) { /* a frame we may not reach */ }
      },
      // THE DOCK ABOVE THE FLOOR PANEL (the owner, 2026-12-08: the panel
      // covered the walkthrough's card). While the panel is open, each frame
      // writes the panel's overlap with a walkthrough's viewport, plus an 8px
      // gap, on that document's root as --look-dock-floor, which the dock's
      // foot honours (kits/look.js, DOCK_BOTTOM). The walkthrough may run in
      // this document or in a same-origin frame (a toss subject, a page the
      // app hosts); in a frame the panel is out here, where no z-index can
      // order it against the dock, so the dock rises clear of it instead. The
      // overlap is read off the panel's drawn box, so the dock follows its
      // slide and a drag of its height, and it is capped so a tall dock under
      // a tall panel keeps its top on screen. Only the dock moves: page
      // layout is still not adjusted for the launcher
      // (node/test/fab-no-clearance.test.mjs).
      // THE CLASS PRIMER. The in-browser Tailwind compiles a class the first
      // time it meets one in the document, and each compile restyles and lays
      // out the whole page: the floor panel's first open met eight (its open
      // state's translate and shadow among them) and took about 0.45s of
      // main-thread work at a 4x CPU slowdown before it could slide. So, at
      // idle, every class named in a :class binding of the launcher, inside
      // unbuilt x-if templates too, is set on one hidden element, and the
      // compile is paid there once.
      _classesPrimed: false,
      _primeClasses() {
        if (this._classesPrimed) return;
        this._classesPrimed = true;
        const tokens = new Set();
        const scan = (root) => {
          for (const el of root.querySelectorAll('*')) {
            for (const a of el.attributes) {
              if (a.name !== ':class' && a.name !== 'x-bind:class') continue;
              for (const m of a.value.matchAll(/'([^']*)'/g)) for (const t of m[1].split(/\s+/)) if (t) tokens.add(t);
            }
            if (el.tagName === 'TEMPLATE') scan(el.content);
          }
        };
        try { scan(this.$root); } catch (e) { return; }
        if (!tokens.size) return;
        const span = document.createElement('span');
        span.hidden = true;
        span.setAttribute('aria-hidden', 'true');
        span.setAttribute('data-fab-class-primer', '');
        span.className = [...tokens].join(' ');
        this.$root.appendChild(span);
      },
      _floorLifted: null,
      _floorLiftRaf: 0,
      _liftDocks(open) {
        cancelAnimationFrame(this._floorLiftRaf);
        if (!this._floorLifted) this._floorLifted = new Map();
        const panel = this.$root.querySelector('[data-fab-bottom]');
        // Past the close, a few more frames follow the panel's slide down.
        // While open, the loop runs only as long as some document holds a
        // dock: with none it stops, so an open panel alone schedules no
        // frames (a frame loop that never ends kept the jsdom suite's
        // fab-menu test from exiting), and the look kit's look:start, heard
        // below, starts it again when a walkthrough opens.
        let tail = 20;
        const tick = () => {
          const seen = new Set();
          const top = (this.bottom || this.footerOn) && panel ? panel.getBoundingClientRect().top : Infinity;
          const docs = [[document, 0]];
          for (const f of document.querySelectorAll('iframe')) {
            try { if (f.contentDocument?.documentElement) docs.push([f.contentDocument, f.getBoundingClientRect().top]); } catch (err) { /* cross-origin */ }
          }
          for (const [doc, oy] of docs) {
            try {
              const dock = doc.querySelector('[data-look="dock"]');
              if (!dock) continue;
              const h = doc.defaultView.innerHeight;
              const lift = Math.round(oy + h - top) + 8;
              const cap = h - dock.getBoundingClientRect().height - 12;
              const px = lift > 20 ? Math.max(0, Math.min(lift, cap)) : 0;
              const v = px > 12 ? px + 'px' : '';
              seen.add(doc);
              if (this._floorLifted.get(doc) === v) continue;
              if (v) doc.documentElement.style.setProperty('--look-dock-floor', v);
              else doc.documentElement.style.removeProperty('--look-dock-floor');
              this._floorLifted.set(doc, v);
            } catch (err) { /* a frame we may not reach */ }
          }
          for (const [doc, v] of this._floorLifted) {
            if (seen.has(doc)) continue;
            try { if (v) doc.documentElement.style.removeProperty('--look-dock-floor'); } catch (err) {}
            this._floorLifted.delete(doc);
          }
          if (open ? seen.size > 0 : --tail > 0) this._floorLiftRaf = requestAnimationFrame(tick);
        };
        tick();
      },
      // The outline travels from one box to the other; `after` runs when it
      // has arrived. Reduced motion skips straight to `after`.
      _morph(from, to, after) {
        let still = false;
        try { still = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (err) {}
        if (still || !from || !to || !this._skin) { after?.(); return; }
        this.ghostGo = false;
        this.ghost = { ...this._skin, ...from };
        requestAnimationFrame(() => requestAnimationFrame(() => {
          this.ghostGo = true;
          this.ghost = { ...this._skin, ...to };
          setTimeout(() => { this.ghost = null; this.ghostGo = false; after?.(); }, 320);
        }));
      },
      _wrapRect() {
        try { return this.$root.querySelector('[data-fab-wrap]').getBoundingClientRect(); } catch (err) { return null; }
      },
      // Draws the launcher at `old` and then carries it to wherever its
      // bindings now put it, so a jump between two ways of placing it
      // (anchored and translated, or in the dock's slot) reads as a move.
      async _flipFrom(old) {
        if (!old) return;
        try { if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return; } catch (err) {}
        this.flip = null; this.flipGo = false;
        await this.$nextTick();
        const now = this._wrapRect();
        if (!now) return;
        this.flip = { dx: old.left - now.left, dy: old.top - now.top };
        requestAnimationFrame(() => requestAnimationFrame(() => {
          this.flipGo = true; this.flip = { dx: 0, dy: 0 };
          setTimeout(() => { this.flipGo = false; this.flip = null; }, 320);
        }));
      },
      _lookWatch(doc) {
        this._lookDoc = doc;
        cancelAnimationFrame(this._lookRaf);
        if (!doc) {
          const was = this._lookDocWas;
          this._lookDocWas = null;
          if (was) this._skinDock(was, null);
          if (this.lookSlot || this._lastDock) {
            const old = this._wrapRect(), from = this._lastDock;
            this.lookSlot = null;
            this.dockDrag = false;
            if (this._preDock) { this.x = this._preDock.x; this.y = this._preDock.y; }
            this._preDock = null;
            this._lastDock = null;
            this._flipFrom(old);
            // The dock shrinks back into the disc, wherever the disc now is.
            this.$nextTick(() => {
              const to = this._wrapRect();
              if (from && to) this._morph({ ...from, face: this._skin?.soft }, { left: to.left, top: to.top, width: to.width, height: to.height, radius: 16 });
            });
          }
          return;
        }
        this._lookDocWas = doc;
        const follow = () => {
          if (this._lookDoc !== doc) return;
          const at = this._slotRect(doc);
          if (at && !this.lookSlot) {
            if (!this._docking) this._dockInto(doc);
          } else if (at && (at.left !== this.lookSlot.left || at.top !== this.lookSlot.top)) {
            this.lookSlot = at;
          }
          if (this.lookSlot) this._lastDock = this._dockRect(doc) || this._lastDock;
          this._lookRaf = requestAnimationFrame(follow);
        };
        follow();
      },
      // The disc grows into the dock: its colours become the dock's, the
      // outline carries its box out to the dock's, and the glyph slides to the
      // slot. The dock is kept out of sight meanwhile by visibility, since the
      // look kit fades and slides it in with a Web Animation that overrides
      // an inline opacity; the morph waits for that entry to finish (capped)
      // so it lands on the dock's settled box.
      _docking: false,
      async _dockInto(doc) {
        this._docking = true;
        const panel = doc.querySelector('[data-look="dock"]');
        const active = doc.activeElement;
        const writing = panel?.contains(active) && (active.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName));
        let still = false;
        try { still = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (err) {}
        if (panel && !still && !writing) {
          panel.style.visibility = 'hidden';
          try {
            const anims = panel.getAnimations ? panel.getAnimations() : [];
            await Promise.race([Promise.all(anims.map(a => a.finished.catch(() => {}))), new Promise(r => setTimeout(r, 600))]);
          } catch (err) {}
        }
        this._docking = false;
        if (this._lookDoc !== doc) { if (panel) panel.style.visibility = ''; return; }
        const at = this._slotRect(doc), old = this._wrapRect(), dock = this._dockRect(doc);
        if (!at) { if (panel) panel.style.visibility = ''; return; }
        this._skin = this._readSkin();
        if (this._skin) this._skinDock(doc, this._skin);
        this._preDock = { x: this.x, y: this.y };
        this.lookSlot = at;
        this._lastDock = dock;
        this._flipFrom(old);
        // A late launcher joins an active note without hiding its editor or
        // interrupting the phone keyboard for the entry animation.
        if (writing) {
          if (panel) panel.style.visibility = '';
        } else {
          this._morph(old && { left: old.left, top: old.top, width: old.width, height: old.height, radius: 16 }, dock && { ...dock, face: this._skin?.soft }, () => {
            if (panel) panel.style.visibility = '';
          });
        }
      },
      _endWalk() {
        try { (this._lookDoc?.defaultView || window).Look?.stop(); } catch (err) {}
      },
      padPress(key) {
        this.padRelease();
        this.padHeld = key;
        this.padKey(key);
        // A keyboard's repeat: a pause, then a steady run while held.
        this._padRep = setTimeout(() => { this._padRep = setInterval(() => this.padKey(key), 60); }, 380);
      },
      padRelease() {
        if (this._padRep) { clearTimeout(this._padRep); clearInterval(this._padRep); this._padRep = null; }
        this.padHeld = '';
      },
      // A KEY MADE BY SCRIPT REACHES THE PAGE'S LISTENERS AND NOTHING ELSE.
      // The browser gives it no default: no scroll, no caret, no focus step,
      // no press of a focused button. So the pad drives what the page itself
      // does with an arrow (the swipe deck's slides, md-diff's changes,
      // Peek's ancestors, the viewer's grid and lists, the file browser),
      // and none of those asks whether a key was typed. It is sent as
      // keydown and keyup to the focused element of the page in view, the
      // framed page's in a toss, so a list that listens on itself hears it
      // while it holds the focus. An up or down that no listener takes
      // (none called preventDefault, which every handler named above does
      // when it acts) scrolls the page a line, as the real key would have:
      // the scrollable box under the focus, or under the middle of the view.
      // A sealed frame (#gz=) cannot be reached and gets nothing.
      padKey(key) {
        let doc = document;
        try { const d = window.__tossFrame?.contentDocument; if (d?.documentElement) doc = d; } catch (err) { /* sealed */ }
        const win = doc.defaultView || window;
        let el = doc.activeElement;
        if (!el || el === doc.documentElement || (doc === document && this.$root.contains(el))) el = doc.body || doc.documentElement;
        const init = { key, code: key, bubbles: true, cancelable: true, composed: true, view: win };
        let taken = false;
        try {
          taken = !el.dispatchEvent(new win.KeyboardEvent('keydown', init));
          el.dispatchEvent(new win.KeyboardEvent('keyup', init));
        } catch (err) { return false; }
        if (!taken) this._padScroll(key, doc, win, el);
        return taken;
      },
      _padScroll(key, doc, win, el) {
        const dy = key === 'ArrowDown' ? 1 : key === 'ArrowUp' ? -1 : 0;
        if (!dy) return;
        const scrolls = (n) => {
          try {
            const s = win.getComputedStyle(n);
            return /(auto|scroll|overlay)/.test(s.overflowY) && n.scrollHeight > n.clientHeight + 1;
          } catch (err) { return false; }
        };
        let n = el && el !== doc.body ? el : doc.elementFromPoint?.(win.innerWidth / 2, win.innerHeight / 2);
        while (n && n !== doc.body && n !== doc.documentElement && !scrolls(n)) n = n.parentElement;
        const box = n && n !== doc.body && n !== doc.documentElement ? n : (doc.scrollingElement || doc.documentElement);
        try { box.scrollBy({ top: dy * 40 }); } catch (err) { box.scrollTop += dy * 40; }
      },

      // Read the first visible component's About declaration, subject side
      // first. Reading it live also follows the selected record for notes.
      // docs/APP.md owns the component contract.
      get pageAbout() {
        this._modeTick;
        for (const g of this.groups) {
          // The rendered instance in view, else the first rendered one.
          const shown = g.aboutSrcs.filter(s => !s.el || s.el.getClientRects().length);
          const src = shown.find(s => this._inView(s.el)) || shown[0];
          if (!src) continue;
          try { const a = src.data.about; if (a) return a; } catch (err) {}
        }
        return null;
      },
      _inView(el) {
        if (!el) return true;
        const r = el.getBoundingClientRect(), w = el.ownerDocument?.defaultView || window;
        return r.right > 0 && r.left < w.innerWidth && r.bottom > 0 && r.top < w.innerHeight;
      },

      // A row of the About tab acts in the page (opens a file, switches a tab),
      // so the drawer steps out of the way first.
      aboutRun(fn) {
        if (typeof fn !== 'function') return;
        this.outError = '';
        this.close();
        try {
          const r = fn();
          if (r && typeof r.catch === 'function') r.catch(e => { this._reportInDrawer((e && e.message) || String(e)); });
        } catch (e) { this._reportInDrawer((e && e.message) || String(e)); }
      },

      setPageToggle(t, on) {
        if (!t || typeof t.set !== 'function' || on === t.on) return;
        this.outError = '';
        try { t.set(on); }
        catch (e) { this.outError = (e && e.message) || String(e); }
        this._modeTick++;
      },

      // Where a contributed action came from, in the reader's terms. Outside a
      // toss there is one page and the plain wording holds. Inside one, "this
      // page" is the ambiguous phrase the old text used, so name which is which.
      actionOrigin(a) {
        const who = a.from || 'unknown';
        if (!this.viaToss) return 'Contributed by this page (' + who + '), not by the toolbar.';
        return a.side === 'subject'
          ? 'Contributed by the page you are viewing (' + who + '), not by the toolbar.'
          : 'Contributed by this renderer (' + who + '), not by the page you are viewing.';
      },
      get totalInstances() { return this.groups.reduce((s, g) => s + g.instances.length, 0); },
      get errorCount() { return this.consoleLogs.filter(e => e.level === 'error').length; },

      // ── Capture: the diagnostic bundle, serialized ─────────────────────────
      // Everything below is already collected for display (the script and
      // read() registries, the component scan, the console buffer, the subject
      // adoption); this only writes it down, so a session can read the page's
      // real state from a paste instead of inferring a DOM from a screenshot.
      // First cut of the capture task: clipboard out, no write path yet. It
      // rides the take grid as Copy · Capture, on the drawer's default tab.
      // Design points held from the task file: no pixels, and the bundle SAYS
      // which fidelity it got, since a #gz= subject renders under an opaque
      // origin on purpose and a capture there covers the shell alone.
      captureData() {
        this.detect();
        const mode = !this.viaToss ? 'top-level'
          : this._subjectSurface()?.inline ? 'toss (in-document subject read)'
          : this.subjectReached ? 'toss #gh= (subject frame read)'
          : 'toss (subject frame unreadable: SHELL ONLY below)';
        const elide = (s, n) => { s = String(s || ''); return s.length > n ? s.slice(0, n) + `…(${s.length} chars)` : s; };
        // The retained set IS the take's set now: the drawer caps at
        // CONSOLE_CAP, so this slice can no longer be the thing that drops
        // anything, and the count of what went comes off the cap instead.
        const logs = this.consoleLogs.slice(-this.CONSOLE_CAP);
        const sizeOf = r => { try { return JSON.stringify(r.value ?? '').length; } catch { return -1; } };
        return {
          capture: 'fab/1',
          at: new Date().toISOString(),
          address: elide((() => { try { return location.href; } catch { return ''; } })(), 400),
          mode,
          subject: { repo: this.repo, path: this.path, ref: this.ref,
                     ...(this.subjectRoute ? { route: this.subjectRoute, via: this.subjectVia } : {}) },
          ...(this.viaToss ? { shell: { repo: this.shellRepo, path: this.shellPath, ref: this.shellRef } } : {}),
          scripts: this.inspectScripts.map(s => ({
            path: s.path, status: s.status, side: s.side || (this.viaToss ? 'shell' : 'page'),
            ...(s.auto ? { auto: true } : {}),
            ...(s.by && s.by.size ? { by: Array.from(s.by) } : {}) })),
          // The scan's `shell` flag means "the hosting document", which outside
          // a toss IS the page; translate so a top-level capture never labels
          // the page's own components as someone else's.
          components: this.groups.map(g => ({
            name: g.name, side: g.shell && this.viaToss ? 'shell' : 'page', instances: g.instances.length,
            ...(g.actions.length ? { actions: g.actions.map(a => a.label) } : {}) })),
          // read() payloads can be whole datasets; a capture reports WHAT was
          // read and how much, never the bytes.
          reads: this.reads.map(r => ({ path: r.path, bytes: sizeOf(r) })),
          ...(this.subjectReads && this.subjectReads.length
            ? { subjectReads: this.subjectReads.map(r => ({ path: r.path, bytes: sizeOf(r) })) } : {}),
          console: logs.map(l => ({ level: l.level, msg: elide(l.msg, 500), time: l.time })),
          errors: logs.filter(l => l.level === 'error').length,
          ...(this.consoleDropped ? { consoleDropped: this.consoleDropped } : {}),
        };
      },
      // Runs through the take grid's dispatch (Copy · Capture), so success and
      // failure report on the same outMsg/outError line as the other outputs.
      async copyCapture() {
        const text = JSON.stringify(this.captureData(), null, 2);
        await navigator.clipboard.writeText(text);
        this.outMsg = 'Copied a ' + Math.max(1, Math.round(text.length / 1024)) + 'K capture';
      },

      openInspect() {
        this.detect();
        this.loadCompIndex();
      },

      async loadCompIndex() {
        if (this.compIndex || this.compIndexLoading || !window.GH) return;
        this.compIndexLoading = true;
        try {
          if (!window.Csv && window.gh?.load) await this._selfLoad('kits/csv.js', () => !!window.Csv);
          if (!window.Csv) return;
          const ref = this.shellRef || 'main';
          const hub = new window.GH({ repo: 'mehrlander/web-tools', ref, token: this._savedToken() });
          const res = await this._scanRead('reg|mehrlander/web-tools|' + ref + '|docs/components.csv', () => hub.get('docs/components.csv'));
          const rows = window.Csv.rows(res?.text || '');
          const list = s => window.Csv.list(s || '');
          const byName = Object.create(null), byFile = Object.create(null);
          for (const r of rows) {
            if (!r.path) continue;
            const entry = {
              file: r.path, source: r.source || 'library', names: list(r.names),
              lines: Number(r.lines) || 0, kits: list(r.kits), emits: list(r.events),
              listens: list(r.hears), options: list(r.options), pages: list(r.pages),
              leads: list(r.leads), mountedBy: list(r.mounted_by), tested: r.tested === 'yes',
            };
            byFile[entry.file] = entry;
            for (const n of entry.names) {
              if (!byName[n]) byName[n] = [];
              byName[n].push(entry);
            }
          }
          this.compIndex = { byName, byFile };
        } catch (e) { /* offline or private rate-limit keeps graceful fallback */ }
        finally { this.compIndexLoading = false; }
      },

      compMeta(g) {
        if (!g || !this.compIndex) return null;
        if (g.shell === false && this._subjectGh && this._subjectGh.repo !== 'mehrlander/web-tools') return null;
        const rows = this.compIndex.byName[g.name] || [];
        if (!rows.length) return null;
        const targetPath = (g.shell && this.viaToss) ? this.shellPath : this.path;
        if (targetPath) {
          const exact = rows.find(r => r.file.split('#')[0] === targetPath);
          if (exact) return exact;
        }
        if (g.shell && (!targetPath || targetPath === 'app/index.html')) {
          const sh = rows.find(r => r.source === 'shell');
          if (sh) return sh;
        }
        const lib = rows.find(r => r.source === 'library');
        if (lib) return lib;
        return rows.length === 1 && !targetPath ? rows[0] : null;
      },

      compKind(g) {
        const m = this.compMeta(g);
        if (m?.source === 'shell') return { kind: 'shell', label: 'App shell', icon: 'ph-layout text-base-content/60', tip: 'Shell-inline component in app/index.html' };
        if (m?.source === 'page') return { kind: 'page', label: 'On-page', icon: 'ph-file-code text-base-content/50', tip: 'On-page component in ' + (m.file.split('#')[0] || 'its HTML page') };
        if (m && m.leads.length) return { kind: 'view', label: 'App view', icon: 'ph-app-window text-info', tip: 'App view component (leads ' + m.leads.join(', ') + ')' };
        if (m) return { kind: 'piece', label: 'Library piece', icon: 'ph-puzzle-piece text-emerald-600', tip: 'Reusable library component' };
        if (g?.shell && this.viaToss) return { kind: 'shell', label: 'Shell', icon: 'ph-layout text-base-content/60', tip: 'Hosting shell component' };
        if (this.compIndex) return { kind: 'inline', label: 'On-page', icon: 'ph-file-code text-base-content/50', tip: 'On-page inline component' };
        return { kind: 'unknown', label: '', icon: 'ph-cube text-base-content/50', tip: 'Alpine component' };
      },

      compPagesInfo(g) {
        const m = this.compMeta(g);
        if (!m) return null;
        const held = [], holding = [];
        if (m.leads.length > 0 || m.source === 'page') {
          held.push(...m.pages);
          for (const f of m.mountedBy) {
            if (/^pages\/.+\.html$/.test(f)) {
              const id = 'web-tools:' + f;
              if (!held.includes(id) && !holding.includes(id)) holding.push(id);
            }
          }
        } else {
          holding.push(...m.pages);
        }
        const total = held.length + holding.length;
        if (!total) return null;
        const parts = [];
        if (held.length) parts.push('Holds ' + held.length + ' ' + (held.length === 1 ? 'page' : 'pages'));
        if (holding.length) parts.push('Held by ' + holding.length + ' ' + (holding.length === 1 ? 'page' : 'pages'));
        return { total, held: held.length, holding: holding.length, tip: parts.join(' · ') };
      },

      compMapHref(g) {
        const m = this.compMeta(g);
        return m ? this.appBase + '?view=map&tab=components&component=' + encodeURIComponent(m.file) : '';
      },

      openCompInMap(g, ev) {
        const m = this.compMeta(g);
        if (!m || !window.__app?.goMapItem || this.viaToss || ev?.metaKey || ev?.ctrlKey || ev?.shiftKey || ev?.altKey) return;
        ev.preventDefault();
        this.close();
        window.__app.goMapItem('components', m.file);
      },

      compDetails(g) {
        const m = this.compMeta(g);
        if (!m) return null;
        const out = [{ label: 'Source', value: m.file }];
        if (m.kits.length) out.push({ label: 'Kits', value: m.kits.join(', ') });
        if (m.emits.length) out.push({ label: 'Events', value: m.emits.join(', ') });
        if (m.listens.length) out.push({ label: 'Hears', value: m.listens.join(', ') });
        if (m.options.length) out.push({ label: 'Options', value: m.options.join(', ') });
        if (m.mountedBy.length) out.push({ label: 'Mounted', value: m.mountedBy.join(', ') });
        return out;
      },

      toggleCompOpen(key) {
        this.compOpen = { ...this.compOpen, [key]: !this.compOpen[key] };
      },

      get aboutComponentGroups() {
        const vis = g => (g.instances || []).some(inst => {
          const el = this._elById?.get(inst.id);
          return el && el.getClientRects?.().length > 0 && this._inView(el);
        });
        return this.groups.filter(g => g.description).sort((a, b) => {
          const va = vis(a) ? 0 : 1, vb = vis(b) ? 0 : 1;
          if (va !== vb) return va - vb;
          const sa = a.shell ? 1 : 0, sb = b.shell ? 1 : 0;
          if (sa !== sb) return sa - sb;
          return a.name.localeCompare(b.name);
        });
      },

      // Per-group source links. Before docs/components.csv loads, components
      // fall back to loadBase + 'alpineComponents/<name>.js'. Once loaded,
      // compMeta(g) resolves aliased library names, shell components, and
      // page-inline components to their real repository file path.
      componentLinks(g) {
        const subject = g.shell === false && this._subjectGh;
        const repo = subject ? this._subjectGh.repo : this.shellRepo;
        const ref = subject ? this._subjectGh.ref : this.shellRef;
        const m = this.compMeta(g);
        if (m) return this.linksFor(m.file.split('#')[0], repo, ref);
        if (this.compIndex) {
          const targetPath = (g.shell && this.viaToss) ? this.shellPath : this.path;
          if (targetPath) return this.linksFor(targetPath, repo, ref);
        }
        const p = 'alpineComponents/' + g.name + '.js';
        const base = subject ? this._subjectGh.base : ((window.gh && window.gh.loadBase) || '');
        return this.linksFor(base + p, repo, ref);
      },

      // A shared document has one script registry; readable frames contribute their own.
      get inspectScripts() {
        if (!this.subjectInspect) return this.loadedScripts;
        if (this._subjectSurface()?.inline) return this.loadedScripts;
        return this.subjectScripts.map(s => ({ ...s, side: 'page' }))
          .concat(this.loadedScripts.map(s => ({ ...s, side: 'shell' })));
      },

      scriptUrl(s) {
        const path = typeof s === 'string' ? s : (s && s.path);
        if (!path || /^https?:/.test(path)) return path || '#';
        // Registry paths are the loadBase-relative names gh.load() was called
        // with (e.g. 'kits/console.js'); prepend loadBase so the blob link
        // points at the real file under lib/. Subject-side rows key on the
        // subject window's lib coordinates, shell rows on this document's.
        if (typeof s === 'object' && s.side === 'page' && this._subjectGh) {
          return window.RepoAddress.github.blob(this._subjectGh.repo, this._subjectGh.ref, this._subjectGh.base + path);
        }
        if (!this.shellRepo) return '#';
        const base = (window.gh && window.gh.loadBase) || '';
        return window.RepoAddress.github.blob(this.shellRepo, this.shellRef, base + path);
      },

      fmtElapsed(s) {
        if (s.status === 'pending') return '…';
        if (typeof s.endT === 'number' && typeof s.t === 'number') return (s.endT - s.t) + 'ms';
        return '';
      },

      // Join a Scripts row to what gh-boot's get() wrapper recorded for it.
      // Registry paths are the loadBase-relative names gh.load() was called
      // with; __ghFiles keys are the full paths get() received, so the join
      // prepends the loadBase of whichever window the row belongs to.
      _scriptFile(s) {
        const path = typeof s === 'string' ? s : (s && s.path);
        if (!path) return null;
        const subject = typeof s === 'object' && s.side === 'page';
        const files = subject ? this.subjectFiles : this.ghFiles;
        const base = subject
          ? ((this._subjectGh && this._subjectGh.base) || '')
          : ((window.gh && window.gh.loadBase) || '');
        return (files && (files[base + path] || files[path])) || null;
      },
      scriptInlined(s) { const f = this._scriptFile(s); return !!(f && f.inlined); },
      scriptSizeText(s) {
        const f = this._scriptFile(s);
        if (!f) return '';
        return f.inlined ? 'inlined' : this.fmtB(f.bytes);
      },
      scriptSizeTitle(s) {
        const f = this._scriptFile(s);
        if (!f) return '';
        return f.inlined
          ? 'Served from the inlined cache in the pre-build: ' + this.fmtB(f.bytes) + ' of source, no network'
          : this.fmtB(f.bytes) + ' fetched from the repo';
      },

      fmtTime(ts) { return new Date(ts).toTimeString().slice(0, 8); },

      // ── Traffic ─────────────────────────────────────────────────────────
      // lib/kits/traffic.js carries the arithmetic and every honesty rule; these are
      // the thin delegates the template binds to. They degrade to a plain
      // number rather than throwing when the module is not present, which is
      // the case for a page that pulled fab.js alone without the boot chain.
      fmtB(n) { return window.Traffic ? window.Traffic.fmtBytes(n) : String(n == null ? '?' : n); },
      fmtT(n) { return window.Traffic ? window.Traffic.fmtMs(n) : String(Math.round(n || 0)) + 'ms'; },
      fmtN(n) { return window.Traffic ? window.Traffic.fmtCount(n) : String(n); },

      trafPct(v) {
        const max = this.trafBootGroups.reduce((m, g) => Math.max(m, g.wire || 0), 0);
        if (!max || !v) return 0;
        return Math.max(2, Math.round((v / max) * 100));
      },

      // The Traffic tab's summary. Three facts: what this
      // load cost, how many calls browsing has added, and what quota is left.
      // Empty until the boot read lands, so the strip never shows a zero that
      // would read as "nothing loaded".
      get trafficLine() {
        const T = window.Traffic;
        if (!T || !this.trafBoot || !this.trafBoot.count) return '';
        return T.summary({ boot: this.trafBoot, api: { calls: this.trafLive.calls }, rate: this.trafRate });
      },

      // Tinted only for the two things worth interrupting a glance: the rate
      // limit running down, and calls that failed.
      get trafficHot() {
        return (this.trafRate !== null && this.trafRate < 500) || this.trafLive.errors > 0;
      },

      get trafRateExact() {
        return this.trafRate === null ? '' : String(this.trafRate).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
      },

      get trafficLoadTitle() {
        if (!this.trafBoot) return '';
        return this.fmtB(this.trafBoot.wire) + ' over the wire, '
          + this.fmtB(this.trafBoot.decoded) + ' decoded, '
          + this.trafBoot.count + ' resources; '
          + this.trafLive.calls + ' calls since. Tap for the breakdown.';
      },

      // Pull traffic.js on demand. It rides the boot chain, so this only fires
      // for a page that mounted the fab without one; a failure downgrades the
      // tab rather than breaking the drawer.
      async _ensureTrafficLib() {
        if (window.Traffic) return true;
        if (this._trafficLibTried) return false;
        this._trafficLibTried = true;
        try { await window.gh.load('kits/traffic.js'); } catch (e) {}
        if (!window.Traffic) return false;
        this._trafficTick();
        return true;
      },

      // Cheap, coalesced, and called on every 'traffic' event: the running
      // totals plus a boot re-read only when the resource count actually moved.
      // Resource Timing is append-only, so the count is a sufficient dirty bit.
      _trafficTick() {
        const T = window.Traffic;
        if (!T) { this._ensureTrafficLib(); return; }
        const tot = window.__trafficTotals || { calls: 0, wire: 0, errors: 0 };
        this.trafLive = { calls: tot.calls || 0, wire: tot.wire || 0, errors: tot.errors || 0 };
        const rate = window.__trafficRate;
        this.trafRate = (rate === undefined || rate === null) ? null : rate;

        // In a readable toss the strip follows the bands onto the subject, or
        // the header would quote the shell's weight while the tab underneath it
        // described the tossed page. Outside a toss this branch never runs.
        if (this.viaToss) {
          const sub = this._readSubjectTraffic();
          if (sub) {
            this.trafSubject = true;
            this.trafShellWire = T.readBoot().wire;
            this.trafBoot = sub.boot;
            this.trafBootGroups = sub.groups;
            if (sub.live) this.trafLive = { calls: sub.live.calls || 0, wire: sub.live.wire || 0, errors: sub.live.errors || 0 };
            this.trafRate = sub.rate;
            return;
          }
          this.trafSubject = false;
        }

        let n = 0;
        try { n = performance.getEntriesByType('resource').length; } catch (e) {}
        if (this._bootCount !== n || !this.trafBoot) {
          this._bootCount = n;
          this.trafBoot = T.readBoot();
          this.trafBootGroups = T.bootGroups(this.trafBoot.rows);
        }
      },

      // In a toss the viewer is looking at the subject, not at this shell, so
      // the bands must describe the subject wherever its frame can be read.
      // Same reachability rule Inspect uses: a #gh= render is a same-origin
      // srcdoc frame and readable, a #gz= payload runs under an opaque origin
      // and throws. Returns null when there is nothing honest to report, which
      // is what puts the caveat line up instead.
      _readSubjectTraffic() {
        if (!this.viaToss || !window.__tossFrame) return null;
        try {
          const win = window.__tossFrame.contentWindow;
          if (!win || !win.performance) return null;
          const T = window.Traffic;
          // No navigation entry: a srcdoc frame did not fetch a document, and
          // folding its zero in would read as a free page load.
          const boot = T.boot(win.performance.getEntriesByType('resource'), null);
          const entries = win.__traffic || [];
          return {
            boot,
            groups: T.bootGroups(boot.rows),
            api: T.apiGroups(entries),
            repos: T.repoGroups(entries),
            totals: T.apiTotals(entries),
            live: win.__trafficTotals || null,
            rate: (win.__trafficRate === undefined) ? null : win.__trafficRate,
          };
        } catch (e) { return null; }
      },

      // The full read, on tab open and on the refresh button. Everything except
      // the storage estimate is synchronous over data already in memory.
      async refreshTraffic() {
        this.trafficError = '';
        if (!await this._ensureTrafficLib()) {
          this.trafficError = 'lib/kits/traffic.js could not be loaded, so there are no meters to read.';
          return;
        }
        const T = window.Traffic;
        const shellBoot = T.readBoot();
        const sub = this._readSubjectTraffic();
        this.trafSubject = !!sub;
        this.trafShellWire = shellBoot.wire;

        this.trafBoot = sub ? sub.boot : shellBoot;
        this.trafBootGroups = sub ? sub.groups : T.bootGroups(shellBoot.rows);
        this._bootCount = this.trafBoot.count - 1;

        if (sub) {
          this.trafGroups = sub.api;
          this.trafRepos = sub.repos;
          this.trafTotals = sub.live
            ? { ...sub.totals, calls: sub.live.calls, wire: sub.live.wire, unknown: sub.live.unknown, errors: sub.live.errors, ms: sub.live.ms }
            : sub.totals;
          this.trafTrimmed = (sub.live && sub.live.trimmed) || 0;
          this.trafRate = sub.rate;
          this._trafficResident();
          return;
        }

        const entries = window.__traffic || [];
        this.trafGroups = T.apiGroups(entries);
        this.trafRepos = T.repoGroups(entries);
        this.trafTotals = T.apiTotals(entries);
        const tot = window.__trafficTotals;
        // The ledger trims; its totals do not. Where they disagree, the totals
        // are the honest figure and the rows are a recent sample of it.
        if (tot) {
          this.trafTrimmed = tot.trimmed || 0;
          this.trafTotals = { ...this.trafTotals, calls: tot.calls, wire: tot.wire, unknown: tot.unknown, errors: tot.errors, ms: tot.ms };
        }
        this._trafficTick();
        await this._trafficResident();
      },

      // Storage is origin-scoped, so it is the same answer for the shell and
      // for a subject rendered inside it, and both paths end here. The rate
      // reset rides along because it is read from the same globals.
      async _trafficResident() {
        const T = window.Traffic;
        const reset = window.__trafficRateReset;
        if (reset && reset > Date.now()) {
          const mins = Math.round((reset - Date.now()) / 60000);
          this.trafReset = mins < 1 ? 'under a minute' : (mins < 60 ? mins + 'm' : Math.round(mins / 60) + 'h');
        } else this.trafReset = '';

        const stores = [];
        for (const [store, name] of [[window.localStorage, 'localStorage'], [window.sessionStorage, 'sessionStorage']]) {
          const row = T.storageRows(store, name);
          if (row && row.keys) stores.push(row);
        }
        this.trafStores = stores;
        try {
          const est = await navigator.storage.estimate();
          this.trafEstimate = est && est.usage ? est.usage : 0;
        } catch (e) { this.trafEstimate = 0; }
        // indexedDB.databases() is not universal, so its absence is a missing
        // detail rather than a failure: the origin total still stands.
        try {
          this.trafDbs = typeof indexedDB !== 'undefined' && indexedDB.databases
            ? (await indexedDB.databases()).map(d => d.name).filter(Boolean)
            : [];
        } catch (e) { this.trafDbs = []; }
        // Open on arrival only where there is something with mass to look at.
        // 100 KB is the line between "a token and some UI state" and "this page
        // is holding your data", which is the only case worth a scroll.
        this.trafStoreOpen = this.trafEstimate > 100 * 1024 || this.trafDbs.length > 0;
      },

      // The one-line summary the collapsed row carries. Web Storage and the
      // origin estimate are two different measurements, so they are named
      // separately rather than added into a single figure that is neither.
      get trafStoreLine() {
        const keys = this.trafStores.reduce((n, s) => n + s.keys, 0);
        const bytes = this.trafStores.reduce((n, s) => n + s.bytes, 0);
        const bits = [];
        if (keys) bits.push(this.fmtB(bytes) + ' in ' + keys + (keys === 1 ? ' key' : ' keys'));
        if (this.trafEstimate) bits.push(this.fmtB(this.trafEstimate) + ' in ' + (this.trafDbs.length ? this.trafDbs.length + ' database' + (this.trafDbs.length === 1 ? '' : 's') : 'quota storage'));
        return bits.length ? bits.join(' · ') : 'nothing stored';
      },

      toggleConsole() {
        this.consoleOpen = !this.consoleOpen;
        if (this.consoleOpen) this.scrollConsole();
      },
      // Below 640px the sidebar is nearly the window's width, so it and the
      // floor panel take turns there.
      _narrow() { try { return !window.matchMedia('(min-width: 640px)').matches; } catch (e) { return false; } },
      // The footer's tap or the ring's circle: the view shown last, the first subject when
      // none has shown or what it held has ended since (a Peek put away, a
      // probe taken off).
      openPanel() {
        let tab = this.FLOOR_ALIAS[this.bottomLast] || this.bottomLast || this.FLOOR_HOME;
        if (!this.FLOOR_SUBJECTS.includes(tab) && !this.FLOOR_TOOLS.includes(tab)) tab = this.FLOOR_HOME;
        if ((tab === 'peek' && !this.peekHosted) || (tab === 'probe' && !this.probeArmed)) tab = this.FLOOR_HOME;
        if (tab === 'notes') return this.openNotes();
        this.openFloor(tab);
      },
      // The floor panel's subjects, in the bar's and the track's order, and
      // its tools, on its footer. FRONT and COMMENT are names from
      // before 2026-12-06 that a caller may still pass: Front's sections are
      // the subjects now, so it opens New, and Comment is Notes. PAGE names
      // the page pill's view, whose key is still `branches`.
      // RECENT and RENDERS name the Renders page, which New took in on
      // 2026-12-08 (PAGES_BODY), so they open New.
      FLOOR_SUBJECTS: FLOOR_VIEWS.map(v => v.key),
      // Where the panel opens when nothing names a view: the page pill's
      // page, first on the strip, with New second (the owner, 2026-12-15:
      // "Yes we should land it"). A remembered floor or ?floor=new still opens
      // the view it names.
      FLOOR_HOME: 'branches',
      FLOOR_TOOLS: ['console', 'probe', 'notes', 'peek'],
      FLOOR_ALIAS: { front: 'new', comment: 'notes', recent: 'new', renders: 'new', calls: 'new', topics: 'threads', page: 'branches', files: 'search' },
      openFloor(tab) {
        tab = this.FLOOR_ALIAS[tab] || tab;
        if (!this.FLOOR_SUBJECTS.includes(tab) && !this.FLOOR_TOOLS.includes(tab)) tab = this.FLOOR_HOME;
        if (!this.bottom) this._bottomRead();
        this.bottomBuilt = true;
        this.bottom = tab;
        if (this.open && this._narrow()) this.close();
      },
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
      floorSearchBusy: false, floorSearchRan: false, floorSearchNote: '', floorSearchCap: 50,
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
      _floorSearchSeq: 0,
      get floorSearchGroupDef() { return this.floorSearchGroups.find(g => g.key === this.floorSearchGroup) || {}; },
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
      get floorSearchSpec() {
        const files = this.floorSearchGroup === 'files';
        return { q: this.floorSearchRanQ, group: this.floorSearchGroup, repo: this.floorSearchRepo,
                 ref: this.floorSearchRef.trim(), path: this.floorSearchPath, file: files ? this.floorSearchSel : '' };
      },
      async _floorSearchKit() {
        if (!window.SearchGroups) await this._selfLoad('kits/search-groups.js', () => !!window.SearchGroups);
        if (window.SearchGroups && !this.floorSearchGroups.length) this.floorSearchGroups = window.SearchGroups.GROUPS;
      },
      // The panel opened on the page with a query, a group and a scope: the
      // app's goSearch (the sidebar finder's Enter and dropdown, every view's
      // hand-off), floorFilesOpen and an address. A query runs at once; Files
      // with an empty box lists the scope's folder, the page's own repository
      // when nothing names one.
      async floorSearchOpen({ q = '', group = '', repo = '', ref = '', path = '', file = '' } = {}) {
        await this._floorSearchKit();
        const G = window.SearchGroups;
        if (group) this.floorSearchGroup = G && G.byKey(group) ? group : (G ? G.groupOf(group) : 'files');
        this.floorSearchQ = String(q || '');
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
        this.$nextTick?.(() => {
          const row = [...(this.$root?.querySelectorAll?.('[data-fab-search-hit][data-kind="file"]') || [])].find(el => el.dataset.path === this.floorSearchSel);
          row?.scrollIntoView?.({ block: 'nearest' });
        });
      },
      _floorSearchReset() {
        ++this._floorSearchSeq;
        this.floorSearchAll = []; this.floorSearchTotal = 0; this.floorSearchRan = false; this.floorSearchNote = '';
        this.floorSearchBusy = false; this.floorSearchCover = ''; this.floorSearchQuotes = {}; this.floorSearchRanQ = '';
        this.floorSearchReachText = ''; this.floorSearchProgress = ''; this.floorSearchSplit = ''; this.floorSearchStatement = '';
        this.floorSearchWiden = '';
      },
      floorSearchGroupSet(key) {
        if (key === this.floorSearchGroup) return;
        this.floorSearchGroup = key; this.floorSearchKind = ''; this.floorSearchOlder = false; this.floorSearchEveryKind = false;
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
        if (!token && group !== 'policies' && !browse) { this.floorSearchNote = 'Save a GitHub token to search: the indexes are in a private repository.'; return; }
        this.floorSearchBusy = true; this.floorSearchNote = ''; this.floorSearchProgress = '';
        if (fresh) { this.floorSearchAll = []; this.floorSearchQuotes = {}; this.floorSearchKind = ''; this.floorSearchSplit = ''; this.floorSearchWiden = ''; }
        try {
          await this._floorSearchKit();
          if (!window.EstateSearch) await this._selfLoad('kits/estate-search.js', () => !!window.EstateSearch);
          if (!window.EstateSearch) throw new Error('kits/estate-search.js did not load');
          const run = browse ? this._fsBrowse : ({ files: this._fsFiles, sessions: this._fsSessions, chats: this._fsChats,
                                                  policies: this._fsPolicies, lists: this._fsLists, prs: this._fsPrs })[group];
          const res = await run.call(this, q, cap, token, current);
          if (!current()) return;
          this.floorSearchAll = res.rows; this.floorSearchTotal = res.total;
          this.floorSearchNote = res.note || ''; this.floorSearchCover = res.cover || '';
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
        return t.length ? 'indexed ' + this._age(new Date(Math.min(...t)).toISOString()) + ' ago' : '';
      },
      // Files: the names and the words, asked together. The words are the
      // content index's, which holds default branches alone, so a scope that
      // names a branch lists names only and says so.
      async _fsFiles(q, cap, token, current) {
        const ES = window.EstateSearch, repos = this._floorSearchRepos();
        const repo = this.floorSearchRepo, ref = this.floorSearchRef.trim(), under = this.floorSearchPath;
        const wantText = !ref;
        if (!window.FileIndex) await this._selfLoad('kits/file-index.js', () => !!window.FileIndex);
        if (wantText) {
          if (!window.SessionIndex) await this._selfLoad('kits/session-index.js', () => !!window.SessionIndex);
          if (!window.ContentIndex) await this._selfLoad('kits/content-index.js', () => !!window.ContentIndex);
        }
        const registry = this.noteRegistry();
        // The prose kinds by the kit's own groups (Markdown and plain text
        // today); every kind once the reader asks for code and data too.
        const CI = window.ContentIndex;
        const prose = CI && CI.KINDS ? Object.keys(CI.KINDS).filter(k => CI.KINDS[k].group === 'prose') : [];
        const textKinds = this.floorSearchEveryKind || !prose.length ? null : prose;
        const [names, text] = await Promise.all([
          ES.files({ mode: 'names', q, repo, repos, ref, under, registry, token, cap }),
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
                                          sub: d.n.toLocaleString() + (d.n === 1 ? ' file' : ' files'), tip: 'Open ' + d.path + '/' }));
        const fmt = window.Traffic?.fmtBytes;
        // A file is marked by where it opens (FLOOR_HOMES): a page, a doc, a
        // table; code reads in the viewer and goes unmarked.
        const files = res.files.slice(0, cap).map(f => ({ ...this._floorSearchRow({ repo, ref, path: f.path }), dir: '', home: floorHomeOf(f.path).label,
                                                          sub: typeof f.size === 'number' && fmt ? fmt(f.size, '') : '' }));
        const short = String(repo).split('/').pop(), nd = dirs.length, nf = res.files.length;
        return { rows: [...up, ...dirs, ...files], total: up.length + dirs.length + res.files.length,
                 note: res.truncated ? 'GitHub truncated this tree; deep paths may be missing.' : '',
                 cover: short + (ref ? '@' + ref : '') + ':' + (under ? under + '/' : '/') + ' · ' + nd.toLocaleString() + (nd === 1 ? ' folder, ' : ' folders, ')
                   + nf.toLocaleString() + (nf === 1 ? ' file' : ' files') + ', read live. Type to search it.' };
      },
      // Sessions: what was said, from the monthly search index, with each
      // session's own row; the newest FLOOR_SESSION_MONTHS of talk until
      // Search older is tapped.
      async _fsSessions(q, cap, token, current) {
        if (!window.SessionIndex) await this._selfLoad('kits/session-index.js', () => !!window.SessionIndex);
        const older = this.floorSearchOlder;
        const res = await window.EstateSearch.sessions({
          q, registry: this.noteRegistry(), token, older, recent: older ? 0 : this.FLOOR_SESSION_MONTHS,
          onProgress: (p) => { if (current() && p.total) this.floorSearchProgress = 'Reading the index: ' + p.done + ' of ' + p.total + ' months…'; },
        });
        if (!current()) return { rows: [], total: 0 };
        const rows = res.hits.slice(0, cap).map(h => ({
          key: 's:' + h.id, kind: 'session', id: h.id, day: h.day, find: q, icon: 'ph-chat-circle-text', tint: 'text-secondary',
          label: h.title || (h.ask ? String(h.ask).replace(/\s+/g, ' ').slice(0, 100) : h.id),
          sub: h.day || '', note: h.frag || '', tip: 'Opens in the Sessions view above: ' + h.id,
        }));
        const months = res.searched || 0;
        return { rows, total: res.hits.length,
                 note: !res.indexed ? 'No discussion index yet: session rows only.' : res.missing?.length ? 'Discussion index incomplete: ' + res.missing.join(', ') + '.' : '',
                 cover: 'Sessions: what was said in ' + (older ? 'every month' : 'the newest ' + (months === 1 ? 'month' : months + ' months')) + ' of captured talk, and every session\'s title and opening ask.',
                 reach: older ? 'Search the newest month only' : 'Search older months too' };
      },
      // Chats: the archive's catalog summaries, newest FLOOR_CHAT_MONTHS
      // months until Search older is tapped. A hit opens on its provider's
      // site, the one place the conversation itself is.
      async _fsChats(q, cap, token, current) {
        if (!window.chatArchive) await this._selfLoad('kits/chat-archive.js', () => !!window.chatArchive);
        const older = this.floorSearchOlder;
        const res = await window.EstateSearch.chats({
          q, repo: window.__app?.CHATS_REPO || 'mehrlander/chat-histories', token, months: older ? 0 : this.FLOOR_CHAT_MONTHS,
          onProgress: (p) => { if (current() && p.total) this.floorSearchProgress = 'Reading the catalog: ' + p.done + ' of ' + p.total + ' months…'; },
        });
        if (!current()) return { rows: [], total: 0 };
        const rows = res.hits.slice(0, cap).map(h => ({
          key: 'h:' + h.url, kind: 'chat', url: h.url, open: h.open, icon: h.hand ? 'ph-hand-pointing' : 'ph-chats-circle', tint: h.hand ? 'text-primary' : 'text-accent',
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
        const hub = window.PortableAlign?.HUB || 'mehrlander/web-tools';
        const list = await window.EstateSearch.policies({ hub, token: this._savedToken() });
        if (!list) throw new Error('docs/house-policies.md could not be read');
        const ql = q.toLowerCase();
        const hits = list.filter(p => p.names.some(n => n.toLowerCase().includes(ql)) || String(p.title).toLowerCase().includes(ql));
        return { rows: hits.map(p => ({ key: 'p:' + p.id, kind: 'policy', id: p.id, icon: 'ph-tree-structure', tint: 'text-primary', mono: true,
                                        label: 'h:' + p.id, sub: p.group || '', note: p.title, tip: 'Opens in the Docs view\'s Policy tab above' })),
                 total: hits.length };
      },
      // Lists: the Lists view's lists (kits/lists.js, the built-in four and
      // every titled list in the registry's and the hub's lists/), each read
      // once per page; a title match first, then the items whose text holds
      // the query.
      async _fsListsRead(token) {
        if (this._floorLists) return this._floorLists;
        if (!window.Lists) await this._selfLoad('kits/lists.js', () => !!window.Lists);
        const L = window.Lists, reg = this.noteRegistry(), hub = window.PortableAlign?.HUB || 'mehrlander/web-tools';
        const gh = (repo) => new window.GH({ token, repo, ref: 'main' });
        const [builtIns, own, hubs] = await Promise.all([
          Promise.all(L.BUILT_IN.map(b => L.read(gh(reg), b.path).then(r => ({ ...L.describe(b.path, r.header), items: r.items, builtIn: true, repo: reg }), () => null))),
          L.discover(gh(reg)).catch(() => []),
          hub === reg ? [] : L.discover(gh(hub)).catch(() => []),
        ]);
        return (this._floorLists = [...builtIns.filter(Boolean), ...own.map(l => ({ ...l, repo: reg })), ...hubs.map(l => ({ ...l, repo: hub }))]);
      },
      _fsListTab(l) {
        const name = String(l.path).replace(/^lists\//, '').replace(/\.json$/, '');
        if (l.builtIn) return name;
        const k = window.Lists ? window.Lists.slug(name) : name;
        return ['to-do', 'jot', 'pin', 'snag', 'ping', 'note'].includes(k) ? k + '-list' : k;
      },
      async _fsLists(q, cap, token) {
        const lists = await this._fsListsRead(token), ql = q.toLowerCase(), rows = [];
        for (const l of lists) if (String(l.title || '').toLowerCase().includes(ql)) {
          rows.push({ key: 'l:' + l.repo + ':' + l.path, kind: 'list', tab: this._fsListTab(l), icon: 'ph-' + (l.icon || 'list-bullets'), tint: 'text-success',
                      label: l.title, sub: (l.items || []).length + ' items', tip: 'Opens the list in the Lists view above' });
        }
        for (const l of lists) for (const it of (l.items || [])) {
          const text = String(it.text || it.title || '');
          if (!text.toLowerCase().includes(ql)) continue;
          rows.push({ key: 'li:' + l.path + ':' + (it.id || text.slice(0, 40)), kind: 'list', tab: this._fsListTab(l), icon: 'ph-dot-outline', tint: 'text-base-content/50',
                      label: text.replace(/\s+/g, ' ').slice(0, 140), sub: l.title, tip: 'Opens ' + l.title + ' in the Lists view above' });
        }
        return { rows: rows.slice(0, cap), total: rows.length };
      },
      // Pull requests: the open ones the activity cache lists, by title, read
      // at most once every five minutes.
      async _fsPrs(q, cap, token) {
        if (!this._floorActivity || Date.now() - this._floorActivity.at > 300000) {
          const reg = new window.GH({ token, repo: this.noteRegistry(), ref: 'main' });
          const path = window.RepoActivityCache?.CACHE_PATH || 'state/activity.json';
          this._floorActivity = { at: Date.now(), repos: JSON.parse((await reg.get(path)).text).repos || {} };
        }
        const ql = q.toLowerCase(), rows = [];
        for (const [repo, e] of Object.entries(this._floorActivity.repos)) for (const p of (e.openPRs || [])) {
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
      // policy in the Docs view; a list in the Lists view; a pull request's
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
      // THE PANEL FROM AN ADDRESS. The app calls this with what
      // ?floor=<view>&floor.session=<id> names (its readFloorParams): the
      // filter first, so the Pages list opens already narrowed, then the view,
      // New when only a filter was named. A filter that changed while New
      // shows reads the list again at once.
      floorAddress({ tab = '', session = '', at = '', find = '', search = null, files = null } = {}) {
        const changed = this._pagesFilter(session);
        tab = this.FLOOR_ALIAS[tab] || tab || (this.pagesSession ? 'new' : '');
        if (!tab) return;
        // &floor.q= and its keys: the page on that query, group and scope,
        // the named file ringed (floorSearchOpen runs it). The retired Files
        // page's keys (an older app's `files`) are the same scope.
        if (tab === 'search' && (search || files)) {
          search = search || { q: '', group: 'files', ...files };
          const want = [search.q || '', search.group || 'files', search.repo || '', search.ref || '', search.path || '', search.file || ''].join('\n');
          const have = [this.floorSearchRanQ, this.floorSearchGroup, this.floorSearchRepo, this.floorSearchRef.trim(), this.floorSearchPath, this.floorSearchSel].join('\n');
          if (want !== have || this.bottom !== 'search' || !this.floorSearchRan) { this.floorSearchOpen(search); return; }
        }
        // &floor.find=: the find an address names (a retired Search view
        // Finds address lands here), rung, scrolled to and its panel-tip
        // pinned once the list holds it.
        if (tab === 'finds') { this._floorFind = find || ''; if (this.floorFinds.length) this._floorFindApply(); }
        // &floor.at=: the row a reload left from (_floorCarry), rung and
        // scrolled to once the list holds it (_floorAtApply).
        this._floorAt = at || '';
        this._floorAtApply();
        if (this.bottom === tab && changed && tab === 'new') this.loadPages();
        else this.openFloor(tab);
      },
      // Sets the filter, and reports whether it moved. A move empties the
      // session's landed changes until the next read, so one session's rows
      // never show under another's strip.
      _pagesFilter(session) {
        const id = window.RecentRenders ? window.RecentRenders.sessionId(session)
          : ((/([A-Za-z0-9]{12,})\/?$/.exec(String(session || '').trim()) || [])[1] || '');
        if (id === this.pagesSession) return false;
        this.pagesSession = id;
        this.sessionChanges = []; this.sessionAt = 0; this.sessionFor = '';
        this._floorTell();
        return true;
      },
      get pagesFilterLabel() { return this.pagesSession ? 'One session\'s work, open and merged' : 'All work'; },
      // The strip's clear: back to every session's work, and the address with it.
      pagesFilterClear() {
        if (this._pagesFilter('')) this.loadPages();
      },
      // The app keeps the panel's view and filter in its address, as it keeps
      // the dock's; elsewhere there is no address to keep them in.
      _floorTell() { try { window.__app?.floorMoved?.(); } catch (e) {} },
      // Putting the panel away ends a Peek it holds: its cover would
      // otherwise go on taking the page's taps with nowhere to show them. A
      // held probe stays in the Probe tab, waiting for the panel's return.
      closeFloor() {
        if (this.peekHosted && window.Peek?.enabled) window.Peek.disable();
        this.bottom = '';
      },
      // Leaving the Notes tab is what closing the sidebar was while the
      // composer lived in About: the field gives up the focus, so a touch
      // keyboard goes down, and a passage taken and not yet filed is selected
      // again. Coming back marks it once more.
      _bottomChanged(now, was) {
        if (now) this.bottomLast = now;
        // The pill of the view showing comes into reach on the header's
        // sideways strip, wherever the view was opened from.
        if (now) this.$nextTick(() => {
          const pill = this.$root.querySelector('[data-fab-bottom-tabs] [aria-selected="true"]');
          const strip = pill && pill.parentElement;
          if (!strip || !strip.getBoundingClientRect) return;
          const p = pill.getBoundingClientRect(), r = strip.getBoundingClientRect();
          if (p.left < r.left || p.right > r.right - 20) strip.scrollLeft += p.left - r.left - 8;
        });
        if (was === 'notes' && now !== 'notes') {
          const ta = this.$refs.noteTa;
          if (ta && ta.ownerDocument.activeElement === ta) ta.blur();
          this._noteReselect();
        }
        if (now === 'notes' && was !== 'notes' && this.noteTarget) this._noteRepend();
        // LEAVING THE PROBE TAB TURNS THE PROBE OFF, for another tab or for
        // the panel put away, since the tab is now always there to turn it on
        // again (the owner's ask, fab-sidebar-state-y2oe6d question 7). A held
        // trace is being read, so it stays on, in the Probe tab: nothing goes
        // back to the corner (the owner, 2026-12-03).
        if (was === 'probe' && now !== 'probe' && this.probeArmed && !this.probeHeld) this.probeOff();
        if (now === 'notes') this._annSync();
        // Read on opening the tab, and again every RECENT_EVERY while it shows
        // (clockTick); loadRecent skips a read made in the last minute.
        if (now === 'new') this.loadPages();
        if (now === 'threads') this.loadFloorThreads();
        if (!now) this.floorThreadsAt = 0;
        if (now === 'standing') { this.loadStanding(); this.loadRecent(); }
        if (now === 'finds') this.loadFloorFinds();
        // The page opened bare: the page's own repository's root listed.
        if (now === 'search' && !this.floorSearchRan && !this.floorSearchBusy && !this.floorSearchQ.trim() && this.floorSearchGroup === 'files') {
          if (!this.floorSearchRepo) this._floorSearchHome();
          this._floorSearchKit().then(() => { if (!this.floorSearchRan && !this.floorSearchBusy) this.floorSearchRun(); });
        }
        if (now === 'traffic') this._floorTrafficLoad();
        // The Search page takes typing at once with a mouse; on a touch
        // screen a focus would raise the keyboard over the panel unasked.
        if (now === 'search') this._floorSearchKit();
        if (now === 'search') this.$nextTick(() => { try { if (matchMedia('(pointer: fine)').matches) this.$refs.floorSearchInput?.focus({ preventScroll: true }); } catch (e) {} });
        if (now === 'branches') this.loadFloorBranches();
        // The page's page neighbours New on the track, so its scan runs, after
        // a pause, whichever subject the panel opens on.
        else if (now && !was && this.FLOOR_SUBJECTS.includes(now) && this._savedToken()) setTimeout(() => { if (typeof window.GH === 'function') this.loadFloorBranches().catch(() => {}); }, 1500);
        // The subjects share a track, so the neighbours a swipe reveals are
        // read with the one in view; each loader keeps its own guard.
        if (this.FLOOR_SUBJECTS.includes(now)) {
          if (!this.FLOOR_SUBJECTS.includes(was)) {
            this.loadFront();
            if (!this.floorDock) { try { this.floorDock = localStorage.getItem(this._floorDockKey) || ''; } catch (e) {} }
            if (!this.FLOOR_SUBJECTS.includes(this.floorDock) || this.floorDock === now) {
              this.floorDock = '';
              try { localStorage.removeItem(this._floorDockKey); } catch (e) {}
            }
            this.$nextTick(() => this._floorDockPlace());
          } else if (now === this.floorDock) this.floorUndock();
          this._floorTrackTo(now, this.FLOOR_SUBJECTS.includes(was));
        }
        if (!!now !== !!was) {
          if (!now) this.pushTip = null;
          this.panelClock(!!now || this.footerOn);
        }
        // Only the Notes page holds the field noteGrow sizes; its forced
        // layout on every other open held the panel's first frame back.
        if (now === 'notes' || was === 'notes') this.noteViewportFit();
        this._floorTell();
      },

      // ── The New page's open source: the activity cache ─────────────────
      // Rows from the activity cache the app's crawl writes, plus the file
      // lists of the newest few PRs, since the cache keeps only HTML pages.
      // Cost per open: the cache read (none in the app once the Activity view
      // has loaded it, and a 304 on a repeat) and up to RECENT_FILES PR file
      // lists, each stored for the session under the PR's updatedAt, so a
      // second open refetches only a PR that has moved.
      RECENT_FILES: 8,
      // How often the open source is read again while a subject shows, a fresh read
      // past the app's copy, counted down by the ring in the panel's header.
      RECENT_EVERY: 120000,
      _recentFiles: {},
      async loadRecent(force) {
        if (this.recentLoading) return;
        if (!force && this.recentAt && Date.now() - this.recentAt < 60000) return;
        const token = this._savedToken();
        if (!token) {
          this.recentError = 'Save a GitHub token to list recent work: the activity cache is in a private repository.';
          return;
        }
        this.recentLoading = true; this.recentError = '';
        try {
          if (!window.RecentRenders) await this._selfLoad('kits/recent-renders.js', () => !!window.RecentRenders);
          if (!window.RecentRenders) throw new Error('kits/recent-renders.js did not load');
          if (!window.GuideRender) await this._needGuideKit();
          const R = window.RecentRenders;
          const repos = await this._recentActivity(token, force);
          this._recentRepos = repos;
          this._recentBuild();
          // Narrowed to a session, its own open PRs are the ones worth a file list.
          const mine = this.pagesSession && 'https://claude.ai/code/session_' + this.pagesSession;
          const open = mine ? R.prs(repos).filter(pr => pr.sessions.includes(mine)) : R.prs(repos);
          await this._recentEnrich(open.slice(0, this.RECENT_FILES), token);
          this._recentBuild();
          this.recentAt = Date.now();
          this._recentStatuses(token, force).catch(() => {});
        } catch (e) {
          this.recentError = 'Could not read the activity cache: ' + (e?.message || e);
        } finally { this.recentLoading = false; }
      },
      // The estate's copy when the app has one loaded (the Activity view's own
      // read), else one read of the registry's file.
      _estate() {
        try {
          const el = document.querySelector('[x-data^="estate("]');
          return (el && window.Alpine?.$data?.(el)) || null;
        } catch (e) { return null; }
      },
      async _recentActivity(token, force) {
        const est = this._estate();
        if (!force && est && est.activity && Object.keys(est.activity).length) return est.activity;
        const A = window.RepoActivityCache;
        const reg = new window.GH({ token, repo: this.noteRegistry(), ref: 'main' });
        const r = await reg.get(A?.CACHE_PATH || 'state/activity.json', force ? window.GH.FRESH : {});
        return JSON.parse(r.text).repos || {};
      },
      async _recentEnrich(prs, token) {
        const R = window.RecentRenders;
        await Promise.all(prs.map(async pr => {
          const key = R.filesKey(pr);
          if (this._recentFiles[key]) return;
          const store = 'wt:recentFiles:' + key;
          try {
            const held = sessionStorage.getItem(store);
            if (held) { this._recentFiles[key] = JSON.parse(held); return; }
          } catch (e) {}
          try {
            const gh = new window.GH({ repo: pr.repo, token });
            const files = await gh.req('pulls/' + pr.number + '/files?per_page=100');
            const paths = (files || []).filter(f => f.status !== 'removed').map(f => f.filename);
            this._recentFiles[key] = paths;
            try { sessionStorage.setItem(store, JSON.stringify(paths)); } catch (e) {}
          } catch (e) { /* the row keeps its cached pages */ }
        }));
      },
      _recentRepos: null,
      // The newest card by push time, which the header's clock reads.
      get recentLatest() {
        return this.recentCards.reduce((a, c) => (!a || (c.updatedAt || '') > (a.updatedAt || '') ? c : a), null);
      },
      get clockTime() {
        try { return new Date(this.clockNow).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); } catch (e) { return ''; }
      },
      // Minutes, hours or days since a time, against the ticking clock rather
      // than the moment of the read, so the age moves while the panel is up.
      // Seconds count under five minutes, while the age is fresh enough that
      // they say something.
      clockAgo(iso) {
        const ms = this.clockNow - Date.parse(iso || '');
        if (!(ms >= 0)) return '';
        const s = Math.floor(ms / 1000), m = Math.floor(s / 60);
        return s < 60 ? s + ' s ago' : m < 5 ? m + ' min ' + (s % 60) + ' s ago'
          : m < 60 ? m + ' min ago' : m < 1440 ? Math.floor(m / 60) + ' h ago' : Math.floor(m / 1440) + ' d ago';
      },
      // The share of RECENT_EVERY left before the Recent tab's next read, 100
      // just after a read and 0 when it is due, for the ring.
      get recentDue() {
        const left = this.RECENT_EVERY - (this.clockNow - this._recentBase());
        return Math.max(0, Math.min(100, Math.round(100 * left / this.RECENT_EVERY)));
      },
      get recentDueIn() {
        const s = Math.max(0, Math.ceil((this.RECENT_EVERY - (this.clockNow - this._recentBase())) / 1000));
        return s >= 60 ? Math.floor(s / 60) + ' min ' + (s % 60) + ' s' : s + ' s';
      },
      // The last read, or the last timed try at one, so a read that fails
      // waits a full RECENT_EVERY before the next try rather than a second.
      _recentTry: 0,
      _recentBase() { return Math.max(this.recentAt, this._recentTry); },
      clockTick() {
        this.clockNow = Date.now();
        if (!this.FLOOR_SUBJECTS.includes(this.bottom) || !this.recentAt || this.recentLoading) return;
        if (this.clockNow - this._recentBase() < this.RECENT_EVERY) return;
        this._recentTry = this.clockNow;
        this.loadRecent(true);
        this.floorRefresh(true);
      },
      panelClock(on) {
        if (on && !this.clockOn) this.clockNow = this._clockFrom = Date.now();
        this.clockOn = !!on;
        if (!on) this.pushTip = null;
      },
      // THE PAGE MAKES ROOM FOR THE FOOTER: the body's bottom padding grows
      // by the header's height and the safe area. Tailwind's border-box
      // sizing keeps a body sized to the window (h-dvh, h-screen) at that
      // size, so its last row ends above the footer; a body that grows with
      // its content gains that much scroll. The page's own padding is kept
      // under it, and given back when the footer goes (on false).
      _footerPad(on = this.footerOn) {
        const b = document.body;
        if (!b) return;
        if (this._padWas == null) {
          if (!on) return;
          this._padWas = b.style.paddingBottom;
          try { this._padBase = getComputedStyle(b).paddingBottom || '0px'; } catch (e) { this._padBase = '0px'; }
        }
        if (!on) {
          b.style.paddingBottom = this._padWas; this._padWas = null; this.footerLift = 0;
          if (this._footerResize) window.removeEventListener('resize', this._footerResize);
          this._footerResize = null;
          return;
        }
        const head = this.$root.querySelector('[data-fab-bottom-head]');
        let h = head ? Math.round(head.getBoundingClientRect().height) : 0;
        if (!h) { try { h = window.matchMedia('(pointer: coarse)').matches ? 30 : 26; } catch (e) { h = 26; } }
        let safe = 0;
        try {
          const probe = document.createElement('div');
          probe.style.cssText = 'position:fixed;visibility:hidden;height:env(safe-area-inset-bottom,0px)';
          b.appendChild(probe); safe = probe.offsetHeight || 0; probe.remove();
        } catch (e) {}
        this.footerLift = h + safe;
        b.style.paddingBottom = 'calc(' + this._padBase + ' + ' + h + 'px + env(safe-area-inset-bottom, 0px))';
        if (!this._footerResize) {
          this._footerResize = () => this._footerPad();
          window.addEventListener('resize', this._footerResize);
        }
      },
      // The seconds dot's angle: a tenth of a turn for each second since the
      // panel opened, so it only ever turns forward.
      get clockSpin() {
        return Math.max(0, Math.round((this.clockNow - this._clockFrom) / 1000)) * 36;
      },
      // An age in the fewest characters that still say it: 45s and 4m 12s
      // while under five minutes, then 42m, 3h and 2d. clockAgo is the
      // sentence form, which the panel-tip uses.
      clockAge(iso) {
        const ms = this.clockNow - Date.parse(iso || '');
        if (!(ms >= 0)) return '';
        const s = Math.floor(ms / 1000), m = Math.floor(s / 60);
        return s < 60 ? s + 's' : m < 5 ? m + 'm ' + (s % 60) + 's'
          : m < 60 ? m + 'm' : m < 1440 ? Math.floor(m / 60) + 'h' : Math.floor(m / 1440) + 'd';
      },
      // The card the push panel-tip reads: the newest, as the age shows it.
      get pushTipCard() { return this.pushTip ? this.recentLatest : null; },
      // The panel-tip opens above the header where the page has room, else
      // below it, from the age's left edge, and on a phone takes the width
      // inside a 16px gutter.
      async pushTipToggle(el) {
        if (this.pushTip) { this.pushTip = null; return; }
        if (!this._pushTipWired) {
          this._pushTipWired = true;
          try { await this._selfLoad('kits/panel-tip.js', () => !!window.PanelTip); } catch (e) {}
        }
        const a = el.getBoundingClientRect(), g = 16, w = Math.min(360, window.innerWidth - 2 * g);
        const above = a.top - 8, below = window.innerHeight - a.bottom - 8;
        this.pushTipClose = window.PanelTip ? window.PanelTip.closeHTML(true) : '';
        this.pushTip = { w, x: Math.max(g, Math.min(a.left - 8, window.innerWidth - w - g)), y: a.bottom + 4, mh: Math.max(above, below), up: above > below };
        this.$nextTick(() => {
          const t = document.querySelector('[data-fab-push-tip]');
          if (!t || !this.pushTip) return;
          if (this.pushTip.up) this.pushTip.y = Math.max(8, a.top - 4 - t.offsetHeight);
          if (t._fabWired || !window.PanelTip) return;
          t._fabWired = true;
          window.PanelTip.wire(t, { onClose: () => { this.pushTip = null; }, except: ['[data-fab-push-age]'], stale: false });
        });
      },
      // THE NEW LIST (PAGES_BODY): a row per change, an open or merged pull
      // request with the pages it changed as items (kits/recent-renders.js
      // changes()), newest first, in bands by the local day of the change.
      get pagesOut() {
        // The reactive sources are read before the kit check, so an
        // evaluation made before kits/recent-renders.js loads still tracks
        // them: the app header's count (pagesUnreviewed) has no clock of its
        // own to re-read it, as this page has (clockNow).
        const repos = this._recentRepos, files = this._recentFiles, seen = this._recentSeenAt;
        const R = window.RecentRenders;
        if (!R || !R.changes) return { rows: [] };
        const cite = this.newsCite;
        const session = this.pagesSession;
        const merged = (session ? (this.sessionFor === session ? this.sessionChanges : []) : this.mergedChanges).map(m => {
          const h = cite.get(m.pr);
          return { ...m, line: h ? String(h.line || '').replace(/`/g, '') : '', hkey: h ? h.key : '' };
        });
        const out = R.changes(repos || {}, { files, seen, merged, renderable: true, session });
        const tones = this.repoTones;
        for (const r of out.rows) for (const t of r.items) if (t.kind === 'app' && !t.tone && tones[t.repo]) t.tone = tones[t.repo];
        return out;
      },
      get pageRows() { return this.pagesOut.rows; },
      // Every row's items, the pages the changes reach: what the labels,
      // the plans and the Docs view's count are read for.
      get pageItems() { return this.pageRows.flatMap(r => r.items); },
      get pageBands() {
        const rows = this.pageRows;
        const day = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
        const today = day(this.clockNow || Date.now()), DAY = 86400000;
        const BANDS = [['today', 'Today', today], ['yesterday', 'Yesterday', today - DAY], ['week', 'This week', today - 6 * DAY], ['earlier', 'Earlier', -Infinity]];
        const out = BANDS.map(([key, label]) => ({ key, label, rows: [] }));
        for (const r of rows) {
          const t = Date.parse(r.at || '') || 0, at = t ? day(t) : -Infinity;
          out[BANDS.findIndex(([, , from]) => at >= from)].rows.push(r);
        }
        return out.filter(b => b.rows.length);
      },
      get pagesLoading() { return this.recentLoading || this.newsLoading || this.mergedLoading; },
      get pagesAt() {
        const other = this.pagesSession ? this.sessionAt : this.mergedAt;
        return this.recentAt && other ? Math.max(this.recentAt, other) : 0;
      },
      // Either source alone still draws its rows; the page says what failed
      // only when neither has read.
      get pagesError() {
        if (this.pageRows.length) return '';
        return this.recentError || this.mergedError;
      },
      // The open source (the activity cache) first, since its repos are the
      // ones the merged search covers, with the headlines beside it; then the
      // merged search, at most once a minute; then the labels and tones of the
      // repos the rows name.
      async loadPages(force) {
        await Promise.all([this.loadRecent(force), this.loadNews(force)]);
        const token = this._savedToken();
        if (!token) { this.mergedError = 'Save a GitHub token to list merged pull requests: the activity cache that names the repos is in a private repository.'; return; }
        // Narrowed to a session, its landed work stands in for the merged
        // search, read at most once a minute for the same session.
        if (this.pagesSession) {
          const s = this.pagesSession;
          if (!this.mergedLoading && (force || this.sessionFor !== s || !this.sessionAt || Date.now() - this.sessionAt >= 60000)) {
            await this._sessionLoad(s, token).catch((e) => { this.mergedError = 'Could not search this session\'s commits on main: ' + (e?.message || e); });
          }
        } else if (!this.mergedLoading && (force || !this.mergedAt || Date.now() - this.mergedAt >= 60000)) {
          await this._mergedLoad(token).catch((e) => { this.mergedError = 'Could not search merged pull requests: ' + (e?.message || e); });
        }
        await this._labelsFill(token).catch(() => {});
        await this._walkShapesFill(token).catch(() => {});
        this._floorAtApply();
      },
      _floorAt: '',
      _floorAtApply() {
        const at = this._floorAt;
        if (!at || !this.pageRows.some(r => r.key === at || r.items.some(t => t.key === at))) return;
        this._floorAt = '';
        this.recentOpened = at;
        this.$nextTick(() => {
          const el = [...(this.$root?.querySelectorAll('[data-fab-page-row], [data-fab-page-pill]') || [])].find(e => e.dataset.key === at);
          try { el?.scrollIntoView?.({ block: 'nearest' }); } catch (e) {}
        });
      },
      // The titles of this app's pages (pages/pages.csv), and each other
      // repo's tone and page titles (its .web-tools.json), for the repos the
      // rows name, each read once per page load.
      async _labelsFill(token) {
        if (!this._hubTitles) this._hubTitles = await this._hubPageTitles(token);
        const repos = [...new Set(this.pageItems.filter(r => r.kind !== 'view' && r.repo !== 'mehrlander/web-tools').map(r => r.repo))]
          .filter(r => !(r in this.repoTitles));
        if (!repos.length) return;
        const got = await Promise.all(repos.map(async r => [await this._repoTone(r), await this._repoPageTitles(r)]));
        this.repoTones = { ...this.repoTones, ...Object.fromEntries(repos.map((r, i) => [r, got[i][0]])) };
        this.repoTitles = { ...this.repoTitles, ...Object.fromEntries(repos.map((r, i) => [r, got[i][1]])) };
      },
      // A row says where its page is: a view by its label; any other page by
      // its title where its repo declares one (pages/pages.csv here, a repo's
      // .web-tools.json pages elsewhere), else by its repo-relative path, with
      // the repo's short name first when it is not this one.
      pageLabel(r) {
        // A change row reads by its pull request: the guide line, else a
        // citing headline, else the title.
        if (r.kind === 'change') return r.summary || r.headline || r.title || this.pagePr(r);
        if (r.kind === 'view') return r.label || '';
        const hub = r.repo === 'mehrlander/web-tools';
        const title = hub ? (this._hubTitles || {})[r.path] : (this.repoTitles[r.repo] || {})[r.path];
        const name = title || r.path;
        return hub ? name : String(r.repo || '').split('/').pop() + ' · ' + name;
      },
      // An open row's pull request, `#n` in this repo and `<repo>#n` elsewhere.
      pagePr(r) {
        const name = String(r.repo || '').split('/').pop();
        return (name === 'web-tools' ? '' : name.replace(/^web-tools-/, '')) + '#' + r.number;
      },
      pageDate(at) {
        const t = Date.parse(at || '');
        if (!Number.isFinite(t)) return '';
        const d = new Date(t);
        return (d.getMonth() + 1) + '/' + d.getDate();
      },
      _recentBuild() {
        this._recentSeenAt = this._recentSeen();
        const out = window.RecentRenders.cards(this._recentRepos || {}, { files: this._recentFiles, seen: this._recentSeenAt });
        this.recentCards = out.cards; this.recentNext = out.next;
        this._recentPlan().catch(() => {});
        this._walkShapesFill(this._savedToken()).catch(() => {});
      },
      _recentSeenAt: {},
      // Which cards this viewer has rendered from, keyed by PR and push, kept
      // in this browser only: a convenience, so a lost store means every card
      // reads as unseen again, nothing worse.
      _recentSeen() {
        try { return JSON.parse(localStorage.getItem('wt:recentSeen') || '{}') || {}; } catch (e) { return {}; }
      },
      _recentMarkSeen(key) {
        const seen = this._recentSeen();
        seen[key] = Date.now();
        const keep = Object.entries(seen).sort((a, b) => b[1] - a[1]).slice(0, 200);
        try { localStorage.setItem('wt:recentSeen', JSON.stringify(Object.fromEntries(keep))); } catch (e) {}
      },
      async openRecentFile(card, path) {
        if (!card || !path) return;
        this._recentMarkSeen(card.key);
        await this.openRecentRow({ key: card.key, repo: card.repo, branch: card.branch, path }, this.recentPlans[card.key + ':' + path]);
        if (this._recentRepos) this._recentBuild();
      },
      // ── The Topics tab ─────────────────────────────────────────────────
      // The `background` branch's commit list under sessions/topics, one request,
      // then each named companion not already held under that commit's time
      // (TOPIC_SESSIONS at most), plus one commit read for a publish whose
      // message names "+N more". Read on opening the tab, at most once a
      // minute, like Recent.
      TOPIC_SESSIONS: 8,
      _topicDocs: {},
      async _watchKits() {
        if (!window.WatchFeed) await this._selfLoad('kits/watch-feed.js', () => !!window.WatchFeed);
        if (!window.WatchFeed) throw new Error('kits/watch-feed.js did not load');
      },
      // ── The headlines: the New page's optional lines ────────────────────
      // The newest two weeks of headlines and the acknowledgements, read on
      // opening the page, at most once a minute. A headline is never a source
      // of rows: it rides under a merged page as one muted line where it
      // cites the pull request that changed the page (newsCite). Without a
      // token the lines cannot be read (the registry is private).
      async loadNews(force) {
        if (this.newsLoading) return;
        if (!force && this.newsAt && Date.now() - this.newsAt < 60000) return;
        const token = this._savedToken();
        if (!token) {
          // No token: the reviews are kept in this browser, and the headlines,
          // in a private repository, are not read.
          if (!this._newsStore) {
            try {
              if (!window.NewMaterial) await this._selfLoad('kits/new-material.js', () => !!window.NewMaterial);
              this._newsStore = window.NewMaterial.reviews({});
              this.newsKind = this._newsStore.kind;
              this.newsReviewed = await this._newsStore.load();
            } catch (e) { /* the rows still show, unmarked */ }
          }
          this.newsError = 'Save a GitHub token to read what is new: the headlines are in a private repository.';
          return;
        }
        this.newsLoading = true; this.newsError = '';
        try {
          if (!window.Headlines) await this._selfLoad('kits/headlines.js', () => !!window.Headlines);
          if (!window.NewMaterial) await this._selfLoad('kits/new-material.js', () => !!window.NewMaterial);
          const gh = new window.GH({ token, repo: this.noteRegistry(), ref: 'main' });
          this._newsStore = window.NewMaterial.reviews({ gh });
          this.newsKind = this._newsStore.kind;
          const [list, reviewed] = await Promise.all([window.Headlines.load({ gh, weeks: 2 }), this._newsStore.load()]);
          this.newsList = list; this.newsReviewed = reviewed || {};
          this.newsAt = Date.now();
        } catch (e) {
          this.newsError = 'Could not read the headlines: ' + (e?.message || e);
        } finally { this.newsLoading = false; }
      },
      // `owner/repo#n` to the newest headline citing it.
      get newsCite() {
        const cite = new Map();
        for (const h of [...this.newsList].sort((a, b) => String(b.date).localeCompare(String(a.date))))
          for (const pr of h.prs || []) if (!cite.has(pr)) cite.set(pr, h);
        return cite;
      },
      // ── The New page's merged source: the search ────────────────────────
      //
      // The pull requests merged in the last MERGED_DAYS days in each repo the
      // activity cache covers, from GitHub's REST search: one query per repo,
      // read MERGED_PER_PAGE at a time for at most MERGED_PAGES pages
      // (_mergedSearch), with each one's merge time (pull_request.merged_at) and the
      // Walkthrough in its guide. Search has its own rate limit, 30 queries a
      // minute with a token, so each repo's answer is kept in this browser for
      // MERGED_TTL (wt:mergedSearch:<owner/repo>). `mergedCappedRepos` names
      // the repos the page limit stopped with more left, `mergedCapped` counts
      // the merged pull requests it left out there, and `mergedPaging` holds
      // each repo's pages and pull requests read.
      //
      // Each pull request's pages are derived from its changed files, never
      // authored. Three kinds, one pill shape: a VIEW of this app (the route
      // table's reading, kits/route-activity.js routesTouched, the light-blue
      // chip the branch view and the estate's branch rows draw for a route),
      // a PAGE of this app (pages/*.html, neutral), and a page of ANOTHER
      // REPO's app, tinted with that repo's own `tone`. A merged pull
      // request's files never change, so each list is fetched once and kept
      // in this browser (wt:prFiles:<owner/repo#n>), MERGED_FETCH at a time.
      MERGED_DAYS: 14,
      MERGED_PER_PAGE: 100,
      MERGED_PAGES: 10,
      MERGED_TTL: 300000,
      MERGED_FETCH: 6,
      mergedLoading: false,
      // One repo's merged pull requests in the window, a page of
      // MERGED_PER_PAGE at a time, newest update first. Paging stops at the
      // first of: a short page (search has no more), a page whose oldest merge
      // falls before the window, the search's own total, or MERGED_PAGES pages
      // (search answers 1000 results at most). An item merged before the
      // window is dropped. `capped` is true when the page limit stopped it
      // with more left; `total` is search's count for the query.
      async _mergedSearch(repo, token) {
        const key = 'wt:mergedSearch:' + repo;
        try {
          const held = JSON.parse(localStorage.getItem(key) || 'null');
          if (held && Date.now() - held.at < this.MERGED_TTL && held.v === 2) return held;
        } catch (e) {}
        const from = Date.now() - this.MERGED_DAYS * 86400000;
        const since = new Date(from).toISOString().slice(0, 10);
        const q = encodeURIComponent('is:pr is:merged merged:>=' + since + ' repo:' + repo);
        const gh = new window.GH({ repo, token });
        const W = window.RecentRenders?.walkthrough || (() => '');
        const S = window.RecentRenders?.summary || (() => '');
        const items = [];
        let total = 0, pages = 0, capped = false;
        for (let page = 1; page <= this.MERGED_PAGES; page++) {
          const res = await gh.req('/search/issues?q=' + q + '&sort=updated&order=desc&per_page=' + this.MERGED_PER_PAGE + '&page=' + page);
          pages = page;
          total = (res && res.total_count) || total;
          const got = ((res && res.items) || []).map(i => ({ number: i.number, title: i.title || '',
            at: (i.pull_request && i.pull_request.merged_at) || i.closed_at || '', walk: W(i.body), summary: S(i.body) }));
          const inWindow = got.filter(i => !(Date.parse(i.at) < from));
          items.push(...inWindow);
          const oldest = Math.min(...got.map(i => Date.parse(i.at)).filter(Number.isFinite));
          if (got.length < this.MERGED_PER_PAGE || oldest < from || (total && page * this.MERGED_PER_PAGE >= total)) break;
          if (page === this.MERGED_PAGES) capped = true;
        }
        const out = { v: 2, at: Date.now(), total, pages, capped, items };
        try { localStorage.setItem(key, JSON.stringify(out)); } catch (e) {}
        return out;
      },
      // The pages one merged pull request's files reach: this app's views
      // and pages/*.html, and another repo's HTML pages. Renderables only
      // (the owner, 2026-12-08); documentation review lives in Docs. The rule
      // is kits/recent-renders.js targets(), which the Walkthrough check
      // (node/walkthrough-check.mjs) reads too.
      _mergedTargets(repo, paths, routes, R) {
        return (R || window.RecentRenders).targets(repo, paths, routes, window.routeActivity);
      },
      async _mergedLoad(token) {
        this.mergedLoading = true; this.mergedError = '';
        try {
          if (!window.GuideRender) await this._needGuideKit();
          const R = window.RecentRenders || (await this._selfLoad('kits/recent-renders.js', () => !!window.RecentRenders), window.RecentRenders);
          const routes = await this._routeManifest(token);
          const repos = Object.keys(this._recentRepos || {});
          const found = await Promise.all(repos.map(repo => this._mergedSearch(repo, token)
            .then(s => ({ repo, s }), () => ({ repo, s: null }))));
          this.mergedCapped = found.reduce((n, f) => n + (f.s && f.s.capped ? Math.max(0, (f.s.total || 0) - f.s.items.length) : 0), 0);
          this.mergedCappedRepos = found.filter(f => f.s && f.s.capped).map(f => f.repo);
          this.mergedPaging = Object.fromEntries(found.filter(f => f.s).map(f => [f.repo, { pages: f.s.pages, prs: f.s.items.length, total: f.s.total, capped: !!f.s.capped }]));
          const list = found.flatMap(f => ((f.s && f.s.items) || []).map(i => ({ ...i, repo: f.repo, pr: f.repo + '#' + i.number })));
          const out = [];
          for (let i = 0; i < list.length; i += this.MERGED_FETCH) {
            await Promise.all(list.slice(i, i + this.MERGED_FETCH).map(async (m) => {
              let paths;
              try { paths = await this._prFiles(m.pr, token); } catch (e) { return; }
              // `paths` too: the Branches page reads which merged PRs changed its page.
              out.push({ pr: m.pr, repo: m.repo, number: m.number, at: m.at, title: m.title, walk: m.walk, summary: m.summary || '',
                         paths, targets: this._mergedTargets(m.repo, paths, routes, R) });
            }));
          }
          out.sort((a, b) => String(b.at).localeCompare(String(a.at)));
          this.mergedChanges = out;
          this.mergedAt = Date.now();
          this._recentPlan().catch(() => {});
        } finally { this.mergedLoading = false; }
      },
      // ONE SESSION'S LANDED WORK, for the addressed filter. GitHub's commit
      // search indexes default branches alone, so one search on the session's
      // Claude-Session trailer, across every owner the activity cache names,
      // answers with exactly its commits that landed, newest first; the newest
      // SESSION_COMMITS are read. Each commit's merged pull request
      // (commits/<sha>/pulls) is one request, kept in this browser under its
      // sha, since a landed commit's pull request cannot change; that pull
      // request's pages are then read as the merged search's are (_prFiles,
      // _mergedTargets), so a row carries its guide line and Walkthrough. A
      // commit no pull request brought in is read at the commit. What is still
      // on an open branch comes from the activity cache, as it does for everyone's.
      SESSION_COMMITS: 40,
      async _sessionLoad(session, token) {
        this.mergedLoading = true; this.mergedError = '';
        try {
          if (!window.GuideRender) await this._needGuideKit();
          const R = window.RecentRenders || (await this._selfLoad('kits/recent-renders.js', () => !!window.RecentRenders), window.RecentRenders);
          const routes = await this._routeManifest(token);
          const repos = this._recentRepos || {};
          const owners = [...new Set(Object.keys(repos).map(r => r.split('/')[0]).filter(Boolean))];
          const q = R.sessionQuery(session, owners.length ? owners : ['mehrlander']);
          if (!q) return;
          const gh = new window.GH({ repo: Object.keys(repos)[0] || 'mehrlander/web-tools', token });
          const found = await gh.req('/search/commits?q=' + encodeURIComponent(q) + '&sort=committer-date&order=desc&per_page=100');
          const commits = ((found && found.items) || []).map(c => ({
            repo: c.repository?.full_name || '', sha: c.sha,
            at: c.commit?.committer?.date || c.commit?.author?.date || '',
            subject: String(c.commit?.message || '').split('\n')[0] }))
            .filter(c => c.repo && c.sha).slice(0, this.SESSION_COMMITS);
          const pulls = {};
          for (let i = 0; i < commits.length; i += this.MERGED_FETCH) {
            await Promise.all(commits.slice(i, i + this.MERGED_FETCH).map(async c => {
              try { pulls[c.sha] = await this._commitPulls(c, token, R); } catch (e) { /* the commit lists nothing this read */ }
            }));
          }
          const { prs, loose } = R.landed(commits, pulls);
          const out = [];
          for (let i = 0; i < prs.length; i += this.MERGED_FETCH) {
            await Promise.all(prs.slice(i, i + this.MERGED_FETCH).map(async m => {
              let paths;
              try { paths = await this._prFiles(m.pr, token); } catch (e) { return; }
              out.push({ ...m, targets: this._mergedTargets(m.repo, paths, routes, R) });
            }));
          }
          await Promise.all(loose.map(async c => {
            let paths;
            try { paths = await this._commitFiles(c, token); } catch (e) { return; }
            out.push({ pr: c.repo + '@' + c.sha, repo: c.repo, number: null, at: c.at, title: c.subject,
                       walk: '', summary: c.subject, targets: this._mergedTargets(c.repo, paths, routes, R) });
          }));
          out.sort((a, b) => String(b.at).localeCompare(String(a.at)));
          if (this.pagesSession !== session) return;
          this.sessionChanges = out; this.sessionFor = session;
          this.sessionAt = Date.now();
          this._recentPlan().catch(() => {});
        } finally { this.mergedLoading = false; }
      },
      // The merged pull requests a landed commit came in by, shaped for
      // RecentRenders.landed, kept in this browser under the commit's sha.
      async _commitPulls(c, token, R) {
        const key = 'wt:commitPulls:' + c.sha;
        try { const held = localStorage.getItem(key); if (held) return JSON.parse(held); } catch (e) {}
        const list = await new window.GH({ repo: c.repo, token }).req('commits/' + c.sha + '/pulls');
        const out = (Array.isArray(list) ? list : []).filter(p => p && p.merged_at).map(p => ({
          number: p.number, title: p.title || '', at: p.merged_at, walk: R.walkthrough(p.body), summary: R.summary(p.body) }));
        try { localStorage.setItem(key, JSON.stringify(out)); } catch (e) {}
        return out;
      },
      // A landed commit's files, for one no pull request brought in.
      async _commitFiles(c, token) {
        const key = 'wt:commitFiles:' + c.sha;
        try { const held = localStorage.getItem(key); if (held) return JSON.parse(held); } catch (e) {}
        const d = await new window.GH({ repo: c.repo, token }).req('commits/' + c.sha);
        const paths = ((d && d.files) || []).filter(f => f.status !== 'removed').map(f => f.filename);
        try { localStorage.setItem(key, JSON.stringify(paths)); } catch (e) {}
        return paths;
      },
      async _prFiles(pr, token) {
        const key = 'wt:prFiles:' + pr;
        try { const held = localStorage.getItem(key); if (held) return JSON.parse(held); } catch (e) {}
        const m = /^([^#]+)#(\d+)$/.exec(pr);
        if (!m) return [];
        const gh = new window.GH({ repo: m[1], token });
        const files = await gh.req('pulls/' + m[2] + '/files?per_page=100');
        const paths = (files || []).filter(f => f.status !== 'removed').map(f => f.filename);
        try { localStorage.setItem(key, JSON.stringify(paths)); } catch (e) {}
        return paths;
      },
      async _routeManifest(token) {
        if (this._routes) return this._routes;
        if (!window.routeActivity) await this._selfLoad('kits/route-activity.js', () => !!window.routeActivity);
        if (!window.Csv) await this._selfLoad('kits/csv.js', () => !!window.Csv);
        const gh = new window.GH({ repo: 'mehrlander/web-tools', token, ref: 'main' });
        const [routes, vocab] = await Promise.all([gh.get('docs/app-routes.csv').then(r => r.text),
          gh.get('docs/vocabularies.csv').then(r => r.text).catch(() => '')]);
        const C = window.Csv;
        this._routes = window.routeActivity.manifest(
          C.rows(routes).map(r => ({ ...r, files: C.list(r.files), tabs: C.list(r.tabs) })), C.rows(vocab));
        return this._routes;
      },
      async _repoTone(repo) {
        try { const m = window.RepoMark ? await window.RepoMark.manifest(repo) : null; return (m && m.tone) || ''; } catch (e) { return ''; }
      },
      // A page pill reads by the page's title, where one is declared: this
      // app's pages by pages/pages.csv, another repo's by the pages its
      // .web-tools.json lists. Without one, the pill keeps the file slug.
      async _hubPageTitles(token) {
        if (this._hubTitles) return this._hubTitles;
        try {
          if (!window.Csv) await this._selfLoad('kits/csv.js', () => !!window.Csv);
          const gh = new window.GH({ repo: 'mehrlander/web-tools', token, ref: 'main' });
          const text = (await gh.get('pages/pages.csv')).text;
          this._hubTitles = Object.fromEntries(window.Csv.rows(text).filter(r => r.href && r.title).map(r => ['pages/' + r.href, r.title]));
        } catch (e) { this._hubTitles = {}; }
        return this._hubTitles;
      },
      async _repoPageTitles(repo) {
        try {
          const m = window.RepoMark ? await window.RepoMark.manifest(repo) : null;
          const out = {};
          for (const pg of (m && Array.isArray(m.pages) ? m.pages : [])) {
            const t = pg && (pg.title || pg.viewLabel);
            if (pg && pg.path && t && !out[pg.path]) out[pg.path] = t;
          }
          return out;
        } catch (e) { return {}; }
      },
      // The pill's look: one shape, coloured by kind. A view wears the route
      // chip's light blue; a page of this app, the page chip's neutral; another
      // repo's app, that repo's tone, or the neutral when it declares none.
      newsPillClass(t) {
        if (t.kind === 'view') return 'bg-primary/10 text-primary hover:bg-primary/20';
        if (t.kind === 'app' && t.tone) return 'bg-' + t.tone + '-500/15 text-' + t.tone + '-800 hover:bg-' + t.tone + '-500/25';
        return 'bg-base-200/80 text-base-content/80 hover:bg-base-300';
      },
      // A tap on a row: in the app, the page opens in the page area through
      // the app's own router, so the launcher, this panel and the sidebar
      // stay as they are and Back returns. A view goes by its ?view= address
      // (newsGo); a walkthrough by the link resolver the app gives a dropped
      // link; any other page, on its branch or on main, by the plan _planOf
      // made for it. Off the app, a view or walkthrough leaves for its
      // address, and a page opens as goTarget re-addresses it.
      async pagesGo(r) {
        if (!r) return;
        // A change row whose PR guide carries a Walkthrough opens it: the
        // change shown step by step on its pages. Without one, the PR's diff
        // on the branch page.
        if (r.kind === 'change') { this.recentOpened = r.key; return this._walkGo(this._changeHref(r), r); }
        if (r.kind === 'view') { this.recentOpened = r.key; return this.newsGo(r); }
        if (r.card) this._recentMarkSeen(r.card.key);
        const row = { key: r.key, repo: r.repo, branch: r.branch, path: r.path };
        await this.openRecentRow(row, r.kind === 'doc' ? await this._planOf(row) : this.recentPlans[r.key]);
        if (r.card && this._recentRepos) this._recentBuild();
      },
      // WHAT A ROW'S WALKTHROUGH SHOWS (RecentRenders.walkShape): how many
      // steps, and how many land on each kind of place. A link that carries
      // its steps is counted where it stands; a stored one (#look=<id>) is
      // read once from the registry with the reader's token, when the New
      // page loads (loadPages) and whenever the open pull requests' files
      // arrive (_recentBuild), and kept in this browser by id, since a
      // stored walkthrough is written once and never edited. walkShapes maps
      // the walkthrough's address to its shape, or to { error } where it
      // could not be read.
      walkShapes: {},
      walkShapeOf(r) {
        const url = r && r.walk;
        const w = url && this.walkShapes[url];
        return w && !w.error ? w : null;
      },
      // A title-tip's account of a row's walkthrough, with the pull request
      // that carries it: "the walkthrough of #1957: 5 steps: 3 pages, 2 documents".
      walkWords(r) { return window.RecentRenders?.walkWords?.(this.walkShapeOf(r)) || ''; },
      walkWhat(r) {
        const words = this.walkWords(r);
        return 'the walkthrough of ' + this.pagePr(r) + (words ? ', ' + words : '');
      },
      async _walkShapesFill(token) {
        const R = window.RecentRenders;
        if (!R || !R.walkShape) return;
        const asked = this._walkAsked || (this._walkAsked = new Set());
        const urls = [...new Set(this.pageRows.map(r => r.walk).filter(Boolean))]
          .filter(u => !(u in this.walkShapes) && !asked.has(u));
        if (!urls.length) return;
        urls.forEach(u => asked.add(u));
        const KEY = 'fab.walkShape.';
        let reg = null;
        const got = await Promise.all(urls.map(async (url) => {
          const ref = R.walkRef(url);
          if (!ref) return [url, { error: 'not a stored or carried walkthrough' }];
          if (ref.steps) return [url, R.walkShape(ref.steps, ref.page)];
          // A shape kept before stops were recorded (2026-12-10) is read again.
          try { const kept = JSON.parse(localStorage.getItem(KEY + ref.id) || 'null'); if (kept && kept.steps && kept.stops) return [url, kept]; } catch (e) {}
          try {
            reg = reg || new window.GH({ token, repo: this.noteRegistry(), ref: 'main' });
            const rec = JSON.parse((await reg.get(R.walkPath(ref.id))).text);
            const shape = R.walkShape(rec && rec.steps, (rec && rec.page) || ref.page);
            try { localStorage.setItem(KEY + ref.id, JSON.stringify(shape)); } catch (e) {}
            return [url, shape];
          } catch (e) { return [url, { error: e?.message || String(e) }]; }
        }));
        this.walkShapes = { ...this.walkShapes, ...Object.fromEntries(got) };
      },
      // A walkthrough link handed over whole (the dock's changes list): in the
      // app, through the link resolver, so it opens in place; a link the app
      // must load at another build (?use=) carries the floor panel's place.
      _walkGo(url, r) {
        const app = this._appRouter();
        let route = null;
        try { route = app ? app.linkRoute(url, 'drop') : null; } catch (e) {}
        if (app && this._routeStays(route)) { app.openLinkRoute(route); return; }
        if (app && route && route.kind === 'app') { this._go(this._floorCarry(route.href, r)); return; }
        this._go(url);
      },
      // A ROW'S WALKTHROUGH, AT ITS START OR AT ONE STOP (RecentRenders.walkHref):
      // the address re-written so an open pull request's page opens framed at
      // its branch in the page area, and an app address reloads at the
      // branch's build (?use=) only where the pull request changes the app's
      // own code. walkOpen holds which rows show their stops as buttons.
      walkOpen: {},
      walkToggle(r) { if (r) this.walkOpen = { ...this.walkOpen, [r.key]: !this.walkOpen[r.key] }; },
      walkKindOf(id) { return (window.RecentRenders?.WALK_KINDS || []).find(k => k.id === id) || null; },
      walkKindWords(k) { return window.RecentRenders?.walkKindWords?.(k) || ''; },
      // The site root this page is served from, '' off http(s).
      _siteRoot() {
        try { if (/^https?:$/.test(location.protocol)) return new URL('../', location.href).href; } catch (e) {}
        return '';
      },
      // Where a change row's tap goes: its Walkthrough, else its PR's diff on
      // the branch page, written against this page's own site.
      _changeHref(r) {
        if (!r) return '';
        if (r.walk) return this._walkHrefOf(r);
        const R = window.RecentRenders, site = this._siteRoot();
        return R && R.diffHref ? R.diffHref(r.repo, r.number, ...(site ? [site] : [])) : (r.diff || '');
      },
      _changeRoute(r) {
        const app = this._appRouter();
        if (!app) return null;
        try { return app.linkRoute(this._changeHref(r), 'drop'); } catch (e) { return null; }
      },
      _walkHrefOf(r, i = null) {
        const R = window.RecentRenders, url = r && r.walk;
        if (!url || !R || !R.walkHref) return url || '';
        const site = this._siteRoot();
        return R.walkHref(url, i, { stops: this.walkShapeOf(r)?.stops || [], state: r.state, repo: r.repo, branch: r.branch,
          appCode: r.appCode == null ? null : r.appCode, use: new URLSearchParams(location.search).get('use') || '',
          ...(site ? { site } : {}) });
      },
      _walkRouteOf(r, i = null) {
        const app = this._appRouter();
        if (!app) return null;
        try { return app.linkRoute(this._walkHrefOf(r, i), 'drop'); } catch (e) { return null; }
      },
      walkStopGo(r, i) {
        if (!r) return;
        this.recentOpened = r.key;
        this._walkGo(this._walkHrefOf(r, i), r);
      },
      walkStopStays(r, i) { return this._appRouter() ? this._routeStays(this._walkRouteOf(r, i)) : false; },
      walkStopWhere(r, i, st) {
        const d = this._destOfRoute(this._appRouter() ? this._walkRouteOf(r, i) : null);
        return d.lead + 'stop ' + st.n + ' of ' + this.walkWhat(r) + (st.say ? ': ' + st.say : '');
      },
      // THE FLOOR PANEL'S PLACE, CARRIED ACROSS A RELOAD: the address the tab
      // loads gets ?floor= (the panel's tab, so it comes back open on it),
      // &floor.session= (its filter) and &floor.at= (the row tapped, which
      // the panel rings and scrolls to on arrival: floorAddress). The app
      // reads them as readFloorParams does any address's.
      _floorCarry(href, r) {
        try {
          const u = new URL(href, location.href);
          const tab = (this.FLOOR_SUBJECTS || []).includes(this.bottom) ? this.bottom : 'new';
          u.searchParams.set('floor', tab);
          if (this.pagesSession) u.searchParams.set('floor.session', this.pagesSession); else u.searchParams.delete('floor.session');
          if (r && r.key) u.searchParams.set('floor.at', r.key); else u.searchParams.delete('floor.at');
          return u.href;
        } catch (e) { return href; }
      },
      // WHERE A ROW OPENS, SAID ON ITS SURFACE: { mark, name, icon, stays,
      // lead } for the destination chip and the title-tip. `mark` is 'app'
      // (in the Web Tools app's page area), 'repo' (in the page area, a full
      // app of another repository, named by it), 'reload' (the Web Tools app
      // at another build, which reloads the tab, the panel kept open), 'here'
      // (this page re-addresses itself, off the app), 'leave' or 'none'.
      _destOfRoute(route) {
        if (!route) return { mark: 'leave', name: 'Leaves', icon: 'ph-arrow-square-out', stays: false, lead: 'Leaves for ' };
        if (route.kind === 'app' && !route.here) {
          return { mark: 'reload', name: 'Reloads', icon: 'ph-arrows-clockwise', stays: false,
                   lead: 'Reloads the app at another build, the panel kept open: ' };
        }
        const name = route.kind === 'app' ? this._destName(route.href) : 'Web Tools';
        const mark = name === 'Web Tools' ? 'app' : 'repo';
        return { mark, name, icon: mark === 'app' ? 'ph-toolbox' : 'ph-app-window', stays: true,
                 lead: 'Opens in the page area above' + (mark === 'repo' ? ', in ' + name : '') + ': ' };
      },
      // The app a framed address shows: ?app=<repo>[@ref]:<path> names its
      // repository; the hub and anything else is the Web Tools app.
      _destName(href) {
        try {
          const a = new URL(href, location.href).searchParams.get('app') || '';
          const repo = (/^([^/@:]+\/[^/@:]+)(?=[@:])/.exec(a) || [])[1] || '';
          return repo && repo !== 'mehrlander/web-tools' ? repo.split('/').pop() : 'Web Tools';
        } catch (e) { return 'Web Tools'; }
      },
      pageDest(r) {
        const off = { mark: 'leave', name: 'Leaves', icon: 'ph-arrow-square-out', stays: false };
        if (!r) return { mark: 'app', name: '', icon: '', stays: true };
        const app = this._appRouter();
        if (r.kind === 'change') return app ? this._destOfRoute(this._changeRoute(r)) : off;
        if (r.kind === 'view') return app ? this._destOfRoute({ kind: 'app', here: true, href: '' }) : off;
        const p = this.recentPlans[r.key];
        if (!p) return app ? { mark: 'app', name: 'Web Tools', icon: 'ph-toolbox', stays: true } : { mark: 'here', name: 'Here', icon: 'ph-browser', stays: true };
        if (p.open === 'route') return this._destOfRoute(p.route);
        if (p.open === 'file' || p.open === 'docs') return { mark: 'app', name: 'Web Tools', icon: 'ph-toolbox', stays: true };
        if (p.open === 'leave') return this._destOfRoute({ kind: 'app', here: false, href: p.href });
        if (p.open === 'none') return { mark: 'none', name: 'Nowhere', icon: 'ph-prohibit', stays: false };
        return p.stays ? { mark: 'here', name: 'Here', icon: 'ph-browser', stays: true } : off;
      },
      // The chip's colour: the app's primary, another repository's tone, a
      // reload's warning, the leave's muted text.
      pageDestClass(r) {
        const d = this.pageDest(r);
        if (d.mark === 'app') return 'text-primary';
        if (d.mark === 'repo') return r.tone ? 'text-' + r.tone + '-700' : 'text-secondary';
        if (d.mark === 'reload') return 'text-amber-700';
        return 'text-base-content/60';
      },
      // Read by the rows: a page whose plan is not in yet draws as staying,
      // which is where every page in the app lands. A view stays in the app.
      pageStays(r) { return !r || this.pageDest(r).stays; },
      pageWhere(r) {
        if (!r) return '';
        if (r.kind === 'view' || r.kind === 'change') {
          const what = r.kind === 'view' ? r.title : r.walk ? this.walkWhat(r) : 'the diff of ' + this.pagePr(r);
          if (!this._appRouter()) return 'Leaves for the app: ' + what;
          return (r.kind === 'view' ? 'Opens in the page area above: ' : this.pageDest(r).lead) + what;
        }
        const p = this.recentPlans[r.key];
        return (p && !p.stays ? 'Leaves for ' : 'Opens in ') + (p ? p.where : 'the page area above') + ': ' + r.path;
      },
      async newsGo(t) {
        const app = this._appRouter();
        if (t.kind === 'view') {
          // In the app, the view's address is pushed onto this page's own,
          // its build (?use=) kept, and the app routes to it, as a file row
          // does in openRecentRow.
          if (app && typeof app.restoreFromUrl === 'function') {
            const q = new URLSearchParams({ view: t.id.slice(5) });
            const use = new URLSearchParams(location.search).get('use');
            if (use) q.set('use', use);
            app.floorParams?.(q);
            history.pushState(null, '', location.pathname + '?' + q.toString());
            app.restoreFromUrl();
            return;
          }
          this._go(t.url);
          return;
        }
        await this.openRecentRow({ key: t.key || 'news:' + t.id, repo: t.repo, branch: 'main', path: t.path });
      },
      // A New page row's review key, its pull request and last change, so a
      // later push shows it again. `change ` keeps it apart from a headline's
      // key (`headline <week>/<id>`) in the same store. A mark made before
      // 2026-12-16, when a row was a page, read `page <page row key> <at>`;
      // a change counts as reviewed too when every page row it replaces
      // (`was`, recent-renders.js changes()) carries such a mark.
      pageReviewKey(r) { return 'change ' + r.id + ' ' + (r.at || ''); },
      pageReviewed(r) {
        const m = this.newsReviewed;
        if (m[this.pageReviewKey(r)]) return true;
        return !!(r.was && r.was.length && r.was.every(k => m['page ' + k + ' ' + (r.at || '')]));
      },
      // The rows the header's sparkle counts (app/index.html, newCount).
      get pagesUnreviewed() { return this.pageRows.filter(r => !this.pageReviewed(r)); },
      // A row reviewed acknowledges the headline riding under it too.
      pagesReview(rows) {
        const keys = rows.flatMap(r => [this.pageReviewKey(r), ...(r.hkey && !this.newsReviewed[r.hkey] ? [r.hkey] : [])]);
        return this.newsAck(keys.map(key => ({ key })));
      },
      // Acknowledge lines: shown at once, then written; a failed write puts
      // them back and says why.
      async newsAck(rows) {
        if (!this._newsStore || !rows.length) return;
        const keys = rows.map(h => h.key), at = new Date().toISOString(), was = this.newsReviewed;
        this.newsReviewed = { ...was, ...Object.fromEntries(keys.map(k => [k, was[k] || at])) };
        this.newsBusy = true;
        try { this.newsReviewed = { ...this.newsReviewed, ...await this._newsStore.add(keys) }; }
        catch (e) {
          this.newsReviewed = was;
          this.newsError = 'Not saved as acknowledged: ' + (e?.message || e);
        } finally { this.newsBusy = false; }
      },
      watchTurnPage(short, turn) { return window.WatchFeed?.turnPage(short, turn) || ''; },
      get topicFlagGroups() { return window.WatchFeed?.flagGroups ? window.WatchFeed.flagGroups(this.topicFlags) : []; },
      // Who an open topic waits on, as the Sessions view marks it
      // (kits/repo-sessions-cache.js statusMark), loaded with the topics.
      waitsMark(on) {
        const m = window.RepoSessionsCache?.statusMark?.({ status: 'open', waits_on: on });
        return m || { icon: 'ph-hourglass-medium', tip: on ? 'Waits on ' + on : 'Open' };
      },
      // A topic in the Sessions view's topic filter (&topic=): in the app,
      // through its router, so Back returns; elsewhere, the app's address.
      topicHref(name) { return 'https://mehrlander.github.io/web-tools/app/?view=sessions&topic=' + encodeURIComponent(name); },
      topicGo(name) {
        const app = this._appRouter();
        if (app && typeof app.restoreFromUrl === 'function') {
          const q = new URLSearchParams({ view: 'sessions', topic: name });
          const use = new URLSearchParams(location.search).get('use');
          if (use) q.set('use', use);
          history.pushState(null, '', location.pathname + '?' + q.toString());
          app.restoreFromUrl();
          return;
        }
        this._go(this.topicHref(name));
      },
      // A hub page by absolute address: in the app, through recentGoPage so it
      // opens in the page area; anything else, this window goes there.
      watchGo(url) {
        const base = 'https://mehrlander.github.io/web-tools/';
        if (url && url.startsWith(base) && !url.slice(base.length).startsWith('app/')) return this.recentGoPage(url.slice(base.length));
        if (url) this._go(url);
      },
      // The companions the background branch's newest commits name, newest
      // first: [{ name, short, path, at }].
      async _topicIndex(token, force, cap) {
        const W = window.WatchFeed;
        const reg = new window.GH({ token, repo: this.noteRegistry(), ref: 'background' });
        const commits = await reg.req('commits?sha=background&path=sessions/topics&per_page=30', force ? window.GH.FRESH : {});
        const { names, partial } = W.topicNames(commits, { cap: 30 });
        const floor = names[Math.min(cap, names.length) - 1]?.at || '';
        const more = partial.filter(p => p.at >= floor).slice(0, 3);
        await Promise.all(more.map(async p => {
          try {
            const c = await reg.req('commits/' + p.sha);
            for (const path of W.pathsIn(c?.files)) {
              const name = path.split('/').pop().replace(/\.json$/, '');
              if (!names.some(n => n.name === name)) names.push({ name, short: W.shortOf(name), path, at: p.at });
            }
          } catch (e) { /* the message's own name stands */ }
        }));
        names.sort((a, b) => (b.at || '').localeCompare(a.at || ''));
        return { reg, names };
      },
      // One companion, held for the page under its path and commit time, so a
      // second read fetches only a companion the daemon has rewritten since.
      async _topicDoc(reg, n) {
        const key = n.path + '@' + n.at;
        if (this._topicDocs[key]) return this._topicDocs[key];
        const doc = JSON.parse((await reg.get(n.path)).text);
        this._topicDocs[key] = doc;
        return doc;
      },
      async loadTopics(force) {
        if (this.topicsLoading) return;
        if (!force && this.topicsAt && Date.now() - this.topicsAt < 60000) return;
        const token = this._savedToken();
        if (!token) { this.topicsError = 'Save a GitHub token to read the topic summaries: they are in a private repository.'; return; }
        this.topicsLoading = true; this.topicsError = '';
        try {
          await this._watchKits();
          if (!window.RepoSessionsCache) await this._selfLoad('kits/repo-sessions-cache.js', () => !!window.RepoSessionsCache).catch(() => {});
          if (!window.AuthoredTip) await this._selfLoad('kits/authored-tip.js', () => !!window.AuthoredTip).catch(() => {});
          const W = window.WatchFeed;
          const { reg, names } = await this._topicIndex(token, force, this.TOPIC_SESSIONS);
          const docs = await Promise.all(names.slice(0, this.TOPIC_SESSIONS).map(n =>
            this._topicDoc(reg, n).then(d => { const s = W.session(d, { at: n.at }); if (s) s.path = n.path; return s; }).catch(() => null)));
          this.topicSessions = this._byLastActivity(docs.filter(Boolean));
          this.topicFlags = W.flagFeed(this.topicSessions);
          this._topicStatusFrom(this.topicSessions);
          this.topicsAt = Date.now();
          this._topicLastActivity(token, force);
        } catch (e) {
          this.topicsError = 'Could not read the topic summaries: ' + (e?.message || e);
        } finally { this.topicsLoading = false; }
      },
      // ── Authored labels from the companions ──────────────────────────────
      // The Gemini daemon wrote the session titles and turn headlines the
      // Front dock's Summarized rows show. Each shows the tip
      // kits/authored-tip.js composes: kind, author, companion and time.
      _authoredTip(kind, o) { return window.AuthoredTip ? window.AuthoredTip.tip(kind, o) : { lead: '', icon: '', text: '' }; },
      _authoredWhen(iso) { return window.AuthoredTip ? window.AuthoredTip.when(iso) : String(iso || ''); },
      _topicSource(s) { return (s?.path || 'sessions/topics/…') + ' on background'; },
      topicTitleTip(s) {
        return this._authoredTip('session', { author: 'the Gemini daemon', what: 'title', source: this._topicSource(s), at: s?.at, verb: 'summarized' });
      },
      topicNameTip(s, w) {
        const t = this._authoredTip('topic', { author: 'the Gemini daemon', what: 'name', source: this._topicSource(s), at: s?.at, verb: 'summarized' });
        return { ...t, text: (w?.topic || '') + (w?.waiting ? ': ' + w.waiting : '') + ' · ' + t.text };
      },
      topicHeadlineTip(s, h) {
        const t = this._authoredTip('turn', { author: 'the Gemini daemon', what: 'headline', source: this._topicSource(s), at: s?.at, verb: 'summarized' });
        return { ...t, text: (h?.headline || '') + ' · ' + t.text };
      },
      // A flag's "about" line is the flag step's reading of the owner's quote;
      // the quote above it is the owner's own words. Not a subjects.csv kind,
      // so the lead is its plain name.
      topicAboutTip(g, st) {
        const s = this.topicSessions.find(x => x.short === g?.short);
        const t = this._authoredTip('Flag reading', { author: 'the Gemini flag step', what: 'reading', source: this._topicSource(s), at: g?.at, verb: 'turn at' });
        return { ...t, icon: 'ph ph-flag', text: (st?.about || '') + ' · ' + t.text };
      },
      // Newest first by the session's last activity where the session index
      // has it, else by when the daemon summarized it.
      _byLastActivity(list) {
        return [...list].sort((a, b) => String(b.lastAt || b.at || '').localeCompare(String(a.lastAt || a.at || '')));
      },
      // Each card's last activity: the session index row's `ended` (the
      // newest event the crawl saw), matched on the record short. The rows are
      // the Activity view's copy when the app has one loaded, else one read of
      // state/sessions.json held five minutes, as the Standing page reads it.
      // Not awaited by loadTopics: the cards draw first, and gain the time and
      // their order when the index arrives.
      async _topicLastActivity(token, force) {
        try {
          const est = this._estate();
          let rows = !force && est && Array.isArray(est.sessionRows_) && est.sessionRows_.length ? est.sessionRows_ : null;
          if (!rows && !force && this._sessionRows && Date.now() - this._sessionRowsAt < 300000) rows = this._sessionRows;
          if (!rows) {
            const reg = new window.GH({ token, repo: this.noteRegistry(), ref: 'main' });
            rows = JSON.parse((await reg.get('state/sessions.json', force ? window.GH.FRESH : {})).text).rows || [];
            this._sessionRows = rows; this._sessionRowsAt = Date.now();
          }
          const ended = new Map((rows || []).filter(r => r && r.id).map(r => [String(r.id).slice(0, 8), r.ended || r.started || '']));
          const list = this.topicSessions.map(s => ({ ...s, lastAt: ended.get(String(s.short).slice(0, 8)) || s.lastAt || '' }));
          this.topicSessions = this._byLastActivity(list);
        } catch (e) { /* the cards keep their summary times and order */ }
      },
      _sessionRows: null, _sessionRowsAt: 0,
      // ── The Finds page ──────────────────────────────────────────────────
      // The owner's finds log, read whole
      // (Lists.read of lists/finds.json in the registry), on opening the
      // page, at most once a minute. Without a token it cannot be read (the
      // registry is private).
      async loadFloorFinds(force) {
        if (this.floorFindsLoading) return;
        if (!force && this.floorFindsAt && Date.now() - this.floorFindsAt < 60000) return;
        const token = this._savedToken();
        if (!token) { this.floorFindsError = 'Save a GitHub token to read the finds: they are in a private repository.'; return; }
        this.floorFindsLoading = true; this.floorFindsError = '';
        try {
          if (!window.Lists) await this._selfLoad('kits/lists.js', () => !!window.Lists);
          const reg = new window.GH({ token, repo: this.noteRegistry(), ref: 'main' });
          const [{ items }, seats] = await Promise.all([window.Lists.read(reg, 'lists/finds.json'), this._findSeats(reg).catch(() => ({}))]);
          this.floorFinds = this.floorFindRows(items, seats, this._floorFind);
          this.floorFindsAt = Date.now();
          this._findHitStates(this.floorFinds.flatMap(f => f.hits));
          this._floorFindApply();
        } catch (e) {
          this.floorFindsError = 'Could not read the finds: ' + (e?.message || e);
        } finally { this.floorFindsLoading = false; }
      },
      // The standing seats' emoji by seat name, lower-cased ({ search: '🔍' }),
      // and, as the map's unlisted `bySession`, by the seat session's
      // claude.ai key (session_…) and by its record short where a row's
      // `agent` names that key, so a standing session a find or a question
      // names only by its short still wears its seat's emoji;
      // from every session started as a standing seat in state/sessions.json's
      // rows (a `spawned` entry titled "<emoji> <name>" and tagged standing or
      // program-session), the latest start winning. Wider than the Standing
      // tab's list (WatchFeed.standing, program-session only), since a find
      // can name a seat that list no longer holds, such as Search or Domain.
      async _findSeats(reg) {
        const est = this._estate();
        const rows = est && Array.isArray(est.sessionRows_) && est.sessionRows_.length ? est.sessionRows_
          : JSON.parse((await reg.get('state/sessions.json')).text).rows || [];
        const seats = {}, bySession = {};
        (rows || []).flatMap(r => (r && r.spawned) || [])
          .filter(x => Array.isArray(x) && (x[2] || []).some(t => t === 'standing' || t === 'program-session'))
          .sort((x, y) => String(x[3]).localeCompare(String(y[3])))
          .forEach(([key, title]) => {
            const m = String(title || '').match(/^(\S+)\s+(.+)$/);
            if (m && !/\w/.test(m[1])) { seats[m[2].trim().toLowerCase()] = m[1]; if (key) bySession[key] = m[1]; }
          });
        (rows || []).forEach(r => {
          const key = (String((r && r.agent) || '').match(/(session_[A-Za-z0-9]+)/) || [])[1];
          if (key && bySession[key] && r.id) bySession[String(r.id).slice(0, 8)] = bySession[key];
        });
        Object.defineProperty(seats, 'bySession', { value: bySession });
        return seats;
      },
      // The newest FLOOR_FINDS finds as the page draws them: the index
      // (`n`, which finds.py writes once; 0 for an entry without one), the
      // cue (the find's own, its key word in **bold**, else its text), the
      // age, the
      // hits Lists.hitRows gives, each with its kind's icon where it has no
      // glyph and without a title that repeats its label (web-tools#1817
      // titled "web-tools#1817 Naming study page…"), every hit for the
      // "+N more" panel, and the session it was asked in (_askedMark).
      floorFindRows(items, seats = {}, keep = '') {
        const L = window.Lists, esc = window.esc;
        const sorted = (Array.isArray(items) ? items : [])
          .filter(it => it && it.id && String(it.text || '').trim())
          .map(it => ({ it, at: Date.parse(it.created_at || '') || 0 }))
          .sort((a, b) => b.at - a.at);
        const top = sorted.slice(0, this.FLOOR_FINDS);
        // A find an address names (&floor.find=) is listed though it is older
        // than the newest FLOOR_FINDS, at the foot.
        if (keep && !top.some(x => String(x.it.id) === keep)) top.push(...sorted.filter(x => String(x.it.id) === keep));
        return top
          .map(({ it, at }) => {
            const cue = String(it.cue || '').trim() || String(it.text).trim();
            const { rows, more } = L.hitRows(it);
            const hit = r => ({ ...r, icon: (L.HITS[r.kind] || {}).icon || 'ph-link', glyph: this._hitGlyph(r, seats),
                                after: r.after && r.after.startsWith(r.label) ? r.after.slice(r.label.length).trim() : r.after });
            return {
              id: String(it.id), n: Number.isInteger(it.n) && it.n > 0 ? it.n : 0, more,
              asked: this._askedMark(L.askedIn(it), seats),
              ask: String(it.ask || '').trim(), backfill: it.backfill === true,
              all: L.hitRows(it, true).rows.map(hit),
              cueHtml: esc(cue).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>'), cuePlain: cue.replace(/\*\*/g, ''),
              age: at ? this._age(new Date(at).toISOString()) : '',
              when: at ? new Date(at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '',
              hits: rows.map(hit),
            };
          });
      },
      // The find an address named (&floor.find=, or a retired Search view
      // Finds address): marked, scrolled into view and its panel-tip pinned,
      // once, when the list holds it.
      _floorFind: '', floorFindAt: '',
      _floorFindApply() {
        const id = this._floorFind;
        const f = id && this.floorFinds.find(x => x.id === id);
        if (!f) return;
        this._floorFind = '';
        this.floorFindAt = id;
        this.$nextTick(() => {
          const row = [...(this.$root?.querySelectorAll('[data-fab-find]') || [])].find(e => e.dataset.fabFind === id);
          try { row?.scrollIntoView?.({ block: 'nearest' }); } catch (e) {}
          const cue = row && row.querySelector('[data-fab-find-link]');
          if (cue) this.findTipToggle(f, cue);
        });
      },
      // A SESSION'S EMOJI, one mark for a session wherever the floor names
      // it. A standing session takes its seat's emoji (`seats`, from
      // _findSeats). Any other session takes Lists.sessionEmoji's, which
      // the Inquiries view shares. A standing seat whose emoji no record
      // names keeps the armchair.
      get SESSION_EMOJI() { return window.Lists.SESSION_EMOJI; },
      _sessionEmoji(key) { return window.Lists.sessionEmoji(key); },
      // The asking session's mark (Lists.askedIn's row) with its emoji and
      // its name: a standing session's seat, else its title, else its short.
      _askedMark(a, seats = {}) {
        if (!a) return null;
        const bare = a.standing && !/\w/.test(a.standing);   // a find that names its seat by the emoji alone
        const seat = (seats.bySession || {})[a.short];
        const emoji = bare ? a.standing : a.standing ? seats[a.standing.toLowerCase()] || seat || '' : seat || this._sessionEmoji(a.short);
        const name = bare ? 'a standing session' : a.standing || a.title || 'session ' + a.short;
        return { ...a, emoji, name, tip: 'Asked in ' + name };
      },
      // A hit row's leading glyph: a session found takes its emoji in place
      // of Lists.hitRow's 💬: its seat's, where its title names a standing
      // seat ("Testing standing") or its address names a seat session; else
      // the one its record short picks where the address names it, as
      // pages/session.html#id= does, else its claude.ai key's. A standing
      // seat whose emoji no record names keeps the 💬. Every other row keeps
      // its own glyph.
      _hitGlyph(r, seats = {}) {
        if (r.kind !== 'session' || r.glyph !== '💬') return r.glyph;
        const m = String(r.href).match(/[#&]id=([0-9a-f]{8})\b|(session_[A-Za-z0-9]+)/), key = m ? m[1] || m[2] : '';
        const name = (String(r.label || '').match(/^(\w+) standing\b/) || [])[1];
        const seat = (name && seats[name.toLowerCase()]) || (seats.bySession || {})[key];
        if (seat) return seat;
        return name ? r.glyph : this._sessionEmoji(key) || r.glyph;
      },
      // A listed pull request's or inquiry's state, read once per URL: for
      // the hits a row shows once the page is read, and for every hit when
      // "+N more" opens the panel. A pull request from the GitHub API (merged,
      // open, draft, closed), an inquiry from its record's `status:` front
      // matter. Color goes to the states still open.
      async _findHitStates(rows) {
        const token = this._savedToken();
        const todo = token ? rows.filter(h => (h.kind === 'pr' || h.kind === 'inquiry') && !(h.href in this.findHitState)) : [];
        if (!todo.length) return;
        this.findHitState = { ...this.findHitState, ...Object.fromEntries(todo.map(h => [h.href, null])) };
        await Promise.all(todo.map(async (h) => {
          let st = null;
          try { st = h.kind === 'pr' ? await this._findPrState(h.href, token) : await this._findInquiryState(h.href, token); } catch (e) { /* unread */ }
          // A state that could not be read is blank, not left "…" for good.
          this.findHitState = { ...this.findHitState, [h.href]: st || { label: '', tone: '' } };
        }));
      },
      async _findPrState(url, token) {
        const m = String(url).match(/github\.com\/([^/]+\/[^/]+)\/pull\/(\d+)/);
        if (!m) return null;
        const pr = await new window.GH({ token, repo: m[1] }).req('pulls/' + m[2]);
        if (pr.merged_at) return { label: 'merged', tone: 'text-base-content/60' };
        if (pr.state === 'open') return { label: pr.draft ? 'draft' : 'open', tone: 'text-amber-700' };
        return { label: 'closed', tone: 'text-base-content/60' };
      },
      async _findInquiryState(url, token) {
        const blob = String(url).match(/github\.com\/([^/]+\/[^/]+)\/blob\/([^/]+)\/(.+?)(?:[?#].*)?$/);
        const page = String(url).match(/pages\/inquiry\.html#(?:.*&)?id=([\w-]+)/);
        const at = blob ? { repo: blob[1], ref: blob[2], path: decodeURIComponent(blob[3]) }
          : page ? { repo: this.noteRegistry(), ref: 'main', path: 'inquiries/' + page[1] + '.md' } : null;
        if (!at) return null;
        const gh = new window.GH({ token, repo: at.repo, ref: at.ref });
        // A record named by its page is read from inquiries/, else from
        // tracker/inquiries/, where records lived until 2026-12-09.
        const text = (await gh.get(at.path).catch((e) => (page ? gh.get('tracker/' + at.path) : Promise.reject(e)))).text;
        const head = (String(text).replace(/\r\n/g, '\n').match(/^---\n([\s\S]*?)\n---/) || [])[1] || '';
        const status = ((head.match(/^status:\s*(\S+)/m) || [])[1] || '').toLowerCase();
        return status ? { label: status, tone: status === 'open' || status === 'draft' ? 'text-amber-700' : 'text-base-content/60' } : null;
      },
      // ── The find panel-tip (FIND_TIP) ───────────────────────────────────
      // One panel-tip for the Finds and the Questions rows (findTip.list
      // says whose row it is open on). The house panel-tip contract on a row: a hover on the cue or a
      // mark opens it where the pointer is fine, a tap on a mark pins it
      // everywhere, and PanelTip.wire closes it on Escape
      // and a press outside. The pointer guard is off (stale: false), since a
      // pinned panel-tip stays while the pointer wanders; findTipLeave closes
      // an unpinned one, and a scroll anywhere but inside it closes either.
      get findTipRow() {
        const id = this.findTip && this.findTip.id;
        return id ? (this.findTip.list === 'questions' ? (this.floorParts.questions?.rows() || []) : this.floorFinds).find(f => f.id === id) || null : null;
      },
      get findTipMark() {
        const f = this.findTipRow, k = this.findTip && this.findTip.kind;
        return f && k && f.marks ? f.marks.find(m => m.kind === k) || null : null;
      },
      // A find's "+N more" panel lists every hit.
      get findTipHits() {
        const f = this.findTipRow;
        return f && this.findTip.kind === 'all' && f.all ? f.all : [];
      },
      async _findTipWire() {
        if (this._findTipWired) return;
        this._findTipWired = true;
        try { await this._selfLoad('kits/panel-tip.js', () => !!window.PanelTip); } catch (e) {}
        this.$nextTick(() => {
          const t = document.querySelector('[data-fab-find-tip]');
          if (!t || !window.PanelTip) return;
          window.PanelTip.wire(t, { onClose: () => this.findTipShut(), except: ['[data-fab-find-tipper]'], stale: false, label: 'find panel-tip' });
          document.addEventListener('scroll', (ev) => { if (this.findTip && !t.contains(ev.target)) this.findTipShut(); }, true);
          window.addEventListener('resize', () => { if (this.findTip) this.findTipShut(); });
        });
      },
      // Placed by the kit (PanelTip.place) against the element the reader
      // hovered or tapped: the cue link or the session mark, never the whole
      // row, since a row's left edge is far from a mark at its right end.
      // Under it where the tip fits, else on the roomier side, 420px wide at
      // most and inside the 16px gutter. Placed once to render, and again
      // once the tip has a height to decide the side by.
      _findTipShow(f, el, pinned, kind = '') {
        if (!f || !el || !window.PanelTip) return;
        if (kind === 'all' && f.all) this._findHitStates(f.all);
        const at = (t) => { const p = window.PanelTip.place(el, t, { width: 420 }); return { w: p.width, x: p.left, y: p.top, mh: p.maxHeight }; };
        this.findTipClose = window.PanelTip.closeHTML(pinned);
        this.findTip = { id: f.id, list: f.asks ? 'questions' : 'finds', kind, pinned, ...at(null) };
        this.$nextTick(() => {
          const t = document.querySelector('[data-fab-find-tip]');
          if (t && this.findTip && el.isConnected) Object.assign(this.findTip, at(t));
        });
      },
      async findTipToggle(f, el, kind = '') {
        clearTimeout(this._findTimer);
        await this._findTipWire();
        if (this.findTip && this.findTip.id === f.id && this.findTip.kind === kind && this.findTip.pinned) return this.findTipShut();
        this._findTipShow(f, el, true, kind);
      },
      findTipHover(f, el, kind = '') {
        if (!window.matchMedia || !matchMedia('(hover: hover) and (pointer: fine)').matches) return;
        if (this.findTip && this.findTip.pinned) return;
        clearTimeout(this._findTimer);
        this._findTimer = setTimeout(async () => { await this._findTipWire(); this._findTipShow(f, el, false, kind); }, 140);
      },
      findTipLeave() {
        clearTimeout(this._findTimer);
        if (!this.findTip || this.findTip.pinned) return;
        this._findTimer = setTimeout(() => this.findTipShut(), 220);
      },
      findTipShut() {
        clearTimeout(this._findTimer);
        if (this.findTip) this.findTip = null;
      },
      // ── A link on a floor page ──────────────────────────────────────────
      // The owner's rule (2026-12-08): a link in the floor panel keeps the
      // reader in the app. In the app, a link the app's link resolver places
      // (a Web Tools page, an app address, a pull request's branch page, an
      // estate file, a session) opens there through the app's router, so the
      // panel stays put and Back returns; an app address of another build
      // loads in this tab. Off the app, a Web Tools page opens in this window.
      // Anything else (a GitHub issue, another site) opens in a new tab. A
      // modified click (a new tab or window asked for) keeps the browser's
      // own handling.
      _floorRoute(url) {
        const app = this._appRouter();
        if (!app || !url) return null;
        try { return app.linkRoute(url, 'drop'); } catch (e) { return null; }
      },
      floorStays(url) {
        if (!url) return true;
        if (this._appRouter()) return this._routeStays(this._floorRoute(url));
        return /^https:\/\/mehrlander\.github\.io\/web-tools\//.test(url);
      },
      floorOpen(url) {
        if (!url) return;
        const app = this._appRouter(), route = this._floorRoute(url);
        if (app && this._routeStays(route)) { app.openLinkRoute(route); return; }
        if (route && route.kind === 'app') { location.assign(route.href); return; }
        if (!app && this.floorStays(url)) { this._go(url); return; }
        window.open(url, '_blank', 'noopener');
      },
      floorLink(ev, url) {
        if (!url || (ev && (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey || ev.button))) return;
        if (ev) ev.preventDefault();
        this.findTipShut();
        this.floorOpen(url);
      },
      // ── The Threads page ────────────────────────────────────────────────
      // The workthreads list, InquiryRecords.WORKTHREADS on the registry's
      // background branch, as InquiryRecords.workthreads reads it. Where the
      // branch has no list, or an empty one, the open inquiry records stand
      // in, through readAll (one tree read, a blob only for a record this
      // browser has not kept), the reader the Inquiries view uses. Read on
      // opening the page, once per opening of the panel (floorThreadsAt
      // clears when it is put away), and on a tap of the ring; never on the
      // clock's tick.
      async loadFloorThreads(force) {
        if (this.floorThreadsLoading || (!force && this.floorThreadsAt)) return;
        const token = this._savedToken();
        if (!token) { this.floorThreadsError = 'Save a GitHub token to read the threads: they are in a private repository.'; return; }
        this.floorThreadsLoading = true; this.floorThreadsError = '';
        try {
          if (!window.InquiryRecords) await this._selfLoad('kits/inquiry-records.js', () => !!window.InquiryRecords);
          const R = window.InquiryRecords;
          let rows = [], doc = null;
          try {
            const bg = new window.GH({ token, repo: this.noteRegistry(), ref: 'background' });
            doc = JSON.parse((await bg.get(R.WORKTHREADS, force ? window.GH.FRESH : {})).text);
            rows = R.workthreads(doc);
          } catch (e) { /* no list on background yet: the inquiry records stand in */ }
          if (rows.length) {
            this.floorThreadsSource = 'workthreads';
            this.floorThreadsMade = doc.generated_at || '';
            this.floorThreadsEngine = doc.engine || '';
          } else {
            if (!window.UserCalls) await this._selfLoad('kits/user-calls.js', () => !!window.UserCalls).catch(() => {});
            const gh = new window.GH({ token, repo: this.noteRegistry(), ref: 'main' });
            const { dir, records } = await R.readAll(gh, { fresh: force || this._floorThreadsRead });
            this._floorThreadsRead = true;
            rows = records.map(r => R.thread(r.name, r.text, dir)).filter(Boolean)
              .map(t => ({ ...t, href: 'pages/inquiry.html#id=' + t.id }))
              .sort((x, y) => (y.at || '').localeCompare(x.at || ''));
            this.floorThreadsSource = 'inquiries';
            this.floorThreadsMade = ''; this.floorThreadsEngine = '';
          }
          this.floorThreads = rows;
          this.floorThreadsAt = Date.now();
        } catch (e) {
          this.floorThreadsError = 'Could not read the threads: ' + (e?.message || e);
        } finally { this.floorThreadsLoading = false; }
      },
      // A Threads row's state as an icon and its hue: moving, waiting on
      // someone, landed, or idle past the list's window.
      threadStateMark(state) {
        return { active: 'ph-fill ph-circle text-primary', waiting: 'ph-hourglass-medium text-warning',
                 landed: 'ph-fill ph-check-circle text-success', stale: 'ph-circle-dashed text-base-content/40' }[state] || 'ph-circle text-base-content/40';
      },
      // Where a Threads row's title goes: a page of this app in the page
      // area, a pull request in a new tab.
      threadHref(t) { return !t.href ? '#' : t.href.startsWith('pages/') ? this.recentPageHref(t.href) : t.href; },
      threadGo(t) {
        if (!t.href) return;
        if (t.href.startsWith('pages/')) this.recentGoPage(t.href);
        else window.open(t.href, '_blank', 'noopener');
      },
      // A Recent card's pull request, where one of the newest companions
      // names it among its `prs`, shows that session's last closing state.
      // The card's own session link cannot be matched: it names the claude.ai
      // session, and a companion is named by the record's harness id. Reads
      // the newest RECENT_FILES companions, which the Topics tab shares.
      async _recentStatuses(token, force) {
        await this._watchKits();
        const W = window.WatchFeed;
        const { reg, names } = await this._topicIndex(token, force, this.RECENT_FILES);
        const docs = await Promise.all(names.slice(0, this.RECENT_FILES).map(n =>
          this._topicDoc(reg, n).then(d => W.session(d, { at: n.at })).catch(() => null)));
        this._topicStatusFrom(docs);
      },
      // Newest session first, so the first to name a pull request wins.
      _topicStatusFrom(sessions) {
        const map = { ...this.topicStatus };
        for (const s of [...sessions].reverse()) if (s?.state) for (const k of s.prs) map[k] = s.state.line;
        this.topicStatus = map;
      },
      // topicStatus is read first, so Alpine tracks it even while the kit has
      // not loaded and the lookup cannot run yet.
      recentStatus(c) {
        const map = this.topicStatus;
        return (c && window.WatchFeed && map[window.WatchFeed.prKey(c.repo, c.number)]) || '';
      },
      recentLabel(path) { return window.RecentRenders?.label(path) || String(path || '').split('/').pop(); },
      // ── The Front tab ───────────────────────────────────────────────────
      // Three loaders, each keeping its own guard, so opening the legacy
      // Front dock reads nothing twice. The standing
      // sessions are Front's own read: state/sessions.json's rows (the
      // Activity view's copy when the app has one loaded), then each standing
      // session's topic companion for its last closing line, as
      // pages/standing.html does, at most once in five minutes.
      get frontLoading() { return this.recentLoading || this.topicsLoading || this.standingLoading; },
      async loadFront(force) {
        await Promise.all([this.loadPages(force), this.loadTopics(force), this.loadStanding(force)]);
      },
      async loadStanding(force) {
        if (this.standingLoading) return;
        if (!force && this.standingAt && Date.now() - this.standingAt < 300000) return;
        const token = this._savedToken();
        if (!token) { this.standingError = 'Save a GitHub token to read the standing sessions: the session index is in a private repository.'; return; }
        this.standingLoading = true; this.standingError = '';
        try {
          await this._watchKits();
          if (!window.ClosingState) await this._selfLoad('kits/closing-state.js', () => !!window.ClosingState).catch(() => {});
          const W = window.WatchFeed;
          const est = this._estate();
          let rows = !force && est && Array.isArray(est.sessionRows_) && est.sessionRows_.length ? est.sessionRows_ : null;
          const reg = new window.GH({ token, repo: this.noteRegistry(), ref: 'main' });
          if (!rows) rows = JSON.parse((await reg.get('state/sessions.json', force ? window.GH.FRESH : {})).text).rows || [];
          const list = W.standing(rows);
          const bg = new window.GH({ token, repo: this.noteRegistry(), ref: 'background' });
          await Promise.all(list.map(async (p) => {
            const path = W.topicPath(p.day + '-' + p.short);
            if (!path) return;
            try { p.last = W.lastState(await this._topicDoc(bg, { path, at: p.ended })); } catch (e) { /* no companion yet */ }
          }));
          this.standingList = list;
          this.standingAt = Date.now();
        } catch (e) {
          this.standingError = 'Could not read the session index: ' + (e?.message || e);
        } finally { this.standingLoading = false; }
      },
      get frontRenderGroups() {
        const W = window.WatchFeed, cards = this.recentCards;
        if (!W) return [];
        const g = W.renderItems(cards, { cap: this.FRONT_ROWS });
        return [{ key: 'pages', label: 'Pages', icon: 'ph-browser', rows: g.pages },
                { key: 'docs', label: 'Documents and data', icon: 'ph-file-text', rows: g.docs }].filter(x => x.rows.length);
      },
      // Each standing session with what its last closing state asks of the
      // owner, the state's glyph and hue (kits/closing-state.js), and the open
      // pull requests on its or its workers' branches, from the activity
      // cache Recent reads. Those asking for an answer, a look or a merge come
      // first, and carry a rule in the state's hue.
      get frontStanding() {
        const W = window.WatchFeed, C = window.ClosingState, list = this.standingList, repos = this._recentRepos;
        if (!W) return [];
        const prs = window.RecentRenders && repos ? window.RecentRenders.prs(repos) : [];
        return list.map((p) => {
          const key = p.state || '';
          const lead = p.last?.name || (C?.GLOSS?.[key] || '').split(':')[0];
          const rest = p.last ? String(p.last.line || '').replace(/^\S+\s+[^:]*:\s*/, '') : '';
          const ask = W.ask(key, lead);
          const branches = new Set(p.branches);
          return { ...p, lead, rest, ask, tint: ['answer', 'look', 'merge'].includes(ask),
                   glyph: C?.GLYPH?.[key] || p.last?.glyph || '', hue: C?.HUE?.[key] || 'inherit',
                   page: p.short ? 'pages/session.html#id=' + p.short : 'pages/standing.html',
                   prs: prs.filter(pr => branches.has(pr.branch)) };
        }).sort((a, b) => W.ASKS.indexOf(a.ask) - W.ASKS.indexOf(b.ask) || String(b.ended).localeCompare(String(a.ended)));
      },
      recentPrHref(c) { return window.RepoAddress?.github.pull(c.repo, c.number) || ''; },
      recentBranchPage(c) { return 'pages/branch.html#gh=' + c.repo + '&pr=' + c.number; },
      recentSessionPage(c) {
        const s = window.RecentRenders?.sessionShort(c.session) || '';
        return s ? 'pages/session.html#id=' + s : '';
      },
      recentPageHref(rel) { return rel ? 'https://mehrlander.github.io/web-tools/' + rel : ''; },
      // A web-tools page (the branch page, a session record): inside the app it
      // opens in the app's page area, as a dropped link to it would; elsewhere
      // this window goes there.
      recentGoPage(rel) {
        if (!rel) return;
        const app = this._appRouter(), route = this._pageRoute(rel);
        if (app && route && this._routeStays(route)) { app.openLinkRoute(route); return; }
        if (route && route.kind === 'app') { location.assign(route.href); return; }
        this._go(this.recentPageHref(rel));
      },
      // ── Staying in the app ──────────────────────────────────────────────
      // The owner's rule (2026-12-05): a tap in Recent or Front opens its
      // target in the app's page area while the panel stays put, and a tap
      // that would leave or reload the app says so before it is made. The app
      // answers where a link goes with the resolver a dropped or pasted link
      // takes (app/index.html linkRoute, kits/link-route.js), and opens it
      // with openLinkRoute. A route stays unless it is an app address the tab
      // must load (`here` false: another build, ?use=). Off the app, a tap
      // stays only where the page re-addresses itself (goTarget's handles).
      _appRouter() {
        const a = window.__app;
        return a && typeof a.linkRoute === 'function' && typeof a.openLinkRoute === 'function' ? a : null;
      },
      _routeStays(route) { return !!route && (route.kind !== 'app' || !!route.here); },
      // The app's own build rides along, so a page names the build the app
      // already runs and opens here rather than reloading the tab at main.
      _hubLink(rel) {
        const use = new URLSearchParams(location.search).get('use');
        const [path, hash] = String(rel).split('#');
        try { return new URL('../' + path + (use ? '?use=' + encodeURIComponent(use) : '') + (hash != null ? '#' + hash : ''), location.href).href; } catch (e) { return ''; }
      },
      _pageRoute(rel) {
        const app = this._appRouter();
        if (!app || !rel) return null;
        try { return app.linkRoute(this._hubLink(rel), 'drop'); } catch (e) { return null; }
      },
      // Whether a hub page (the branch page, a session record) opens in place.
      recentGoStays(rel) { return this._routeStays(this._pageRoute(rel)); },
      // ── A Markdown row's place: the Docs view ──────────────────────────
      //
      // The Docs view (lib/alpineComponents/docs-held.js) lists every document: web-tools's by docs/docs.csv, every
      // other repo's by the registry's state/docs.json, and each document an
      // open doc release holds (kits/doc-releases.js), by that release. Its
      // `item` is the release's id for a held document, else
      // doc:owner/repo:path. This is the same list, read at most every five
      // minutes, so a row can name the item the Docs view will find.
      _docsIdx: null,
      _docsIdxAt: 0,
      isMarkdown(path) { return /\.(md|markdown)$/i.test(path || ''); },
      async _docsRouteLoad(token, force) {
        if (!force && this._docsIdx && Date.now() - this._docsIdxAt < 300000) return this._docsIdx;
        const HUB = 'mehrlander/web-tools', held = new Map(), listed = new Set();
        let hubRead = false;
        try {
          if (!window.DocReleases) await this._selfLoad('kits/doc-releases.js', () => !!window.DocReleases);
          for (const c of await window.DocReleases.list({ token })) {
            if (!c || !c.open || c.kind !== 'documentation') continue;
            const a = window.RepoAddress?.parse(c.file);
            const k = a && a.repo + ':' + a.path.split('#')[0];
            if (k && !held.has(k)) held.set(k, c.id);
          }
        } catch (e) { /* no held reader: documents open read only */ }
        try {
          if (!window.Csv) await this._selfLoad('kits/csv.js', () => !!window.Csv);
          const text = (await new window.GH({ repo: HUB, token, ref: 'main' }).get('docs/docs.csv')).text;
          for (const r of window.Csv.rows(text)) if (r.path) listed.add(HUB + ':' + r.path);
          hubRead = true;
        } catch (e) {}
        try {
          const reg = new window.GH({ token, repo: this.noteRegistry(), ref: 'main' });
          const j = JSON.parse((await reg.get('state/docs.json')).text);
          for (const [repo, e] of Object.entries(j.repos || {})) {
            if (repo === HUB && hubRead) continue;
            for (const [dir, files] of Object.entries((e && e.dirs) || {})) {
              if (!files || typeof files !== 'object' || Array.isArray(files)) continue;
              for (const name of Object.keys(files)) listed.add(repo + ':' + (dir ? dir + '/' + name : name));
            }
          }
        } catch (e) {}
        this._docsIdx = { held, listed };
        this._docsIdxAt = Date.now();
        return this._docsIdx;
      },
      // The Docs view's item for a document, { item, held }, or null for the
      // file view. A document is a Markdown file or any file the Docs view
      // lists. One an open doc release holds opens at that release, on
      // any branch; any other listed one opens read only, but only for a row
      // on main (`onMain`), since the Docs view shows main's text.
      _docsItemOf(repo, path, onMain = true) {
        const x = this._docsIdx;
        if (!x || !repo || !path) return null;
        const k = repo + ':' + path;
        if (!this.isMarkdown(path) && !x.listed.has(k)) return null;
        if (x.held.has(k)) return { item: x.held.get(k), held: true };
        if (onMain && x.listed.has(k)) return { item: 'doc:' + k, held: false };
        return null;
      },
      // How many Markdown rows on main the Docs view's list lacks, which open
      // in the file view instead. A merged row is listed by construction
      // (_mergedTargets), and an unheld row on an open branch goes to the file
      // view by rule, not for want of a listing, so this is normally 0.
      get docsFallback() {
        if (!this._docsIdx) return 0;
        return this.pageItems.filter(r => this.isMarkdown(r.path) && r.state === 'main' && !this._docsItemOf(r.repo, r.path, true)).length;
      },
      // Where one file of a card opens, worked out once when the cards are
      // built (_recentPlan) rather than on the tap, so its button can show it:
      //   { stays, t, open: 'file' | 'route' | 'target', route, where }
      async _planOf(r) {
        const t = await this.recentTarget(r);
        const app = this._appRouter();
        // A document opens in the Docs view where its list holds it
        // (_docsItemOf): the held reader, on any branch, for one a
        // documentation call holds; read only, for any other on main. An
        // unheld document on an open branch goes to the file view at that
        // branch, since the row is there to show the branch's change and the
        // Docs view shows main's text; so does one the list lacks.
        const doc = app && this._docsItemOf(r.repo, r.path, r.branch === 'main');
        if (doc) return { stays: true, t, open: 'docs', item: doc.item, held: doc.held,
                          where: doc.held ? "the Docs view's held reader, main's text with the held edits" : 'the Docs view, read only' };
        if (!t) return { stays: false, t: null, open: 'none', where: 'nowhere: no renderer takes this file' };
        // The file view shows the kind in its resting view (FLOOR_HOMES).
        const home = floorHomeOf(r.path);
        if (app && t.kind === 'read') return { stays: true, t, open: 'file', home: home.home, kind: home.kind,
          where: "the app's file view at " + (r.branch || 'its default branch') + (home.view ? ', as ' + home.view : '') };
        if (app) {
          const route = this._pageRoute('pages/toss-render.html#' + (t.route || 'gh') + '=' + t.addr);
          if (this._routeStays(route)) return { stays: true, t, open: 'route', route, where: 'the page area above' };
          if (route) return { stays: false, t, open: 'leave', href: route.href, where: 'the app at another build, which reloads it' };
          return { stays: false, t, open: 'target', where: 'a page outside the app' };
        }
        const inPlace = (this.subjectRoute && typeof window.__deckNavigate === 'function')
          || (this.viaToss && typeof (t.route ? window.__tossRoute : window.__tossNavigate) === 'function');
        return { stays: !!inPlace, t, open: 'target', where: inPlace ? 'this page, in place' : 'another page, leaving this one' };
      },
      recentPlans: {},
      async _recentPlan() {
        const plans = {};
        for (const c of this.recentCards) for (const f of c.files) {
          const k = c.key + ':' + f;
          try { plans[k] = this.recentPlans[k] || await this._planOf({ key: c.key, repo: c.repo, branch: c.branch, path: f }); } catch (e) {}
        }
        // The New page's rows on main, keyed as the row is (main:<id>).
        for (const r of this.pageItems) {
          if (r.state !== 'main' || !r.path || r.kind === 'view' || plans[r.key]) continue;
          try { plans[r.key] = this.recentPlans[r.key] || await this._planOf({ key: r.key, repo: r.repo, branch: 'main', path: r.path }); } catch (e) {}
        }
        this.recentPlans = plans;
      },
      // Read by the buttons: a file whose plan is not in yet draws as staying,
      // which is where every file in the app lands.
      recentStays(c, f) { const p = c && this.recentPlans[c.key + ':' + f]; return p ? p.stays : true; },
      recentWhere(c, f) {
        const p = c && this.recentPlans[c.key + ':' + f];
        return (p && !p.stays ? 'Leaves for ' : 'Opens in ') + (p ? p.where : 'the page area above') + ': ' + f;
      },
      recentIcon(path) {
        return /\.html?$/i.test(path) ? 'ph-browser' : /\.(md|markdown)$/i.test(path) ? 'ph-file-text' : 'ph-table';
      },
      // A repo's `showing` block, which decides whether a changed page opens on
      // its own or inside the app that frames it (guide-render.js pageTargets).
      // The estate's config cache when the app has it, else the repo's
      // .web-tools.json, read once per repo per page load.
      _recentShowing: {},
      async _showingOf(repo) {
        const est = this._estate();
        if (est && typeof est.showingOf === 'function' && est.confMap_ && est.confMap_[repo]) return est.showingOf(repo);
        if (repo in this._recentShowing) return this._recentShowing[repo];
        let showing = null;
        try {
          const gh = new window.GH({ repo, token: this._savedToken() });
          showing = JSON.parse((await gh.get('.web-tools.json')).text).showing || null;
        } catch (e) {}
        return (this._recentShowing[repo] = showing);
      },
      async recentTarget(r) {
        const G = window.GuideRender;
        if (!G) return null;
        if (/\.html?$/i.test(r.path)) {
          return G.pageTargets(r.repo, r.branch, [r.path], await this._showingOf(r.repo))[0] || null;
        }
        return G.renderTarget(r.repo, r.branch, r.path, true);
      },
      // In the app, the render opens in the app's own page area, by the
      // plan _planOf made for it: the file view, or the route the app's link
      // resolver gives, opened by the app so the panel stays. Off the app,
      // the tap is the guide's: goTarget re-addresses a renderer in place or
      // navigates this window.
      async openRecentRow(r, plan) {
        plan = plan || await this._planOf(r);
        const t = plan.t;
        if (!t) return;
        this.recentOpened = r.key;
        const app = this._appRouter();
        // A document or data file opens in the app's own file viewer,
        // ?repo=&ref=&file= (routeFromUrl hands `file` to openFile), which
        // reads Markdown and tables in place. The build selection (?use=)
        // rides along.
        if (app && plan.open === 'file') {
          const q = new URLSearchParams();
          if (r.repo !== (app.DEFAULT_REPO || 'mehrlander/web-tools')) q.set('repo', r.repo);
          q.set('ref', r.branch); q.set('file', r.path);
          const use = new URLSearchParams(location.search).get('use');
          if (use) q.set('use', use);
          // The panel stays up across the move, so its keys ride along.
          app.floorParams?.(q);
          history.pushState(null, '', location.pathname + '?' + q.toString().replace(/%2F/gi, '/'));
          app.restoreFromUrl();
          return;
        }
        if (app && plan.open === 'route') { await app.openLinkRoute(plan.route); return; }
        // A Markdown document in the Docs view (?view=docs&item=), through the
        // app's router, so Back returns. The build selection (?use=) rides
        // along.
        if (app && plan.open === 'docs') {
          const q = new URLSearchParams({ view: 'docs', item: plan.item });
          const use = new URLSearchParams(location.search).get('use');
          if (use) q.set('use', use);
          app.floorParams?.(q);
          history.pushState(null, '', location.pathname + '?' + q.toString().replace(/%2F/gi, '/').replace(/%3A/gi, ':'));
          app.restoreFromUrl();
          return;
        }
        if (plan.open === 'leave') { location.assign(app ? this._floorCarry(plan.href, r) : plan.href); return; }
        this.goTarget(t);
      },
      // Whether the annotator is on and its card sits in the Notes tab's
      // dock, read off the kit and the dock rather than remembered, since the
      // card can be put away from inside itself.
      _annSync() {
        const A = this._annKit();
        this.annOn = !!(A && A.enabled);
        const dock = this.$refs.noteDock;
        this.annDocked = this.annOn && !!(dock && dock.childElementCount);
      },
      // THE PANEL'S HEIGHT, a share of the window's height (of the visible
      // viewport while a phone's keyboard is up). The default is lower on a
      // wide screen, where the page above is the point, than on a phone,
      // where a shorter panel holds too little; a height the reader drags to
      // is kept in this browser, one for each width class.
      BOTTOM_DEFAULT: { wide: 28, narrow: 38 },
      bottomPct: 38,
      _bottomKey() { return 'wt:fab-bottom-height:' + (this._narrow() ? 'narrow' : 'wide'); },
      _bottomRead() {
        let v = NaN;
        try { v = parseFloat(localStorage.getItem(this._bottomKey())); } catch (e) {}
        this.bottomPct = Number.isFinite(v) && v >= 15 && v <= 85 ? v : this.BOTTOM_DEFAULT[this._narrow() ? 'narrow' : 'wide'];
      },
      // THE HEADER AS HANDLE. A press on the floor panel's header becomes a
      // drag once the pointer has gone 6px further up or down than sideways;
      // before that it is a tap, so the pills and buttons under it act as
      // ever, and a sideways move is the pills' own scroll (touch-pan-x on
      // the header hands the browser that axis and keeps the other). The
      // height follows the pointer as a share of the viewport layer. On
      // release, a fling down (faster than 0.8px/ms over the last 100ms, and
      // 40px or more from the press) or a height under 15% puts the panel
      // away without keeping the height; any other drag keeps it, one per
      // width class. The click a drag ends with is swallowed, so lifting on
      // a pill does not also switch views. In an iOS sheet a vertical drag
      // is also the sheet's own dismissal, so touchmove is cancelled once the
      // gesture is vertical (docs/ios-sheet-drags.md). A double-click on the
      // header's bare ground restores the default height.
      floorDragging: false,
      floorDragAt(head) {
        const box = () => head.closest('[data-fab-bottom-viewport]')?.getBoundingClientRect() || document.documentElement.getBoundingClientRect();
        const SLOP = 6, FLING = 0.8;
        let g = null, swallowUntil = 0;
        const save = () => { try { localStorage.setItem(this._bottomKey(), String(this.bottomPct)); } catch (e) {} };
        // A subject's pill pulled DOWN is a dock drag, not a resize: a
        // copy of the pill follows the pointer, the body lights as the
        // drop zone, and a release below the header docks that subject
        // (floorDockSet). Pulled up, a pill resizes as the bare ground does.
        const pillKey = (t) => (t && t.closest && t.closest('[data-fab-bottom-tabs] [data-floor-key]')?.dataset.floorKey) || '';
        // Put away, the header is the footer: a drag up pulls the panel
        // open from nothing, on the view it showed last (openPanel), and a
        // drag down there does nothing.
        const down = (e) => {
          if (e.button > 0 || (!this.bottom && !this.footerOn)) return;
          g = { id: e.pointerId, x0: e.clientX, y0: e.clientY, pct0: this.bottomPct, on: false, y: e.clientY, t: e.timeStamp, v: 0, pill: pillKey(e.target), shut: !this.bottom };
        };
        const move = (e) => {
          if (!g || e.pointerId !== g.id) return;
          const dx = e.clientX - g.x0, dy = e.clientY - g.y0;
          if (!g.on) {
            if (Math.abs(dy) < SLOP || Math.abs(dy) <= Math.abs(dx)) return;
            if (g.shut) {
              if (dy > 0) { g = null; return; }
              g.pill = '';
              g.pct0 = (head.getBoundingClientRect().height / (box().height || window.innerHeight || 1)) * 100;
              this.openPanel();
              this.bottomPct = g.pct0;
            }
            g.on = true;
            g.dock = g.pill && dy > 0 && this.FLOOR_SUBJECTS.includes(this.bottom) ? g.pill : '';
            if (!g.dock) this.floorDragging = true;
            try { head.setPointerCapture(e.pointerId); } catch (err) {}
          }
          e.preventDefault();
          if (g.dock) {
            const over = e.clientY > head.getBoundingClientRect().bottom + 8;
            const v = FLOOR_VIEWS.find(f => f.key === g.dock);
            // The panel is transformed, so the copy is placed in its box.
            const r = (head.closest('[data-fab-bottom]') || head).getBoundingClientRect();
            this.floorDockDrag = { key: g.dock, label: v ? v.label : g.dock, x: e.clientX - r.left, y: e.clientY - r.top, over };
            return;
          }
          const h = box().height || window.innerHeight || 1;
          this.bottomPct = Math.max(5, Math.min(85, g.pct0 - (dy / h) * 100));
          const dt = e.timeStamp - g.t;
          if (dt > 0) { g.v = 0.7 * ((e.clientY - g.y) / dt) + 0.3 * g.v; g.y = e.clientY; g.t = e.timeStamp; }
        };
        const up = (e) => {
          if (!g || e.pointerId !== g.id) return;
          const was = g; g = null;
          if (!was.on) return;
          this.floorDragging = false;
          swallowUntil = e.timeStamp + 400;
          if (was.dock) {
            const drop = e.type === 'pointerup' && this.floorDockDrag?.over;
            this.floorDockDrag = null;
            if (drop) this.floorDockSet(was.dock);
            return;
          }
          const fling = e.type === 'pointerup' && e.timeStamp - was.t < 100 && was.v > FLING && e.clientY - was.y0 > 40;
          if (fling || this.bottomPct < 15) { this.closeFloor(); return; }
          this.bottomPct = Math.round(this.bottomPct);
          save();
        };
        head.addEventListener('pointerdown', down);
        head.addEventListener('pointermove', move);
        head.addEventListener('pointerup', up);
        head.addEventListener('pointercancel', up);
        head.addEventListener('click', (e) => {
          if (e.timeStamp < swallowUntil) { e.preventDefault(); e.stopPropagation(); swallowUntil = 0; }
        }, true);
        head.addEventListener('touchstart', (e) => {
          const t = e.touches[0]; if (t) head._t0 = { x: t.clientX, y: t.clientY };
        }, { passive: true });
        head.addEventListener('touchmove', (e) => {
          const t = e.touches[0], o = head._t0;
          if (this.floorDragging || (t && o && Math.abs(t.clientY - o.y) > Math.abs(t.clientX - o.x))) e.preventDefault();
        }, { passive: false });
        // A tap on the header's bare ground puts the panel away (the owner,
        // 2026-12-08: "simple click or tap on that header also could close
        // it"); the pills, the ring, the push age, the time and the other
        // buttons keep their own taps. This took the place of the
        // double-click that restored the default height, whose first click
        // now closes; the grip's Home and End keys still set the height.
        // Put away, the same tap opens it (the owner, 2026-12-09: "clicking
        // the footer would bring up the floor panel"), the time included.
        head.addEventListener('click', (e) => {
          if (e.defaultPrevented) return;
          if (!this.bottom) {
            if (!this.footerOn || e.target.closest('button, a, [role="separator"]')) return;
            this.openPanel();
            return;
          }
          if (e.target.closest('button, a, [role="separator"], [data-fab-floor-time]')) return;
          this.closeFloor();
        });
      },
      // The grip's keys: up and down by 2 points, Page keys by 10, Home and
      // End to the limits. Each step is kept.
      floorKey(e) {
        const step = { ArrowUp: 2, ArrowDown: -2, PageUp: 10, PageDown: -10 }[e.key];
        const to = e.key === 'Home' ? 85 : e.key === 'End' ? 15 : step != null ? this.bottomPct + step : null;
        if (to == null) return;
        e.preventDefault();
        this.bottomPct = Math.max(15, Math.min(85, Math.round(to)));
        try { localStorage.setItem(this._bottomKey(), String(this.bottomPct)); } catch (err) {}
      },
      // The header's one refresh, for whichever of the four read views shows.
      // THE TRACK AND THE BAR KEEP STEP, through the strip driver every
      // drawn strip in the app uses (kits/swipe-deck.js, swipeDeck.strip;
      // strip-one-owner.test.mjs holds that there is one). A swipe that
      // settles on a page names it, as a pill tap would (onSlide), and a
      // pill or openFloor puts the track on its page: travelling between
      // subjects, at once on arrival. The kit loads when the panel first
      // shows a subject.
      _floorStrip: null,
      async _floorDriver() {
        if (this._floorStrip) return this._floorStrip;
        try {
          if (!window.swipeDeck) await this._selfLoad('kits/swipe-deck.js', () => !!window.swipeDeck);
        } catch (e) { return null; }
        if (!window.swipeDeck?.strip || this._floorStrip) return this._floorStrip;
        this._floorStrip = window.swipeDeck.strip({
          el: () => this.$refs.floorTrack,
          at: () => this._floorKeys().indexOf(this.bottom),
          onSlide: (i) => { const key = this._floorKeys()[i]; if (key && this.FLOOR_SUBJECTS.includes(this.bottom)) this.bottom = key; },
        });
        return this._floorStrip;
      },
      async _floorTrackTo(key, travel) {
        const d = await this._floorDriver();
        const i = this._floorKeys().indexOf(key);
        if (!d || i < 0 || this.bottom !== key) return;
        // A pill tap lands at once (the owner, 2026-12-08: the smooth run
        // across the track "takes too long"); a swipe still scrolls natively.
        this.$nextTick(() => { if (travel) d.go(i, true); else d.jump(i); });
      },
      floorTrackScroll() { if (this._floorStrip) this._floorStrip.scrolled(); },
      // The subjects on the track, in order: every one but a docked page.
      _floorKeys() {
        const t = this.$refs.floorTrack;
        return t ? [...t.querySelectorAll(':scope > [data-fab-floor-page]')].map(k => k.dataset.fabFloorPage) : this.FLOOR_SUBJECTS.slice();
      },
      // THE DOCK, two subjects at once (the owner, 2026-12-08: drag a tab
      // "down from the floor panel header into the floor panel to dock"
      // it). A pill dragged down into the body (floorDragAt) docks its
      // page: the page's own element moves off the track into the column
      // beside it, below it under 640px, so its rows keep their state and
      // bindings, and the track and its pills go on without it. Docking
      // the page in view puts the track on its neighbour. The column's
      // close, or a tap on the docked page's pill, puts the page back on
      // the track. One page docks at a time, kept in this browser.
      floorDock: '',
      floorDockDrag: null,
      _floorDockKey: 'fab-floor-dock',
      floorDockSet(key) {
        if (!this.FLOOR_SUBJECTS.includes(key)) return;
        if (key === this.bottom) {
          const keys = this._floorKeys().filter(k => k !== key && k !== this.floorDock);
          const at = this.FLOOR_SUBJECTS.indexOf(key);
          const next = keys.find(k => this.FLOOR_SUBJECTS.indexOf(k) > at) || keys[keys.length - 1];
          if (!next) return;
          this.floorDock = key;
          this.bottom = next;
        } else this.floorDock = key;
        try { localStorage.setItem(this._floorDockKey, key); } catch (e) {}
        this._floorDockPlace();
      },
      floorUndock() {
        this.floorDock = '';
        try { localStorage.removeItem(this._floorDockKey); } catch (e) {}
        this._floorDockPlace();
        if (this.FLOOR_SUBJECTS.includes(this.bottom)) this._floorTrackTo(this.bottom, false);
      },
      // Puts each page where floorDock says: the docked one in the column,
      // the rest on the track in FLOOR_SUBJECTS order. Moving an element in
      // one call is a move to Alpine (it skips a node removed and added in
      // the same mutation batch), so the page is not torn down.
      _floorDockPlace() {
        const t = this.$refs.floorTrack, host = this.$refs.floorDockHost;
        if (!t || !host) return;
        const order = this.FLOOR_SUBJECTS;
        for (const el of [...host.querySelectorAll(':scope > [data-fab-floor-page]')]) {
          if (el.dataset.fabFloorPage === this.floorDock) continue;
          const at = order.indexOf(el.dataset.fabFloorPage);
          const after = [...t.querySelectorAll(':scope > [data-fab-floor-page]')].find(k => order.indexOf(k.dataset.fabFloorPage) > at);
          t.insertBefore(el, after || null);
        }
        const page = this.floorDock && t.querySelector(':scope > [data-fab-floor-page="' + this.floorDock + '"]');
        if (page) host.appendChild(page);
        if (this.floorDock) this.$nextTick(() => this._floorDriver().then(d => d && d.jump()));
      },
      get floorDockLabel() { return this.floorDock === 'branches' ? this.pageIdent.full : (FLOOR_VIEWS.find(v => v.key === this.floorDock) || {}).label || ''; },
      // THE BRANCHES SUBJECT answers two questions about the page in view:
      // what work on it is not on the default branch yet (Pending), and what
      // landed on it lately (Recently landed). Everything else the branch scan
      // flags stays one tap away under "older branches".
      //
      // The candidates are the ref bar's branch scan (loadPageBranches): the
      // branches whose tip holds a different copy of the page. That blob test
      // alone overcounts, since a branch cut before main last changed the page
      // differs without touching it (372 rows on app/index.html, 2026-12-08).
      // So a candidate is Pending only when its own commits touch the page:
      //   - with an open PR, when the PR's changed files include the path
      //     (the PR file list the New page reads, _recentEnrich), whether or
      //     not the scan reached the PR's branch;
      //   - without one, when the three-dot compare of the default branch and
      //     the branch lists the path, read only for a branch whose tip is
      //     newer than FLOOR_CUTOFF_DAYS and whose last PR did not merge or
      //     close, at most FLOOR_COMPARES of them per scan.
      // Recently landed is the New page's merged search (_mergedLoad, the
      // last MERGED_DAYS days) narrowed to PRs whose files include the path.
      // floorAct is the activity cache's entry for this repo: its scan group
      // (BranchStatus.classify) marks a branch landed or stranded, and its
      // any-state PR index (branchPRs) names a PR that merged or closed.
      FLOOR_CUTOFF_DAYS: 30,
      FLOOR_COMPARES: 20,
      FLOOR_OPEN_PRS: 40,
      // Recently landed shows its newest FLOOR_LANDED until expanded: a busy
      // page took 72 merged PRs in 14 days (app/index.html, 2026-12-08).
      FLOOR_LANDED: 6, floorLandedOpen: false,
      floorAct: null, floorActFor: '', floorActLoading: false,
      floorTouch: {}, floorTouchFor: '', floorTouchLoading: false,
      floorPulls: [], floorOlderOpen: false,
      async loadFloorBranches(force) {
        if (!this.open) { this.detect(); this.refreshLayers(); }
        if (!this.path || this.subjectLocal) return;
        const repo = this.repo, path = this.path, token = this._savedToken();
        const scan = this.loadPageBranches(force);
        if (!repo || !token) return;
        await Promise.all([scan, this._floorActRead(force, repo, token)]);
        await Promise.all([this._floorTouchRead(force, repo, path, token), this._floorLandedRead(force, token)]);
      },
      async _floorActRead(force, repo, token) {
        if (this.floorActLoading || (!force && this.floorActFor === repo)) return;
        this.floorActLoading = true;
        try {
          const repos = (!force && this._recentRepos) || await this._recentActivity(token, force);
          if (!this._recentRepos) this._recentRepos = repos;
          this.floorAct = (repos && repos[repo]) || null;
          this.floorActFor = repo;
        } catch (e) { this.floorAct = null; }
        finally { this.floorActLoading = false; }
      },
      _floorLast() {
        const act = this.floorActFor === this.repo ? this.floorAct : null;
        return {
          group: new Map(((act && act.scan && act.scan.branches) || []).map(b => [b.name, b.group || ''])),
          last: new Map(((act && act.branchPRs) || []).filter(p => p && p.head).map(p => [p.head, p])),
        };
      },
      // Which candidates touch the page, for this repo and path: { [branch]:
      // { via: 'pr' | 'compare', touches } }. A branch left out is unchecked.
      async _floorTouchRead(force, repo, path, token) {
        const key = repo + '|' + path;
        if (this.floorTouchLoading || (!force && this.floorTouchFor === key)) return;
        this.floorTouchLoading = true;
        const touch = {};
        try {
          const gh = new window.GH({ repo, token });
          let pulls = [];
          try { pulls = await this._scanRead('pulls|' + repo, () => gh.pulls('open', 100)); } catch (e) { pulls = []; }
          const open = new Map((pulls || []).map(p => [p.head, p]));
          const { group, last } = this._floorLast();
          const rows = this.pageBranches.filter(b => b.status === 'differs');
          if (!window.RecentRenders) await this._selfLoad('kits/recent-renders.js', () => !!window.RecentRenders).catch(() => {});
          const R = window.RecentRenders;
          // Every open PR (the newest FLOOR_OPEN_PRS by update), not only
          // those on a scanned branch: the scan reads at most 500 heads, and a
          // PR is the surest sign of pending work.
          const withPr = (pulls || []).slice().sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''))
            .slice(0, this.FLOOR_OPEN_PRS).map(p => ({ head: p.head, pr: { repo, number: p.number, updatedAt: p.updatedAt } }));
          if (R && withPr.length) {
            await this._recentEnrich(withPr.map(x => x.pr), token);
            for (const { head, pr } of withPr) {
              const files = this._recentFiles[R.filesKey(pr)];
              if (files) touch[head] = { via: 'pr', touches: files.includes(path) };
            }
          }
          const cut = Date.now() - this.FLOOR_CUTOFF_DAYS * 86400000;
          const base = this.pageBranches.find(b => b.status === 'baseline');
          const ask = rows.filter(b => !open.has(b.name) && group.get(b.name) !== 'landed'
            && !['merged', 'closed'].includes((last.get(b.name) || {}).state) && Date.parse(b.date) >= cut)
            .slice(0, this.FLOOR_COMPARES);
          for (let i = 0; i < ask.length; i += 6) {
            await Promise.all(ask.slice(i, i + 6).map(async b => {
              const files = await this._floorCompareFiles(gh, repo, base, b).catch(() => null);
              if (files) touch[b.name] = { via: 'compare', touches: files.includes(path) };
            }));
          }
          if (this.repo + '|' + this.path === key) { this.floorPulls = pulls || []; this.floorTouch = touch; this.floorTouchFor = key; }
        } finally { this.floorTouchLoading = false; }
      },
      // The files a branch changes since it left the default branch (the
      // three-dot compare), kept in this browser's session under both tips,
      // since a pair of commits names one answer. The divergence memo
      // (_div) takes the ahead and behind counts the same call returns.
      async _floorCompareFiles(gh, repo, base, b) {
        const name = this.defaultBranch || 'main';
        const store = 'wt:floorCompare:' + repo + '|' + ((base && base.sha) || name) + '...' + (b.sha || b.name);
        try { const held = sessionStorage.getItem(store); if (held && base && base.sha && b.sha) return JSON.parse(held); } catch (e) {}
        const c = await gh.compare(name, b.name);
        const files = ((c && c.files) || []).map(f => f.filename);
        this._div[repo + '|' + name + '...' + b.name] = { ahead: c.ahead_by || 0, behind: c.behind_by || 0, merged: (c.ahead_by || 0) === 0 };
        try { sessionStorage.setItem(store, JSON.stringify(files)); } catch (e) {}
        return files;
      },
      // The New page's merged search, read here when it is older than a
      // minute, so Recently landed has something to narrow.
      async _floorLandedRead(force, token) {
        if (this.mergedLoading || this.pagesSession) return;
        if (!force && this.mergedAt && Date.now() - this.mergedAt < 60000) return;
        await this._mergedLoad(token).catch((e) => { this.mergedError = 'Could not search merged pull requests: ' + (e?.message || e); });
      },
      // THE CLASSIFICATION, pure. `rows` are the branch scan's rows, `open`
      // maps a head to its open PR, `last` a head to its latest PR in any
      // state, `group` a head to the crawl's verdict, `touch` is
      // _floorTouchRead's answer and `cutoff` the oldest tip time (ms) worth
      // a compare. Each differing row goes to `pending` or to `older` with
      // its reason: landed, merged, closed, stale (tip before the cutoff),
      // untouched (its commits leave the page alone) or unchecked (no answer
      // yet, or past the compare cap). Pending puts rows with an open PR
      // first, then newest tip first; older is newest first.
      floorSort(rows, { open = new Map(), last = new Map(), group = new Map(), touch = {}, cutoff = 0 } = {}) {
        const pending = [], older = [];
        const judged = t => !t ? 'unchecked' : t.touches ? '' : 'untouched';
        for (const b of rows || []) {
          if (b.status !== 'differs') continue;
          const pr = open.get(b.name), prev = !pr && last.get(b.name);
          const why = group.get(b.name) === 'landed' ? 'landed'
            : pr ? judged(touch[b.name])
            : prev && (prev.state === 'merged' || prev.state === 'closed') ? prev.state
            : !(Date.parse(b.date) >= cutoff) ? 'stale'
            : judged(touch[b.name]);
          (why ? older : pending).push({ ...b, why, openPr: !!pr });
        }
        const newest = (a, b) => (b.date || '').localeCompare(a.date || '');
        pending.sort((a, b) => (b.openPr - a.openPr) || newest(a, b));
        older.sort(newest);
        return { pending, older };
      },
      get floorSorted() {
        const key = this.repo + '|' + this.path;
        const { group, last } = this._floorLast();
        const touch = this.floorTouchFor === key ? this.floorTouch : {};
        const open = new Map((this.floorTouchFor === key ? this.floorPulls : []).map(p => [p.head, p]));
        // An open PR whose files change the page counts even when the scan
        // did not reach its branch; it stands in as a row of its own.
        const scanned = new Set(this.pageBranches.map(b => b.name));
        const extra = [...open.values()].filter(p => !scanned.has(p.head) && touch[p.head] && touch[p.head].touches)
          .map(p => ({ name: p.head, status: 'differs', date: p.updatedAt || '', ago: '' }));
        const { pending, older } = this.floorSort([...this.pageBranches, ...extra], { open, last, group, touch,
          cutoff: Date.now() - this.FLOOR_CUTOFF_DAYS * 86400000 });
        const STATE = { merged: ['Merged', 'badge-secondary'], closed: ['Closed', 'badge-error'] };
        const dress = b => {
          const pr = open.get(b.name) || b.pr, prev = !pr && last.get(b.name);
          const st = pr ? (pr.draft ? ['Draft', 'badge-neutral'] : ['Open', 'badge-success'])
                   : prev ? (STATE[prev.state] || (prev.draft ? ['Draft', 'badge-neutral'] : ['Open', 'badge-success'])) : null;
          const src = pr || prev;
          return { ...b, stranded: group.get(b.name) === 'stranded',
                   prRow: src ? { number: src.number, title: src.title || '', label: st[0], cls: st[1] } : null };
        };
        return { pending: pending.map(dress), older: older.map(dress) };
      },
      // Pending: the branches whose own commits change this page and are not
      // on the default branch. The pill counts these.
      get floorBranches() { return this.floorSorted.pending; },
      get floorOlder() { return this.floorSorted.older; },
      // Recently landed: the merged PRs of the last MERGED_DAYS days whose
      // files include this page, newest merge first.
      get floorLanded() {
        const repo = this.repo, path = this.path;
        if (!repo || !path) return [];
        return (this.mergedChanges || []).filter(m => m.repo === repo && (m.paths || []).includes(path))
          .sort((a, b) => String(b.at).localeCompare(String(a.at)));
      },
      get floorBranchesNote() {
        if (this.subjectLocal || !this.path) return 'This view is not a file in a repository.';
        if (!this.pageBranchesLoaded) return '';
        if (this.branchNote) return 'Save a GitHub token to tell which branches change this page.';
        if (this.floorTouchLoading) return '';
        return this.floorBranches.length ? '' : 'No pending branch work changes this page.';
      },
      // The ring's tap reads the page in view and the activity cache again;
      // the clock's tick calls it with auto set, which leaves the Branches
      // scan (dozens of requests) and the Stage's files to their own taps.
      floorRefresh(auto) {
        if (!auto) this.loadRecent(true);
        if (auto && (this.bottom === 'branches' || this.bottom === 'stage' || this.bottom === 'threads' || this.bottom === 'search')) return;
        const go = { search: () => this.floorSearchBrowsing && this.floorSearchRun(), branches: () => this.loadFloorBranches(true), new: () => this.loadPages(true), standing: () => this.loadStanding(true), threads: () => this.loadFloorThreads(true), finds: () => this.loadFloorFinds(true),
          stage: () => { this.stageTexts = {}; const r = this.floorStaged.find(x => x.key === this.stageOpen); if (r) this._stageRead(r).catch(() => {}); } }[this.bottom];
        if (go) go();
        else if (this.floorParts[this.bottom]) this.floorParts[this.bottom].refresh(auto);
      },
      get floorLoading() {
        return { search: this.floorSearchBusy, branches: this.pageBranchesLoading || this.floorActLoading || this.floorTouchLoading, new: this.newsLoading, recent: this.recentLoading, standing: this.standingLoading, threads: this.floorThreadsLoading, finds: this.floorFindsLoading }[this.bottom] || !!this.floorParts[this.bottom]?.busy() || false;
      },
      get floorBusy() { return this.floorLoading || this.recentLoading; },
      get floorRefreshTip() {
        if (this.floorBusy) return 'Reading again…';
        const next = this.recentAt ? '. Next read in ' + this.recentDueIn : '';
        return ({ files: 'Read the folder again', branches: 'Scan the branches again', new: 'Read the headlines again', recent: 'Read the activity cache again', standing: 'Read the session index again',
          threads: 'Read the threads again', finds: 'Read the finds again', questions: 'Read the questions again', stage: 'Read the staged repo files again' }[this.bottom] || 'Read again') + next;
      },

      // Load + mount the rich debugConsole panel into the footer. Self-loads
      // the kit and component via gh.load so pages that only pull fab.js
      // still get the upgrade; on failure we keep the inline fallback list.
      // gh.load executes its file synchronously, but the fetch underneath it
      // can hang (a stuck connection leaves the load promise unsettled). A bare
      // `await gh.load(...)` here would then dangle forever and the rich panel
      // would never mount — yet we'd never fall back either. So race each
      // self-load against a timeout and retry once: a fresh gh.load issues a
      // new fetch, which often clears a transient stall; a hard stall bails to
      // the inline fallback list instead of hanging. `isReady` short-circuits
      // once the file has registered, so a merely-slow load isn't retried.
      async _selfLoad(path, isReady, { tries = 2, timeoutMs = 8000 } = {}) {
        for (let i = 0; i < tries && !isReady(); i++) {
          try {
            // Pass `by` explicitly — an Alpine method can't reach the scoped
            // `gh` handed to fab.js at load time, so stamp the attribution here
            // (the load wrapper honors opts.by ahead of any other signal).
            let timer;
            await Promise.race([
              window.gh.load(path, { by: 'alpineComponents/fab.js' }),
              new Promise((_, rej) => { timer = setTimeout(() => rej(new Error('self-load timeout')), timeoutMs); })
            ]).finally(() => clearTimeout(timer));
          } catch (e) {}
        }
        return isReady();
      },

      async _mountConsolePanel() {
        if (this.consolePanelReady) return;
        try {
          if (window.gh) {
            if (!window.consoleKit) await this._selfLoad('kits/console.js', () => !!window.consoleKit);
            if (!window.__debugConsoleRegistered) await this._selfLoad('alpineComponents/console.js', () => !!window.__debugConsoleRegistered);
          }
          if (!window.__debugConsoleRegistered || !window.Alpine) return;
          await this.$nextTick();
          const host = this.$refs.consoleHost;
          if (!host || host.getAttribute('x-data')) return;
          host.setAttribute('x-data', 'debugConsole');
          window.Alpine.initTree(host);
          this.consolePanelReady = true;
        } catch (e) {}
      },

      clearConsole() {
        if (window.consoleKit) console.clear();
        else this.consoleLogs = [];
      },

      _ago(dateStr) { return window.GH?.ago?.(dateStr) || ''; },
      // An age without "ago", as the Topics page draws it: 5m, 3h.
      _age(dateStr) { const a = this._ago(dateStr); return a === 'just now' ? 'now' : a.replace(/ ago$/, ''); },

      // "What am I looking at?" Reads recent commits for the booted ref and
      // tells the story up to that tip: the latest PR merge that precedes it
      // (the version), plus any commits sitting on top of that merge. On main
      // those extra commits are direct pushes; on a branch they're its own
      // unmerged commits. The PR number comes from the merge commit subject
      // (Merge pull request #N) and its title from the body, so nothing needs
      // hand-stamping. Lazy: fires on first drawer open, refreshable.
      async loadVersion(force) {
        if (force) this.verLoaded = false;
        if (this.verLoaded || this.verLoading) return;
        if (!window.GH) { this.verError = 'window.GH not available on this page'; return; }
        this.verError = '';
        this.verLoading = true;
        const repo = this.repo || 'mehrlander/web-tools';
        // Prefer the ref gh-api.js actually booted from (set on a ?use= page),
        // since that's the code running; fall back to the page's own ref. In a
        // toss, __bundleRef pins the SHELL's lib chain, not the subject — the
        // adopted ref is the one the viewer is looking at, so use it directly.
        const ref = this.viaToss ? (this.ref || 'main') : (window.__bundleRef || this.ref || 'main');
        const token = this._savedToken();
        try {
          const gh = new window.GH({ repo, ref, token });
          // quiet: a background version check must never hijack the page with
          // the token-entry prompt on a 401/403 — we surface verError instead.
          const list = await gh.req('commits?sha=' + encodeURIComponent(ref) + '&per_page=30', { quiet: true });
          const tip = list[0];
          let mergeIdx = -1, pr = null;
          for (let i = 0; i < list.length; i++) {
            const m = list[i].commit.message.split('\n')[0].match(/^Merge pull request #(\d+)/);
            if (m) { mergeIdx = i; pr = m[1]; break; }
          }
          const merge = mergeIdx >= 0 ? list[mergeIdx] : null;
          let prTitle = '';
          if (merge) {
            const lines = merge.commit.message.split('\n').map(l => l.trim()).filter(Boolean);
            if (lines.length > 1) prTitle = lines[lines.length - 1].slice(0, 80);
          }
          const dated = merge || tip;
          this.ver = {
            ref,
            sha: tip ? tip.sha.slice(0, 7) : '',
            tipUrl: tip ? tip.html_url : '',
            pr,
            prTitle,
            prUrl: pr ? window.RepoAddress.github.pull(repo, pr) : '',
            since: mergeIdx >= 0 ? mergeIdx : list.length,
            ago: dated ? this._ago(dated.commit.committer.date) : ''
          };
          this.verLoaded = true;
        } catch (e) {
          this.verError = 'Version: ' + ((e && e.message) || String(e));
        }
        this.verLoading = false;
      },

      // Mode detection. previewRef is the ref this view is running off of, if
      // any: the adopted subject ref inside a toss, else a ?use= lib pin (the
      // real query param, or __bundleRef set by a blob boot). offRef is the
      // boolean the launcher and escape handle key on. viewingRef is the ref
      // the page is actually rendered at (the branch list marks it "current",
      // distinct from frameRef, the pending selection awaiting a toss).

      // The default branch is not a preview. A toss (or ?use=) AT the default
      // branch renders exactly the code the live page serves, so it gets the
      // neutral launcher and no escape banner — the banner's only offer is
      // "return to main," which is nothing when main is what you're looking at.
      // The mechanism (toss vs direct) is not the question; the ref is. Mirrors
      // explorer.js's offRef, which already keys on ref !== defaultRef.
      _offDefault(ref) {
        if (!ref) return null;
        return ref === (this.defaultBranch || 'main') ? null : ref;
      },
      get previewRef() {
        // A toss adopts a subject ref; a ?use= page carries the ref in the real
        // query param. (window.__bundleRef is NOT a signal — a normal boot sets
        // it to the default branch, so it can't distinguish off-canonical.)
        if (this.viaToss) return this._offDefault(this.ref || 'main');
        // A top-level toss: the ref its address names, which is the page's
        // own; `use` is the Web Tools library's, which for another repo's page
        // is not the page's.
        const top = this._topAddress();
        if (top) return this._offDefault(top.ref);
        // ...but only if the page HONORED it. Not every page's boot block
        // reads ?use=; several hardcode the default branch, and on those the
        // param sits in the address bar doing nothing. Reporting a preview the
        // page is not running is worse than reporting none: you go looking for
        // branch behavior in default-branch code. window.gh.ref is what the
        // loader is actually pinned to, so it settles it.
        if (this.ignoredUse) return null;
        try { const u = new URLSearchParams(location.search).get('use'); if (u) return this._offDefault(u); } catch (e) {}
        return null;
      },

      // The ref the loader is actually pinned to, as opposed to the one the
      // address bar asks for. this.ref is the mount's declared ref (data-ref,
      // or a toss subject's), which is not the same question.
      // Inside a toss the loader that matters is the FRAME's, since this
      // window's gh is the host's and is main by construction (PR #823).
      get loaderRef() {
        if (this.viaToss) return (this.frameLib && this.frameLib.got) || this.ref || 'main';
        return (window.gh && window.gh.ref) || this.ref || 'main';
      },

      // A version was asked for and the loader booted something else. Outside
      // a toss the ask is ?use= in the address bar and the answer this
      // window's gh. Inside one, both come from the framed page by the rule
      // the layer strip applies (_libOf): the ask is what the renderer
      // resolved, the answer the frame's own loader. Until 2026-09-28 this
      // returned '' inside a toss, which switched the check off on the route
      // every branch page is handed over on.
      get ignoredUse() {
        if (this.viaToss) {
          const f = this.frameLib;
          return f && f.got !== f.want ? f.want : '';
        }
        let asked = '';
        try { asked = new URLSearchParams(location.search).get('use') || ''; } catch (e) { return ''; }
        if (!asked) return '';
        const actual = (window.gh && window.gh.ref) || '';
        return actual && actual !== asked ? asked : '';
      },
      get offRef() { return !!this.previewRef; },
      get viewingRef() { return this.previewRef || this.defaultBranch || 'main'; },

      // Is there a deployed page to leave a preview FOR? Three things have to be
      // true, and all three were assumed until 2026-08-20, which is how the
      // escape button came to offer a github.io URL that 404s for every private
      // repo in the estate.
      //
      // A ROUTED subject is read through a renderer at every ref, so it has no
      // page of its own; goToRef carried that one case as a special case from
      // the day the data route landed, and it is this predicate's first clause
      // now. A LOCAL subject is a paste, with no repo behind it. And a repo
      // serving no Pages has no deployed twin at ANY ref: for those the toss is
      // not a preview of the page, it IS the page, which is the whole of home
      // and every other private repo here.
      //
      // Unasked (null) reads as true, so nothing changes for a Pages-served
      // page before the flag lands.
      get liveTwin() {
        if (this.subjectRoute || this.subjectLocal) return false;
        return this.subjectPages !== false;
      },

      // A selection worth acting on: one that is not already what you are looking
      // at. The toss button keys on this, so it is present exactly when it would
      // change something.
      get refPending() { return (this.frameRef || 'main') !== this.viewingRef; },

      // The canonical deployed URL for the current subject, if it has one
      // (a github.io Pages page). Empty for a repo that isn't Pages-served.
      canonicalUrl() {
        if (!this.liveTwin) return '';
        if (!this.repo || !this.path) return '';
        const [owner, name] = this.repo.split('/');
        if (!owner || !name) return '';
        return 'https://' + owner + '.github.io/' + name + '/' + this.path;
      },

      // Leave the preview for the live page. From a toss, go to the subject's
      // canonical deployed URL; from a ?use= page, drop the use param and reload.
      returnToLive() {
        // With no deployed twin the canonical version is this same view at the
        // default branch, read through the renderer like every other ref. So
        // re-address in place rather than leaving for a URL that 404s, which is
        // what an empty canonicalUrl used to turn into: a button that did
        // nothing at all.
        if (!this.liveTwin) return this.renderAtRef(this.defaultBranch || 'main');
        this._handOffDrawer();
        if (this.viaToss) {
          const url = this.canonicalUrl();
          if (url) location.href = url;
          return;
        }
        // A top-level toss has no ?use= to drop: dropping it reloaded the
        // same pinned page. Its live page is the deployed one, with the
        // page's own query.
        if (this._topAddress()) {
          const url = this.topLiveUrl;
          if (url) location.href = url;
          return;
        }
        try {
          const u = new URL(location.href);
          u.searchParams.delete('use');
          location.href = u.toString();
        } catch (e) { location.reload(); }
      },

      // The toss address for the picked ref — toss-render's #gh mode, which only
      // accepts allowlisted owners (so no toss for other repos). Inside a toss
      // the fab already IS the renderer, so re-addressing goes via __tossNavigate.
      get tossUrl() {
        if (this.viaToss) return '';
        if (this._topAddress()) return this._topUrlAt(this.frameRef || 'main');
        if (!this.repo || !this.path || this.repo.split('/')[0] !== 'mehrlander') return '';
        return 'https://mehrlander.github.io/web-tools/pages/toss-render.html#gh=' +
          this.repo + '@' + (this.frameRef || 'main') + ':' + this.path;
      },


      // The interesting rows: the baseline, anything holding a different copy
      // of this page, and anything unjudged. The bulk (same bytes, or no copy
      // at all) is real but not worth the height until asked for.
      //
      // For a documentation path the sanctioned copies (main, then the
      // holder) lead, and the unsanctioned ones show only while their group
      // is open, apart from the one on screen.
      get visibleBranches() {
        const shown = this.showAllBranches ? this.pageBranches : this.pageBranches.filter(b =>
          b.status !== 'same' && b.status !== 'missing' || b.name === this.frameRef);
        const ctx = this.docCtx;
        if (!ctx) return shown;
        const { sanctioned, unsanctioned, rest } = window.DocCopies.partition(shown, ctx);
        return [...sanctioned,
                ...unsanctioned.filter(b => this.showUnsanctioned || b.name === this.frameRef), ...rest];
      },
      get hiddenBranchCount() {
        const seen = new Set(this.visibleBranches);
        return this.pageBranches.filter(b => !seen.has(b) && this.copyOf(b) !== 'unsanctioned').length;
      },

      // Expanding reveals rows that were never worth a compare call; fill in
      // the newly visible ones (still capped, see loadDivergence).
      expandBranches() {
        this.showAllBranches = !this.showAllBranches;
        if (this.showAllBranches && this._branchGh) this.$nextTick(() => this.loadDivergence(this._branchGh));
      },

      // Pure classification for the branch scan: mark each branch by how its
      // copy of the page relates to the default branch's, and order the list
      // baseline → differs → unknown → same → missing, newest-first within a
      // group. "Differs" is the row the tab exists for: a branch carrying
      // another version of the page you are looking at.
      classifyRows(branches, defaultBranch, defaultOid) {
        const rows = branches.map(b => ({
          ...b,
          div: null, divBusy: false,   // filled lazily by loadDivergence()
          pr: null,                    // filled by loadBranchPulls()
          session: '',                 // authoring session, same loader
          status: b.name === defaultBranch ? 'baseline'
                : !('fileOid' in b) ? 'unknown'
                : !b.fileOid ? 'missing'
                : b.fileOid === defaultOid ? 'same' : 'differs'
        }));
        const rank = { baseline: 0, differs: 1, unknown: 2, same: 3, missing: 4 };
        return rows.sort((a, b) =>
          (rank[a.status] - rank[b.status]) || (b.date || '').localeCompare(a.date || ''));
      },

      // The render tab's scan: which branches hold a DIFFERENT version of
      // this page? One GraphQL round-trip (branchesForPath) compares the
      // page's blob id at every branch tip against the default branch; when
      // that path is unavailable (no token, old gh-fetch), degrade to a plain
      // dated list with status 'unknown' — still selectable, just unjudged.
      // The scan's reads, behind a sixty-second read-through cache.
      //
      // "Which branches carry a different copy of THIS path" is genuinely
      // per-file, so it reloads on every swipe of the file deck and should.
      // What it should not do is re-ask for a file the reader has already been
      // on: a deck is swiped back and forth, and without this, stepping four
      // files along and four back is eight scans for four answers. Same TTL
      // and the same reasoning as kits/branch-brief.js: a cache that describes
      // one reading pass is the only kind that keeps a live-read claim honest.
      // The PROMISE is stored, so a swipe that lands mid-flight joins the read
      // rather than starting a second one, and a rejection evicts itself so a
      // failure is not the answer for a minute.
      _scan: {},
      _scanRead(key, make) {
        const now = Date.now();
        const hit = this._scan[key];
        if (hit && now - hit.at < 60000) return hit.p;
        const p = make();
        this._scan[key] = { at: now, p };
        p.catch(() => { if (this._scan[key]?.p === p) delete this._scan[key]; });
        return p;
      },

      // Returns the scan in flight, so a caller that needs the rows (the
      // floor's Branches page) can wait on a scan another caller started.
      _pageScanP: null,
      loadPageBranches(force) {
        if (force) { this.pageBranchesLoaded = false; this._scan = {}; this._div = {}; }
        if (this.pageBranchesLoading) return this._pageScanP;
        if (this.pageBranchesLoaded) return Promise.resolve();
        return (this._pageScanP = this._loadPageBranches());
      },
      async _loadPageBranches() {
        if (!window.GH) { this.frameError = 'window.GH not available on this page'; return; }
        this.frameError = '';
        this.branchNote = '';
        this.pageBranchesLoading = true;
        const token = this._savedToken();
        try {
          const tmp = new window.GH({ repo: this.repo || 'mehrlander/web-tools', token });
          if (typeof tmp.branches !== 'function') {
            this.frameError = 'gh-fetch.js not loaded (branches() unavailable)';
          } else {
            let rows = null;
            if (this.path && typeof tmp.branchesForPath === 'function') {
              try {
                const r = await this._scanRead('path|' + this.repo + '|' + this.path,
                                                 () => tmp.branchesForPath(this.path));
                this.defaultBranch = r.defaultBranch || 'main';
                rows = this.classifyRows(r.branches, this.defaultBranch, r.defaultOid);
              } catch (e) { /* degrade below */ }
            }
            if (!rows) {
              this.branchNote = 'File comparison unavailable (needs a token) — showing all branches.';
              // Keyed on the REPO alone, not the path: this is the whole
              // branch list, which is what makes it the degraded answer.
              let list;
              try {
                list = typeof tmp.branchesDated === 'function'
                  ? await this._scanRead('all|' + this.repo, () => tmp.branchesDated()) : null;
              } catch (e) { list = null; }
              if (!list) list = (await this._scanRead('bare|' + this.repo, () => tmp.branches()))
                .map(b => ({ name: b.name, date: '', ago: '' }));
              rows = this.classifyRows(list, this.defaultBranch, null);
            }
            this.pageBranches = rows;
            this.pageBranchesLoaded = true;
            this._branchGh = tmp;
            // The guide rendered before the scan knew the branch names; a
            // slashed ref in one of its blob links may split better now.
            this.renderPrBody(true);
            this.loadPagesFlag(tmp);
            this.loadDivergence(tmp);
            this.loadBranchPulls(tmp);
          }
        } catch (e) {
          this.frameError = 'Branches: ' + ((e && e.message) || String(e));
        }
        this.pageBranchesLoading = false;
      },

      // ── The layer stack ────────────────────────────────────────────────
      //
      // A page reaches the screen through a stack of frames: a toss puts the
      // renderer over the page, the app view puts the app over both. Every pane
      // in this drawer answers about exactly ONE of them, and until this it
      // picked one silently, which is how the app view came to report the app
      // while you were reading a page from another repo.
      //
      // DERIVED BY WALKING, not by remembering an announcement. The difference
      // is what happens when a frame goes away: an announced subject outlives
      // its frame and has to be cleared by whoever removed it, and nobody does,
      // so the drawer would describe a page no longer on screen. A walk has
      // nothing to clear.
      //
      // Each window contributes one layer, named two ways. A frame with an
      // address of its own names itself (the same github.io inference infer()
      // runs for this document). A frame with no usable address is the rendered
      // subject: toss-render mounts it from a blob: URL, so its parent's
      // __tossSubject announcement is the only name it has. Both cases descend,
      // which is what makes a toss of a toss come out as four rows rather than
      // stopping at the first one.

      _resolveSubject(s0) {
        return (s0 && s0.repo && !s0.route && this._routedFromAddress(s0)) || s0;
      },

      // owner/repo plus path from a github.io address, or null.
      _fromPagesUrl(loc) {
        let host = '', path = '';
        try { host = loc.hostname || ''; path = loc.pathname || ''; } catch (e) { return null; }
        const m = host.match(/^([^.]+)\.github\.io$/);
        if (!m) return null;
        const owner = m[1];
        const segs = path.replace(/^\/+|\/+$/g, '').split('/').filter(Boolean);
        if (!segs.length) return { repo: owner + '/' + owner + '.github.io', path: '' };
        return { repo: owner + '/' + segs[0], path: segs.slice(1).join('/') };
      },

      // The child window holding content, or null. Cross-origin access throws,
      // which is the answer rather than an error: that layer is sealed and the
      // strip says so instead of implying a shorter stack.
      _contentChild(w) {
        let count = 0;
        try { count = w.frames.length; } catch (e) { return null; }
        for (let i = 0; i < count; i++) {
          try {
            const kid = w.frames[i];
            void kid.location.href;         // throws for cross-origin
            return { win: kid, sealed: false };
          } catch (e) { return { win: null, sealed: true }; }
        }
        return null;
      },

      // WHAT A LAYER RAN, BESIDE WHAT IT WAS ASKED FOR. The row's ref is read
      // off the address or the renderer's announcement, which is the version
      // that was ASKED for; a page whose boot ignored it still wears it. The
      // framed document is same-origin, so its own loader says what it booted:
      // `got` is window.gh.ref there, and `want` is the Web Tools ref the
      // renderer handed it (window.__lib), else the rule the renderer applies
      // (a web-tools page runs its own ref, any other page main). The document
      // that ran is the one to judge by, so a routed toss is judged by its
      // viewer page. Null when the layer booted no loader at all, since a page
      // with no library has no library version to be wrong about. Measured
      // cases it catches: docs/showing-consolidation.md, C9 and C10.
      // A renderer framed as a page (a nested toss) is the exception: it boots
      // main for its own drawer whatever it is handed (toss-render.html's FAB
      // import), so main is what it should run.
      _libOf(win, repo, ref, path) {
        let got = '', want = '';
        try { got = (win.gh && typeof win.gh.ref === 'string') ? win.gh.ref : ''; } catch (e) { return null; }
        if (!got) return null;
        if (/(^|\/)toss-render\.html$/.test(path || '')) return { got, want: 'main' };
        try { want = win.__lib || ''; } catch (e) {}
        if (!want) want = repo === 'mehrlander/web-tools' ? (ref || 'main') : 'main';
        return { got, want };
      },
      // The selected renderer's loader, from the inline surface or a legacy frame.
      // Framed pages may still be booting when the drawer first samples them.
      _readFrameLib() {
        try {
          const s = window.__tossSubject, f = window.__tossFrame;
          const surface = window.__tossSurface;
          if (s && surface?.root?.isConnected) return this._inlineLib(surface, s);
          if (!s || s.local || !f || !f.contentWindow) return null;
          const repo = (s.via && s.via.repo) || s.repo || '';
          const ref = (s.via && s.via.ref) || s.ref || 'main';
          return this._libOf(f.contentWindow, repo, ref, (s.via && s.via.path) || s.path || '');
        } catch (e) { return null; }
      },
      _inlineLib(surface, subject) {
        const got = surface.gh?.ref;
        return got ? { got, want: subject.via?.ref || got } : null;
      },
      _sampleFrameLoader() {
        this.frameLib = this._readFrameLib();
        if (!this.viaToss || this.frameLib) return;
        const token = ++this._frameSampleToken;
        for (const ms of [1500, 4000]) {
          setTimeout(() => {
            if (token !== this._frameSampleToken || this.frameLib) return;
            this.frameLib = this._readFrameLib();
          }, ms);
        }
      },
      layerLibWrong(L) {
        return !!(L && !L.sealed && L.lib && L.lib.got !== L.lib.want);
      },

      // `root` is a seam for the tests, which cannot make jsdom serve a
      // github.io frame or a cross-origin one. Everything real passes nothing.
      readLayers(root) {
        const out = [{ repo: this.shellRepo || '', ref: this.shellRef || 'main',
                       path: this.shellPath || '', role: 'shell' }];
        let w = root || window;
        for (let depth = 0; depth < 6; depth++) {
          const surface = w.__tossSurface;
          if (surface?.root?.isConnected) {
            const s = this._resolveSubject(w.__tossSubject);
            if (s && (s.repo || s.local)) {
              out.push({ repo: s.repo || '', path: s.path || '', ref: s.ref || 'main',
                local: !!s.local, label: s.label || '', route: s.route || '', via: s.via || null,
                lib: this._inlineLib(surface, s) });
            }
            break;
          }
          const kid = this._contentChild(w);
          if (!kid) break;
          if (kid.sealed) { out.push({ sealed: true, role: 'sealed' }); break; }
          // A frame with an http(s) address names itself. Off github.io the
          // repo cannot be inferred, and the row still carries the filename
          // rather than collapsing the stack: a preview served from loopback is
          // exactly where you want the strip to be honest about the nesting.
          const loc = kid.win.location;
          const named = this._fromPagesUrl(loc)
            || (/^https?:$/.test(String(loc.protocol || ''))
                ? { repo: '', path: String(loc.pathname || '').replace(/^\/+/, '') } : null);
          if (named) {
            let use = '';
            try { use = new URLSearchParams(loc.search).get('use') || ''; } catch (e) {}
            let hash = '';
            try { hash = String(loc.hash || ''); } catch (e) {}
            out.push({ repo: named.repo, path: named.path, ref: use || 'main', hash, lib: this._libOf(kid.win, named.repo, use || 'main', named.path) });
          } else {
            // No address of its own: the parent's announcement is its name.
            let s = null;
            try { s = this._resolveSubject(w.__tossSubject); } catch (e) {}
            if (!s || !(s.repo || s.local)) break;
            out.push({ repo: s.repo || '', path: s.path || '', ref: s.ref || 'main',
                       local: !!s.local, label: s.label || '', route: s.route || '',
                       via: s.via || null, named: false,
                       lib: this._libOf(kid.win, (s.via && s.via.repo) || s.repo || '', (s.via && s.via.ref) || s.ref || 'main',
                                        (s.via && s.via.path) || s.path || '') });
          }
          w = kid.win;
        }
        // A subject announced by THIS document with no frame of its own: a file
        // deck slide, or the stage's reader, which are in-document surfaces
        // rather than nested browsing contexts. The walk cannot find them, and
        // without this the refresh would point the drawer back at the shell and
        // undo the adoption. Deduped against every row, since a toss's subject
        // is already a row the loop pushed: the last for a plain toss, a middle
        // one for a nested toss, whose walk goes on into the inner renderer's
        // page (owner's desktop, 2026-11-03: the renderer listed twice).
        let own = null;
        try { own = this._resolveSubject((root || window).__tossSubject); } catch (e) {}
        if (own && (own.repo || own.local)) {
          const same = out.some(L => !L.sealed && L.repo === (own.repo || '')
                                     && (L.path || '') === (own.path || ''));
          if (!same) {
            out.push({ repo: own.repo || '', path: own.path || '', ref: own.ref || 'main',
                       local: !!own.local, label: own.label || '', route: own.route || '',
                       via: own.via || null });
          }
        }

        // The caption each row carries. A renderer says so wherever it sits,
        // since that is what it is; the outermost row is the app only when
        // something is stacked under it, and a lone page is neither.
        out.forEach((L, i) => {
          if (L.sealed) { L.role = 'sealed'; return; }
          if (/toss-render\.html$/.test(L.path || '')) { L.role = 'renderer'; return; }
          // A lone layer is just the page. "Shell" only means anything against
          // something nested inside it, and with nothing nested the word is
          // jargon aimed at a reader who is simply looking at a page.
          if (i === out.length - 1) { L.role = 'page'; return; }
          L.role = i === 0 ? 'app' : 'frame';
        });
        this._typeLayers(out, root || window);
        return out;
      },

      // THE TYPE IS THE SECOND READING OF THE SAME WALK. A carrier (the
      // renderer, or the app framing a promoted page) has no type of its own,
      // which is what leaves the innermost row as the one the reader chose.
      // Applies docs/subjects.csv's detect column to each row's address;
      // nothing here is remembered from an announcement.
      _typeLayers(out, top) {
        let search = '', topHash = '';
        try { search = String(top.location.search || ''); topHash = String(top.location.hash || ''); } catch (e) {}
        let q; try { q = new URLSearchParams(search); } catch (e) { q = new URLSearchParams(''); }
        let shell = null; try { shell = top.__app || null; } catch (e) {}
        out.forEach((L, i) => {
          L.type = ''; L.typeLabel = '';
          if (L.sealed || L.role === 'renderer') return;
          const path = L.path || '';
          const hash = i === 0 ? topHash : (L.hash || '');
          if (/(^|\/)branch\.html$/.test(path)) {
            L.type = 'branch'; L.typeLabel = this._briefLabel(hash, 'branch'); return;
          }
          if (/(^|\/)session\.html$/.test(path)) {
            L.type = 'session'; L.typeLabel = this._briefLabel(hash, 'session'); return;
          }
          const isShell = i === 0 && (!!shell || /(^|\/)app\/index\.html$/.test(path));
          if (isShell) {
            // Framing a promoted page, the app is the carrier and the page
            // below it is the subject; the row keeps its role and no type.
            if (q.has('app') || q.get('view') === 'app') return;
            const view = q.get('view') || (q.has('repo') ? 'landing' : '');
            const stop = this._viewStop(shell, view);
            if (view === 'project' || q.has('project')) {
              const proj = (q.get('project') || '').split('/').filter(Boolean).pop() || '';
              L.type = 'project';
              L.typeLabel = [q.get('repo') || L.repo, proj].filter(Boolean).join(' / ') + (stop ? ' › ' + stop : '');
              return;
            }
            const repoScoped = view === 'public'
              || (q.has('repo') && (shell ? !shell.estateCtx : REPO_VIEWS.includes(view)));
            if (repoScoped) {
              L.type = 'repo';
              L.typeLabel = (q.get('repo') || L.repo || '') + (stop && stop !== 'Overview' ? ' › ' + stop : '');
              return;
            }
            L.type = 'estate'; L.typeLabel = stop; return;
          }
          // Content: the coarse split by extension. routes-kinds refines it one
          // level down, in the viewer that opens the file.
          const ext = (path.split('.').pop() || '').toLowerCase();
          if (L.route === 'chat-results') L.type = 'fileset';
          else if (ext === 'html') L.type = 'page';
          else if (ext === 'json' || ext === 'csv' || ext === 'tsv') L.type = 'data';
          else L.type = 'file';
        });
      },

      // What the brief is about, read off its own address: the branch a
      // branch.html carries (#gh=owner/repo@branch, or &pr=N), the id a
      // session.html carries (#id=, or the store path under #gh=).
      _briefLabel(hash, kind) {
        let h; try { h = new URLSearchParams(String(hash || '').replace(/^#/, '')); } catch (e) { return ''; }
        if (kind === 'branch') {
          if (h.get('pr')) return 'PR #' + h.get('pr');
          const gh = h.get('gh') || '';
          return gh.includes('@') ? gh.slice(gh.indexOf('@') + 1) : '';
        }
        if (h.get('id')) return h.get('id');
        const gh = h.get('gh') || '';
        return gh.split(':').pop().split('/').pop() || '';
      },

      // The view's reader-facing name. The shell's own nav knows it (Activity
      // for sessions, Files for search); a page with no shell on the window
      // falls back to the key, which is what a test sees.
      _viewStop(shell, view) {
        if (!view) return '';
        const pretty = k => k === 'landing' ? 'Overview' : k.charAt(0).toUpperCase() + k.slice(1);
        let nav = null;
        try { nav = (shell?.estateNav || []).find(n => n.view === view || (n.views || []).includes(view)) || null; } catch (e) {}
        if (!nav) return pretty(view);
        return nav.view === view ? nav.label : nav.label + ' › ' + pretty(view);
      },

      // The caption a row wears: its type where it has one, else its place in
      // the stack. One rule for the strip's rows and its one-line label, so a
      // reader meets the same word in every context.
      layerCaption(L) {
        if (!L) return '';
        return L.type || L.role || '';
      },
      // The name slot: what the subject is called, else the file. A typed
      // shell row says which view it is on; a brief says which branch.
      layerLabel(L) {
        if (!L) return '';
        if (L.sealed) return 'sealed';
        if (L.typeLabel && (L.type === 'estate' || L.type === 'repo' || L.type === 'project')) return L.typeLabel;
        const name = this.layerName(L);
        return L.typeLabel ? name + ' · ' + L.typeLabel : name;
      },
      // The selected layer, typed, for the Render tab's identity block.
      get subjectHead() {
        const L = this.layers[this.layerIndex];
        if (!L || L.sealed || !L.type) return '';
        const t = L.type.charAt(0).toUpperCase() + L.type.slice(1);
        return L.typeLabel ? t + ' · ' + L.typeLabel : t;
      },
      get subjectIcon() {
        const L = this.layers[this.layerIndex];
        return (L && SUBJECT_ICON[L.type]) || '';
      },
      // Whether the selected layer is the app itself, where the file picker
      // is a way OUT rather than a way to another view.
      get subjectIsApp() {
        const L = this.layers[this.layerIndex];
        return !!L && (L.type === 'estate' || L.type === 'repo' || L.type === 'project');
      },

      // Re-derive, and keep the selection pointed at the same layer where one
      // still matches. The default is the innermost readable layer, which is
      // what the reader is actually looking at.
      refreshLayers() {
        this._sampleFrameLoader();
        const pick = this._layerPick;
        this.layers = this.readLayers();
        let want = this.layers.length - 1;
        while (want > 0 && this.layers[want].sealed) want--;
        if (pick) {
          const same = this.layers.findIndex(L => !L.sealed && L.repo === pick.repo
                                                  && (L.path || '') === pick.path);
          if (same >= 0) want = same;
        }
        this.layerIndex = want;
        // Choosing the row is only half of it. Without this the strip said PAGE
        // while every pane under it still described the app, which is the same
        // silent mismatch this whole control exists to end.
        const L = this.layers[want];
        if (!L || L.sealed) return;
        if (L.repo === this.repo && (L.path || '') === (this.path || '')) return;
        const was = { repo: this.repo, ref: this.ref, path: this.path };
        this._pointAt(want);
        this._afterIdentityChange(was);
      },

      // Selecting a layer re-points the whole drawer, not part of it: one pane
      // following the pick while another does not is worse than either fixed
      // choice would have been.
      selectLayer(i) {
        const L = this.layers[i];
        if (!L || L.sealed || i === this.layerIndex) return;
        const was = { repo: this.repo, ref: this.ref, path: this.path };
        this._pointAt(i);
        this._layerPick = { repo: L.repo || '', path: L.path || '' };
        this._afterIdentityChange(was);
      },

      // Aim the drawer at one layer. Assignment only: the caller owns the
      // invalidation, since the default selection and an explicit pick reach
      // here from different places.
      _pointAt(i) {
        const L = this.layers[i];
        if (!L || L.sealed) return;
        this.layerIndex = i;
        this.repo = L.repo || '';
        this.path = L.path || '';
        this.ref = L.ref || 'main';
        this.subjectLocal = !!L.local;
        this.subjectLabel = L.label || '';
        this.subjectRoute = L.route || '';
        this.subjectVia = L.via || null;
        // viaToss means "the drawer is describing something other than the
        // document it is mounted on", which is exactly a non-zero index.
        this.viaToss = i > 0;
      },

      // AN INDEX FILE IS NAMED BY ITS FOLDER, the way the web addresses it.
      // The strip has room for one word per row, and `index.html` is the one
      // filename in the tree that identifies nothing: the app, the page list
      // and every demo folder would all render it. `/web-tools/app/` is the
      // app, so the row says app. The full path is a tap away in layerTitle
      // and spelled out in the Render tab's identity block.
      layerName(L) {
        if (!L) return '';
        if (L.sealed) return 'sealed';
        if (L.label) return L.label;
        const segs = (L.path || '').split('/').filter(Boolean);
        const last = segs.pop() || '';
        if (/^index\.[a-z0-9]+$/i.test(last) && segs.length) return segs.pop();
        return last || L.repo || 'unknown';
      },
      layerTitle(L) {
        if (!L) return '';
        if (L.sealed) return 'This layer renders under an opaque origin, so it cannot be read from here.';
        const at = (L.repo || 'no repo') + '@' + (L.ref || 'main') + (L.path ? ':' + L.path : '');
        if (!L.lib) return at;
        return at + ' · Web Tools ' + L.lib.got +
          (this.layerLibWrong(L) ? ', but this layer should run ' + L.lib.want : '');
      },
      // A per-row mark, so a layer sitting on branch code cannot hide behind a
      // neutral launcher. It compares against 'main' rather than each layer's
      // real default branch, which would cost one API call per layer; the
      // SELECTED layer's ref bar still uses the real answer.
      layerOffRef(L) {
        return !!L && !L.sealed && !!L.ref && L.ref !== 'main';
      },

      // ONE GLYPH SLOT, FOUR THINGS IT CAN SAY, in falling order of urgency.
      // Sealed first, since a row that cannot be read is the only one whose
      // mark also explains why it will not respond. Then a layer that booted
      // another Web Tools version than it should have (layerLibWrong), since
      // that preview looks right and is not. Then the off-ref disc,
      // which stays exactly as urgent as it was: a layer sitting on branch
      // code is the thing a viewer cannot see any other way, so it takes the
      // slot from anything below it.
      //
      // Last, and this is what the slot used to waste, the layer's own
      // identity. A row at its default ref spent the slot on a 25%-opacity
      // circle, which is a placeholder holding a column open and nothing else.
      // In the app view that left the strip reading `app`, `toss-render.html`,
      // `app.html`: two rows named for an app, from two different repos, and
      // no mark to say which one is the Web Tools app the reader is standing
      // in. Reported from a phone, and the ambiguity is the report.
      //
      // BY ROLE, NOT BY REPO, and the app row costs nothing for it. The estate
      // declares a mark per repo and the app caches them, so a row could wear
      // its repo's icon; that reads better only where the cache exists, and it
      // reaches for the app's internals from a component that mounts on any
      // page. The role is already derived here and is the same answer
      // everywhere, which is what a spatial control wants.
      //
      // The app row is where the two readings COINCIDE, so it takes the repo
      // mark without doing a repo lookup: the layer that frames a renderer is
      // the Web Tools app, and ph-toolbox is what web-tools declares for itself
      // in .web-tools.json, which is the mark on its card in the app's own
      // sidebar. A reader already knows that glyph as Web Tools. ph-frame-
      // corners is the estate's render mark, and the page row is the generic
      // file. Change one, change all three, so the strip keeps saying the same
      // words in every context.
      layerIcon(L) {
        if (!L) return 'ph-circle opacity-25';
        if (L.sealed) return 'ph-lock-simple opacity-60';
        if (this.layerLibWrong(L)) return 'ph-warning text-error';
        if (this.layerOffRef(L)) return 'ph-disc text-warning';
        if (L.type && SUBJECT_ICON[L.type]) return SUBJECT_ICON[L.type] + ' opacity-50';
        if (L.role === 'app') return 'ph-toolbox opacity-50';
        if (L.role === 'renderer') return 'ph-frame-corners opacity-50';
        return 'ph-file-html opacity-50';
      },

      // Whether the repo serves Pages. Only the REST repo object answers it,
      // GraphQL carrying no such field, so it is one extra read rather than a
      // field on the branch query; it is cached beside the branch scans and
      // blocks nothing, since an unanswered flag reads as "assume yes".
      async loadPagesFlag(gh) {
        if (!this.repo) return;
        try {
          const r = await this._scanRead('repo|' + this.repo, () => gh.req('/repos/' + this.repo));
          this.subjectPages = !!(r && r.has_pages);
        } catch (e) { /* unknown stays unknown */ }
      },

      // Ahead/behind the default branch, for the rows the list actually shows.
      // One REST compare per branch, so this is deliberately NOT run over all
      // ~290 branches: it is scoped to the handful holding a different copy of
      // this page, which is the set the tab exists to surface. The rest fill in
      // if you expand the list. Failures leave the row unannotated rather than
      // erroring: divergence is a nicety, the branch is still selectable.
      // Memoized across scans, because ahead/behind is a property of the
      // BRANCH PAIR and not of the file. The scan itself is genuinely
      // per-file (which branches carry a different copy of this path), so it
      // reloads on every swipe of the file deck and rebuilds its rows; without
      // this, twelve fresh row objects meant twelve fresh compares per swipe,
      // and reading ten files with five branches each was fifty REST compares
      // for an answer that had not changed. Not routed through
      // kits/branch-brief.js's cache on purpose: that one holds the WHOLE
      // compare, patches included, which is most of a megabyte here, and all
      // this needs is two integers.
      _div: {},

      async loadDivergence(gh, names) {
        const base = this.defaultBranch || 'main';
        if (typeof gh?.compare !== 'function') return;
        const want = (names
          ? this.pageBranches.filter(b => names.includes(b.name))
          : this.visibleBranches
        ).filter(b => b.status !== 'baseline' && !b.div && !b.divBusy).slice(0, 12);
        for (const row of want) {
          const key = (this.repo || '') + '|' + base + '...' + row.name;
          if (this._div[key] !== undefined) { row.div = this._div[key]; continue; }
          row.divBusy = true;
          try {
            const c = await gh.compare(base, row.name);
            row.div = {
              ahead: c.ahead_by || 0,
              behind: c.behind_by || 0,
              // "behind or identical" means every commit here is already on the
              // default branch. Squash merges defeat this, so it is a hint, not
              // the content-level verdict lib/kits/branch-status.js computes.
              merged: (c.ahead_by || 0) === 0,
            };
          } catch (e) { row.div = null; }
          this._div[key] = row.div;
          row.divBusy = false;
        }
      },

      // Attach each branch's open PR, and with it the Claude Code session that
      // authored the branch (gh.pulls lifts the session URL out of the guide
      // PR body's footer). One REST call for the whole list, the same source
      // the estate's Open view reads, so a branch row here offers the same
      // route back to the conversation that produced it.
      async loadBranchPulls(gh) {
        if (typeof gh?.pulls !== 'function') return;
        // Through the minute cache, keyed on the repo: this runs after every
        // branch scan, and a scan re-runs on every file-deck swipe while the
        // drawer is open, so without the memo each swipe re-fetched the open
        // PR list and re-walked five GraphQL pages of branch history.
        let pulls;
        try { pulls = await this._scanRead('pulls|' + this.repo, () => gh.pulls('open', 100)); } catch (e) { return; }
        const byHead = new Map((pulls || []).map(p => [p.head, p]));

        // The authoring session, from the branch's own commit trailer rather
        // than the PR body. The body only answers while a PR is open, which is
        // a rounding error against a branch estate (2 of 404 branches in
        // mehrlander/home), so gating the mark on a PR left it dark for nearly
        // every row. The estate's Open view moved off that source; this is the
        // same move for the render tab.
        //
        // The exact source is the crawl's compare (branch-status compareFields),
        // but this list comes from branchesDated() and has no compare to read,
        // so it takes the ancestor walk: approximate, and the reason
        // `sessionExact` is false here. The PR body stays the last fallback.
        let walk = {};
        if (typeof gh?.branchSessions === 'function') {
          try { walk = await this._scanRead('walk|' + this.repo, () => gh.branchSessions()); } catch { walk = {}; }
        }
        for (const row of this.pageBranches) {
          const p = byHead.get(row.name);
          if (p) row.pr = { number: p.number, session: p.session || '', draft: p.draft,
                            title: p.title || '', body: p.body || '' };
          row.session = walk[row.name] || p?.session || '';
          row.sessionExact = false;
        }
        // The guide pane has nothing to show until this call lands, so it is
        // driven from here rather than watched: the PR body arrives exactly
        // once per scan, with the rows.
        this.renderPrBody();
        this.loadBranchPrs();
        this.loadDocCopies(gh, pulls);
      },

      // Which copies of a documentation file are sanctioned: main's and the
      // branch holding it for review (kits/doc-copies.js, after
      // skills/hooks/doc-route.py). Every other branch carrying a different
      // copy folds under "Unsanctioned copies". A path that is not
      // documentation leaves docCopies.doc null and the list as it was.
      async loadDocCopies(gh, pulls) {
        const key = this.repo + ':' + this.path;
        try {
          if (!window.DocCopies) await this._selfLoad('kits/doc-copies.js', () => !!window.DocCopies);
          const r = await window.DocCopies.read({ gh, repo: this.repo, path: this.path,
            token: this._savedToken(), rows: this.pageBranches, pulls });
          if (key === this.repo + ':' + this.path) this.docCopies = { ...r, for: key };
        } catch (e) { /* unread: the list stays as the scan left it */ }
      },
      get docCtx() {
        const d = this.docCopies;
        return d && d.doc && d.for === this.repo + ':' + this.path
          ? { doc: d.doc, holders: d.holders, defaultBranch: this.defaultBranch || 'main' } : null;
      },
      copyOf(b) { return this.docCtx ? window.DocCopies.copyOf(b, this.docCtx) : ''; },
      toggleUnsanctioned() {
        this.showUnsanctioned = !this.showUnsanctioned;
        if (this.showUnsanctioned && this._branchGh) this.$nextTick(() => this.loadDivergence(this._branchGh));
      },
      get unsanctionedBranches() { return this.docCtx ? this.pageBranches.filter(b => this.copyOf(b) === 'unsanctioned') : []; },
      // The ref menu's rows: the visible branches, and for documentation one
      // folding row ahead of the unsanctioned copies, which follow it only
      // while it is open.
      get refMenuRows() {
        const rows = this.visibleBranches;
        const n = this.unsanctionedBranches.length;
        if (!n) return rows;
        const at = rows.findIndex(b => this.copyOf(b) !== 'main' && this.copyOf(b) !== 'holder');
        const fold = { name: '__unsanctioned', fold: true, n };
        return at < 0 ? [...rows, fold] : [...rows.slice(0, at), fold, ...rows.slice(at)];
      },

      prUrl(n) { return window.RepoAddress.github.pull(this.repo || 'mehrlander/web-tools', n); },

      branchAssistant(b){
        return window.assistantMark?.classify?.({ ...b, repo: b?.repo || this.repo }) || 'unknown';
      },
      branchAssistantMark(b){
        const a = this.branchAssistant(b);
        return window.assistantMark?.svg?.(a, { cls: 'w-3.5 h-3.5' }) || '';
      },
      branchAssistantTitle(b){
        const a = this.branchAssistant(b);
        const label = window.assistantMark?.label?.(a) || a;
        const url = this.branchSessionUrl(b);
        if (url) return 'Open the ' + label + ' session that authored this branch';
        return label + ' branch';
      },
      branchSessionUrl(b){
        const a = this.branchAssistant(b);
        return a === 'claude' ? (b?.session || '') : '';
      },

      pickFrameRef(name) { this.frameRef = name; },

      // ── The ref bar, the dropdown, and the guide ────────────────────────

      toggleRefMenu() {
        for (const name of ['picker', 'repoPicker']) {
          const p = this._picker(name);
          if (p) p.open = false;
        }
        this.ghMenu = false;
        this.commitMenu = false;
        this.refMenu = !this.refMenu;
        if (this.refMenu) this.loadPageBranches();
      },

      // The commit row: the line's recent commits, read on open through the
      // minute cache. One REST call; anonymous reads are allowed, since the
      // reader asked for this list.
      toggleCommitMenu() {
        for (const name of ['picker', 'repoPicker']) {
          const p = this._picker(name);
          if (p) p.open = false;
        }
        this.ghMenu = false;
        this.refMenu = false;
        this.commitMenu = !this.commitMenu;
        if (this.commitMenu) this.loadBranchCommits();
      },
      async loadBranchCommits() {
        const repo = this.repo || this._pageRepo(), line = this.refLine || this.viewingRef || '';
        const key = repo + '@' + line;
        if (this._commitsFor === key && (this.branchCommits.length || this.branchCommitsBusy)) return;
        this._commitsFor = key; this.branchCommits = []; this.branchCommitsNote = '';
        if (!repo || !line || !window.GH) { this.branchCommitsNote = 'No branch to read.'; return; }
        this.branchCommitsBusy = true;
        try {
          const gh = new window.GH({ repo, token: this._savedToken() });
          const list = await this._scanRead('commits|' + key, () => gh.req(
            'commits?sha=' + encodeURIComponent(line) + '&per_page=20', { quiet: true }));
          if (this._commitsFor !== key) return;
          this.branchCommits = (Array.isArray(list) ? list : []).map(c => {
            const date = c.commit?.committer?.date || c.commit?.author?.date || '';
            return { sha: String(c.sha || ''), short: String(c.sha || '').slice(0, 7), date, ago: this._ago(date),
                     subject: String(c.commit?.message || '').split('\n')[0].slice(0, 120) };
          });
          if (!this.branchCommits.length) this.branchCommitsNote = 'No commits found on ' + line + '.';
        } catch (e) {
          if (this._commitsFor === key) { this.branchCommitsNote = 'Could not read the commits: ' + ((e && e.message) || e); this._commitsFor = ''; }
        } finally { if (this._commitsFor === key || !this._commitsFor) this.branchCommitsBusy = false; }
      },
      // A choice pins the view the way a commit link does: branch@sha, so the
      // pin row keeps its line and its ↓ against the line's latest.
      pickCommit(c) {
        if (!c || !c.sha) return;
        this.commitMenu = false;
        const line = this.refLine || this.viewingRef;
        this.goToRef((line ? line + '@' : '') + c.sha.slice(0, 12));
      },

      // One tap: select and render. The confirm step this replaces treated a
      // preview swap as if it were destructive; it costs a back button.
      goToRef(name) {
        if (!name || name === this.viewingRef) return;
        this.refMenu = false; this.commitMenu = false;
        this.frameRef = name;
        // The default branch means "leave the preview for the live deployed
        // page" only where one exists; returnToLive asks liveTwin and
        // re-addresses instead where it does not, so this hands it both cases
        // rather than carrying a second copy of the test.
        if (name === (this.defaultBranch || 'main')) return this.returnToLive();
        this.renderAtRef(name);
      },

      // ── The branch has moved: the badge and its row ───────────────────────
      //
      // Only for a commit on screen: an address naming a branch already
      // follows its tip. The branch is the one a pinned link named, else the
      // head of an OPEN pull request holding the commit (GitHub's
      // commits/<sha>/pulls), which covers commit-only links handed over
      // before links named one; a merged or closed PR offers nothing, since
      // its branch is not where new work goes. The count is
      // compare/<sha>...<branch>, ahead_by.
      //
      // NOT WITHOUT A TOKEN: the anonymous limit is 60 calls an hour across
      // the whole browser, and this is a hint rather than a read the page
      // needs. `fresh` (a return to the tab) skips the one-minute read cache,
      // and a second return inside 30 seconds is not asked again.
      async checkNewer(fresh) {
        const repo = this.repo || this._pageRepo(), sha = this.previewRef || '';
        const key = repo + '@' + this.subjectBranch + '@' + sha;
        if (key !== this._newerKey) { this.newer = null; this.pin = null; this._newerKey = key; this._newerAt = 0; this.newerCheckedAt = 0; }
        if (!repo || this.subjectLocal || !/^[0-9a-f]{7,40}$/.test(sha) || !this.hasToken || !window.GH) return;
        if (this._newerBusy === key || (fresh && Date.now() - this._newerAt < 30000)) return;
        this._newerBusy = key;
        try {
          const gh = new window.GH({ repo, token: this._savedToken() });
          const opts = Object.assign({ quiet: true }, fresh ? window.GH.FRESH : {});
          let branch = this.subjectBranch || this._pageBranch();
          if (!branch) {
            const prs = await gh.req('commits/' + sha + '/pulls', opts);
            const open = (Array.isArray(prs) ? prs : []).find(p =>
              p && p.state === 'open' && p.head && p.head.repo && p.head.repo.full_name === repo);
            branch = open ? open.head.ref : '';
          }
          if (!branch || this._newerKey !== key) return;
          const c = await gh.req('compare/' + sha + '...' + window.RepoAddress.github.enc(branch), opts);
          if (this._newerKey !== key) return;
          const ahead = (c && c.ahead_by) || 0, commits = (c && c.commits) || [];
          this.pin = { branch, newer: ahead, gone: ((c && c.behind_by) || 0) > 0 };
          this.newerCheckedAt = this.newerNow = Date.now();
          this.checkLine();
          // Pinned the way links are, from the compare when it listed every
          // commit (it lists up to 250); past that, the branch name, which
          // reads the tip too.
          const tip = ahead && commits.length === ahead ? commits[ahead - 1].sha.slice(0, 12) : '';
          this.newer = ahead ? { branch, ahead, sha: tip, target: tip ? branch + '@' + tip : branch } : null;
        } catch (e) {
          if (this._newerKey === key) this.newer = null;
        } finally {
          if (this._newerBusy === key) this._newerBusy = '';
          this._newerAt = Date.now();
        }
      },
      _newerTickRun() {
        if (!this.newerCheckedAt) return;
        this.newerNow = Date.now();
        if (document.visibilityState === 'visible' && this.refPinned
            && this.newerNow - this.newerCheckedAt >= this.NEWER_EVERY) this.checkNewer(true);
      },
      get newerChecked() {
        if (!this.newerCheckedAt) return '';
        const s = Math.max(0, Math.floor((this.newerNow - this.newerCheckedAt) / 1000));
        return 'checked ' + (s < 10 ? 'just now' : s < 60 ? Math.floor(s / 5) * 5 + 's ago' : Math.floor(s / 60) + 'm ago');
      },
      // The badge's tip: the count and nothing else, at the owner's ask.
      get newerCount() {
        const n = (this.newer && this.newer.ahead) || 0;
        return n + (n === 1 ? ' newer version' : ' newer versions');
      },
      // ── Where the ref on screen stands ─────────────────────────────────
      //
      // TWO THINGS ABOUT A REF, which the bar used to fold into one string
      // (owner, 2026-11-02: "the tree positionality"). Its LINE, the branch it
      // belongs to: main, a session branch, or, for a commit, the branch its
      // link named. And whether it is LIVE, a branch name that follows new
      // commits, or PINNED, a commit that never changes. The bar draws the line
      // as a row with ↑ and ↓ against the default branch, as the branch list
      // draws them, and a pin as a row under it with ↓ against the line's latest.
      get refPinned() { return /^[0-9a-f]{7,40}$/i.test(this.viewingRef || ''); },
      get refLine() {
        return this.refPinned ? (this.subjectBranch || (this.pin && this.pin.branch) || this._pageBranch() || '') : this.viewingRef;
      },
      // A top-level toss stamps the page's pinned branch as __refBranch (the
      // frame's subject carries it as `branch`); only for this page's own ref.
      _pageBranch() {
        try { return (!this.viaToss && (window.__refBranch || (this._topAddress() || {}).branch)) || ''; } catch { return ''; }
      },
      // Its repo too, which a top-level page's drawer otherwise lacks, so the
      // standing checks have somewhere to ask.
      _pageRepo() {
        try { return (!this.viaToss && (window.__refRepo || (this._topAddress() || {}).repo)) || ''; } catch { return ''; }
      },
      // TOP MODE (toss-render's ?top) writes the page in as this tab's
      // document, so the tab's address is the RENDERER's, and a subject named
      // from it was pages/toss-render.html: the pin's ✕ re-rendered the
      // renderer itself, outside top mode, in main's drawer (owner,
      // 2026-11-03). The renderer stamps window.__tossTop on such a page, and
      // the page's own address rides the query as gh=owner/repo@ref:path
      // beside the page's own parameters; the renderer's shim hides gh from
      // URLSearchParams reads, so it is read raw, which also gives the branch
      // of a pinned ref and where in the query to change it. The address is
      // parsed by RepoAddress, which owns the grammar. Only gh= is read: a
      // routed key (data=) names a file an app shows, which the drawer here
      // does not model.
      _topAddress() {
        try {
          if (this.viaToss || !window.__tossTop || !window.RepoAddress) return null;
          const q = String(location.search || '');
          const m = /([?&])gh=([^&#]*)/.exec(q);
          if (!m) return null;
          const a = window.RepoAddress.parse(decodeURIComponent(m[2]));
          if (!a) return null;
          // The page's own query can ride inside the address (a link minted
          // as #gh=…:page.html?src=…), so the path stops at its '?'.
          const at = m.index + m[1].length + 3, qi = a.path.indexOf('?');
          return { repo: a.repo, ref: a.ref || 'main', branch: a.branch || '',
                   path: qi < 0 ? a.path : a.path.slice(0, qi), pageQuery: qi < 0 ? '' : a.path.slice(qi + 1),
                   at, end: at + m[2].length };
        } catch (e) { return null; }
      },
      // This same tab at another ref of the page: only the address's ref
      // changes, so ?top, the page's own query and its fragment all stay. The
      // address is written as the renderer writes it, the page query encoded
      // inside it, since its & and = would otherwise split the tab's query.
      _topUrlAt(ref) {
        const t = this._topAddress();
        if (!t || !ref) return '';
        const R = window.RepoAddress, p = R.splitPin(ref);
        const v = R.fmt({ repo: t.repo, ref: p.ref, branch: p.branch, path: t.path }) + (t.pageQuery ? '?' + t.pageQuery : '');
        const enc = (x) => encodeURIComponent(x).replace(/%2F/g, '/').replace(/%40/g, '@').replace(/%3A/g, ':');
        const q = String(location.search);
        return location.origin + location.pathname + q.slice(0, t.at) + enc(v) + q.slice(t.end) + location.hash;
      },
      // The deployed page a top-level toss is a version of, with the page's
      // own query: the renderer's gh= and top dropped.
      get topLiveUrl() {
        const t = this._topAddress();
        const base = t && this.canonicalUrl();
        if (!base) return '';
        const own = [t.pageQuery].concat(String(location.search).replace(/^\?/, '').split('&')
          .filter(kv => kv && !/^(gh|top)(=|$)/.test(kv))).filter(Boolean).join('&');
        return base + (own ? '?' + own : '') + location.hash;
      },
      get refSha() { return this.refPinned ? String(this.viewingRef).slice(0, 7) : ''; },
      // The line against the default branch; null while unknown, and for the
      // default branch itself.
      get refLineStanding() {
        const l = this.line;
        if (!l || !this.refLine || this.refLine === (this.defaultBranch || 'main')) return null;
        return { ahead: l.ahead, behind: l.behind };
      },
      // The pin against its line's latest; null while unknown.
      get refPinStanding() {
        const p = this.refPinned && this.pin;
        if (!p) return null;
        if (p.gone) return { kind: 'gone', text: 'not on ' + p.branch };
        if (!p.newer) return { kind: 'latest', text: 'latest' };
        return { kind: 'behind', text: '↓' + p.newer };
      },
      get unpinLabel() {
        return this.refLine ? 'Unpin: show ' + this.refLine + ' live' : 'Go to ' + (this.defaultBranch || 'main');
      },
      // The line against the default branch, once per line, with a token, the
      // way checkNewer is gated. A pin's line can arrive late, from the PR
      // checkNewer finds, so checkNewer asks again once it knows.
      async checkLine() {
        const repo = this.repo || this._pageRepo(), ref = this.refLine || '', base = this.defaultBranch || 'main';
        const key = repo + '@' + ref;
        if (key !== this._lineKey) { this.line = null; this._lineKey = key; }
        if (!repo || !ref || this.subjectLocal || ref === base || !this.hasToken || !window.GH) return;
        if (this._lineBusy === key || this.line) return;
        this._lineBusy = key;
        try {
          const gh = new window.GH({ repo, token: this._savedToken() });
          const c = await gh.req('compare/' + window.RepoAddress.github.enc(base) + '...' + window.RepoAddress.github.enc(ref), { quiet: true });
          if (this._lineKey === key) this.line = { ahead: (c && c.ahead_by) || 0, behind: (c && c.behind_by) || 0 };
        } catch (e) { if (this._lineKey === key) this.line = null; }
        finally { if (this._lineBusy === key) this._lineBusy = ''; }
      },
      // The pin row's ✕: show the pin's line live. The default branch, and a
      // pin whose line is unknown, go through returnToLive, which knows
      // whether a live page exists.
      unpin() {
        const line = this.refLine;
        if (!line || line === (this.defaultBranch || 'main')) return this.returnToLive();
        this.goToRef(line);
      },
      // The badge's tap: redraw at the branch's tip.
      goNewer() {
        const n = this.newer;
        if (!n) return;
        this.goToRef(n.target);
      },

      // ── The compare bar: the second ref ──────────────────────────────────
      //
      // The surface showing the file does not decide what it is compared
      // against; this does, and it says so on one channel the way the deck
      // says what it is showing on another. Two globals and two events, no
      // reference held in either direction.
      //
      // The announced base is a SHA (a changeset's merge base) with a display
      // name beside it, so the pair travels: `base` is what a client fetches,
      // `baseName` is what a reader is told. An override is a branch, where
      // the two are the same string.

      get compareName() {
        return this.compareRef || this.subjectBaseName || this.subjectBase || '';
      },
      // What the file surface is told, or null for "do not compare".
      get comparePair() {
        if (this.compareOff || !this.subjectBase) return null;
        if (this.compareRef) return { base: this.compareRef, baseName: this.compareRef };
        return { base: this.subjectBase, baseName: this.subjectBaseName || this.subjectBase };
      },
      // The rows worth offering, which is the ref bar's list minus the ref you
      // are already on: a file compared against itself is the one answer known
      // in advance.
      get compareTargets() {
        return this.visibleBranches.filter(b => b.name !== this.viewingRef);
      },

      toggleCompareMenu() {
        this.compareMenu = !this.compareMenu;
        if (this.compareMenu) { this.refMenu = false; this.commitMenu = false; this.loadPageBranches(); }
      },
      // '' means the announced base, which is also how the reader comes back
      // from an override without having to remember what it was.
      compareWith(name) {
        this.compareMenu = false;
        this.compareRef = name || '';
        this.compareOff = false;
        this.publishCompare();
      },
      compareStop() {
        this.compareMenu = false;
        this.compareOff = true;
        this.publishCompare();
      },
      // The global is for a surface that mounts later (the next deck slide);
      // the event is for the ones already mounted. Same pair, same reasoning,
      // as __tossSubject and toss-subject in the other direction.
      // `off` is a field rather than a null payload, because null already
      // means "nobody has published anything" to a card reading the global at
      // mount, and a deck that has just opened must not read the previous
      // deck's silence as an instruction.
      publishCompare() {
        const c = this.comparePair;
        const detail = { repo: this.repo, ref: this.viewingRef, off: !c,
                         base: c ? c.base : '', baseName: c ? c.baseName : '' };
        window.__compareRef = detail;
        window.dispatchEvent(new CustomEvent('web-tools:compare-ref', { detail }));
      },

      // ── The width half of the same question ──────────────────────────────
      // Reachable wherever there is a frame to size, or an address that can
      // make one. The second half is the same allowlist tossUrl already
      // enforces, so a page from a repo the renderer will not serve gets no
      // width bar at all rather than four buttons that do nothing.
      // The test is the LEVER, not viaToss: on the renderer's own empty panel
      // there is no subject yet and viaToss is false, but the frame and its
      // lever are both right there, and a width set before a render is simply
      // the width the next render arrives at.
      get widthReachable() {
        return typeof window.__tossWidth === 'function' || !!this.tossUrl;
      },

      setWidth(w) {
        if (w === this.frameWidth) return;
        // Inside a toss the frame is already the viewport: resize it and the
        // subject re-lays out in place, no navigation and nothing reloaded.
        if (typeof window.__tossWidth === 'function') {
          this.frameWidth = window.__tossWidth(w);
          return;
        }
        // Outside one, the only honest answer is a frame, so go get one.
        const url = this.widthUrl(w);
        if (!url) return;
        this._handOffDrawer();
        location.href = url;
      },

      // The toss address for this page at a given width. ?w= rides the
      // RENDERER's query, beside ?lib= and outside the #gh= address: the
      // fragment says what to show, the query says how. Inside the address it
      // would be read as part of the PAGE's own query and handed to the page,
      // which is not what asked for it.
      widthUrl(w) {
        const base = this.tossUrl;
        if (!base) return '';
        const cut = base.indexOf('#');
        const head = cut < 0 ? base : base.slice(0, cut);
        const frag = cut < 0 ? '' : base.slice(cut);
        return head + (w ? '?w=' + w : '') + frag;
      },

      // ── The path picker: render any file, not just this one ─────────────
      // The drawer's whole subject is rendering a file at a ref. The ref half
      // has a picker; this is the other half. It reuses the app's tap-through
      // selector rather than growing a second tree walker, which is also why
      // path-picker gained an injectable GH: its one hidden dependency was
      // Alpine's browser store, and the fab mounts on pages that have none.

      _picker(name = 'picker') {
        const host = this.$refs && this.$refs[name];
        if (!host) return null;
        // NOT firstElementChild. The mount is behind a keyed loop, and Alpine
        // leaves the <template> in the DOM and inserts the content AFTER it,
        // so the first child is the template and carries no instance. Read the
        // children for the one that published itself instead, which is what
        // path-picker's own contract offers (__pathPicker on its root).
        for (const el of host.children) if (el.__pathPicker) return el.__pathPicker;
        return null;
      },
      get pickerOpen() { const p = this._picker(); return !!(p && p.open); },
      get repoPickerOpen() { const p = this._picker('repoPicker'); return !!(p && p.open); },
      togglePicker() {
        const p = this._picker();
        if (!p) return;
        this.ghMenu = false;
        this.refMenu = false; this.commitMenu = false;
        const other = this._picker('repoPicker');
        if (other) other.open = false;
        p.toggle();
      },
      toggleRepoPicker() {
        const p = this._picker('repoPicker');
        if (!p) return;
        this.ghMenu = false;
        this.refMenu = false; this.commitMenu = false;
        const other = this._picker();
        if (other) other.open = false;
        p.toggle();
      },
      filePickerOptions() {
        const cut = (this.path || '').lastIndexOf('/');
        return {
          trigger: false, dense: true, gh: () => this.pickerGh(),
          base: { repo: this.repo, ref: this.viewingRef, dir: '' },
          start: cut < 0 ? '' : this.path.slice(0, cut),
        };
      },

      // The picker reads through a GH aimed at the repo on screen. A fresh
      // instance rather than window.gh, since the loader's own ref is the code
      // this page booted, not the ref the viewer is looking at.
      pickerGh() {
        const token = this._savedToken();
        if (!window.GH) return null;
        return new window.GH({ repo: this.repo || 'mehrlander/web-tools', ref: this.viewingRef, token });
      },

      // The repository header browses default branches; the file row browses
      // the displayed ref. Every root needs an explicit ref so path-picker
      // cannot inherit the page's code selection or the displayed commit.
      // HEAD remains the default-branch fallback when metadata is unavailable.
      async pickerRoots() {
        const repo = this.repo;
        if (!repo) return [];
        // The owner is dropped when it matches this page's, and only then. In a
        // one-account estate every row would otherwise spend a third of a narrow
        // panel restating the same prefix; where the owner differs it is the
        // most important part of the name and stays.
        const owner = repo.split('/')[0] + '/';
        const short = n => (n.startsWith(owner) ? n.slice(owner.length) : n);
        const gh = this.pickerGh();
        let list = [];
        try { if (gh?.repos) list = await gh.repos('', { quiet: true }) || []; }
        catch (e) { /* without an account listing, keep the current repo */ }
        let current = list.find(r => r.full_name === repo);
        if (!current?.default_branch && gh?.req) {
          try { current = await this._scanRead('repo|' + repo, () => gh.req('/repos/' + repo, { quiet: true })); }
          catch (e) { /* HEAD still reaches the repository's default branch */ }
        }
        const root = (name, ref) => ({ repo: name, ref: ref || 'HEAD', label: short(name) });
        return [root(repo, current?.default_branch), ...list
          .filter(r => r.full_name && r.full_name !== repo)
          .map(r => root(r.full_name, r.default_branch))];
      },

      // A picked file is a request to render it, which is the same routing the
      // guide's links get, with one deliberate difference: here EVERY file
      // resolves somewhere. openTarget stays conservative because it is
      // re-aiming links somebody else wrote, and turning a source link into a
      // viewer would be presumptuous; a file the viewer just chose in a picker
      // labelled "render" carries no such doubt, so an unrecognized extension
      // opens in the data view (which reads anything, as code when it must).
      async renderPicked(detail) {
        const p = this._picker();
        if (p) p.open = false;
        if (!detail || !detail.path) return;
        if ((detail.repo != null && detail.repo !== this.repo)
            || (detail.ref != null && detail.ref !== this.viewingRef)) return;
        return this._renderPickedAt(this.repo, this.viewingRef, detail.path);
      },
      async renderRepoPicked(detail) {
        const p = this._picker('repoPicker');
        if (p) p.open = false;
        if (!detail || !detail.path) return;
        const repo = detail.repo || this.repo;
        const ref = detail.ref || 'HEAD';
        return this._renderPickedAt(repo, ref, detail.path);
      },
      async _renderPickedAt(repo, ref, path) {
        const context = this.repo + '@' + this.viewingRef;
        // renderTarget's kit may not be here yet; see renderAtRef.
        if (!window.GuideRender) await this._needGuideKit();
        if (context !== this.repo + '@' + this.viewingRef) return;
        const t = this.renderTarget(repo, ref, path, true);
        if (!t) return;
        // A file change at a pin keeps the branch as its navigation context.
        const branch = repo === this.repo && ref === this.viewingRef && this.refPinned ? this.refLine : '';
        if (branch) {
          const addr = window.RepoAddress.fmt({ repo, ref, branch, path });
          t.url = t.url.replace(t.addr, () => addr);
          t.addr = addr;
          t.branch = branch;
        }
        if (repo === this.repo) this.frameRef = ref || this.viewingRef;
        this.goTarget(t);
      },

      // Open a render target the way the ref bar opens a branch: IN PLACE. A
      // pick used to spawn a tab for anything that was not a page at this repo,
      // which made "render this file" mean two different gestures depending on
      // the extension. It is one gesture; the drawer hands itself forward and
      // reopens on the far side, the same as a ref switch.
      //
      // Inside a toss there is no navigation at all, only a re-address, and the
      // route decides which handle: a page goes through __tossNavigate (#gh=),
      // anything else through __tossRoute, which owns the route map. An older
      // deployed shell has no __tossRoute, so a missing handle falls through to
      // the top-level navigation rather than doing nothing.
      // Leave for a URL. Kept as a named method rather than inlined so a test
      // can watch it, and because the top-document guard is not obvious: a fab
      // declines to mount inside an iframe, but a page that opted back in
      // (data-allow-framed) would otherwise navigate its own frame.
      _go(url) {
        if (!url) return;
        // Setting location.href to the address already showing is a no-op, and
        // silently: no navigation, no hashchange, no reload. Picking the file
        // you are already looking at is a reasonable thing to do (you came back
        // to it), so make it mean "render this again" rather than nothing.
        if (url === location.href) { location.reload(); return; }
        try {
          if (window.top && window.top !== window.self) { window.top.location.href = url; return; }
        } catch (e) { /* cross-origin top: fall through */ }
        location.href = url;
      },

      // Where a target goes when the renderer has to be reloaded rather than
      // re-addressed in place. `t.url` is the DURABLE address, hardcoded at
      // github.io so it is worth copying and worth bookmarking; it is the wrong
      // thing to navigate to from inside a running renderer, for two reasons.
      // It drops the renderer's query, so a ?lib= or ?w= the link carried is
      // silently lost on the first pick. And it jumps origins,
      // which is fine in a browser and is not fine in the in-app one, where a
      // cross-origin hop out of the current page is exactly what does not come
      // back. Already on toss-render, only the fragment has to change.
      tossHref(t) {
        if (!t) return '';
        if (!/\/toss-render\.html$/.test(location.pathname)) return t.url;
        return location.origin + location.pathname + location.search +
               '#' + (t.route || 'gh') + '=' + t.addr;
      },

      // owner/repo@ref:path, the address grammar every target carries, read
      // by lib/kits/repo-address.js, which owns it.
      _addrParts(addr) {
        return window.RepoAddress.parse(addr);
      },

      goTarget(t) {
        if (!t || !t.url) return;
        // An in-document slide is not a page to navigate TO. The reader is
        // somewhere in a set they assembled or a changeset they are walking,
        // and answering "show me this at main" by leaving for a single-file
        // renderer throws away the list, their place in it, and the way back.
        // A surface that can show the file where it stands says so by
        // installing the handle, so it is asked first and its answer is
        // authoritative: false means it cannot show that file, and then this
        // is a real navigation after all.
        //
        // THE HANDLE IS THE CLAIM, not the route name. This read
        // `subjectRoute === 'deck'`, which was the only announcer at the time
        // and made the test look like a whitelist; the second one (the stage,
        // route 'stage') would then have had to either lie about its route or
        // watch its reader be navigated out from under it. A route says which
        // door the file came through, and nothing about it can establish
        // whether the surface can re-address. What establishes that is the
        // surface having installed a handle, which is what is asked here. The
        // route is still required, since a page with no routed subject at all
        // is not showing a file in this document.
        if (this.subjectRoute && typeof window.__deckNavigate === 'function') {
          const a = this._addrParts(t.addr);
          try { if (a && window.__deckNavigate(a)) return; } catch (e) {}
        }
        // The drawer survives the trip, the same as a ref switch: you are
        // stepping through the files a guide names, and the list you are
        // stepping through should still be there on the far side.
        this._handOffDrawer();
        if (this.viaToss) {
          if (!t.route && typeof window.__tossNavigate === 'function') {
            window.__tossNavigate(t.addr); return;
          }
          if (t.route && typeof window.__tossRoute === 'function') {
            window.__tossRoute(t.route, t.addr); return;
          }
        }
        this._go(this.tossHref(t));
      },

      // ── The GitHub menu ─────────────────────────────────────────────────
      // The mark beside the path used to be one link to one blob, which is the
      // narrowest thing GitHub can be asked and left its commits, the branch,
      // and the PR list with no route at all. lib/kits/github-links.js already names
      // that set for the app's sidebar, so the rows come from there and this
      // adds only the two that need a file to mean anything.

      toggleGhMenu() {
        for (const name of ['picker', 'repoPicker']) {
          const p = this._picker(name);
          if (p) p.open = false;
        }
        this.refMenu = false; this.commitMenu = false;
        this.ghMenu = !this.ghMenu;
        if (this.ghMenu) this._needGithubLinks();
      },

      // github-links.js is not in the auto-boot set (it is not a component), so
      // a page that never asked for it does not have it. Load on open, once;
      // ghRows falls back to the two file rows it can build itself until then.
      _needGithubLinks() {
        if (window.GithubLinks || this._ghLinksP) return this._ghLinksP;
        const load = window.gh && typeof window.gh.load === 'function'
          ? window.gh.load('kits/github-links.js') : Promise.reject();
        return this._ghLinksP = Promise.resolve(load)
          .then(() => { this.ghRowsTick++; })
          .catch(() => { this.ghRowsTick++; });
      },

      get ghRows() {
        this.ghRowsTick;                       // re-read after a lazy load lands
        const repo = this.repo;
        if (!repo) return [];
        const ref = this.viewingRef;
        const G = window.RepoAddress.github;
        const rows = window.GithubLinks
          ? window.GithubLinks.rows(repo, { ref, defaultRef: this.defaultBranch || 'main' })
          : [{ key: 'home', label: 'Repository', icon: 'ph-house', url: G.repo(repo) },
             { key: 'commits', label: 'Commits', icon: 'ph-git-commit', url: G.commits(repo, ref) }];
        // The file rows. They belong here rather than in github-links.js because
        // that module speaks about a REPO; only this drawer knows which file the
        // viewer is standing in.
        const file = this.path ? [
          { key: 'file', label: 'This file', icon: 'ph-file-code',
            url: G.blob(repo, ref, this.path) },
          { key: 'fileCommits', label: 'Commits for this file', icon: 'ph-clock-counter-clockwise',
            url: G.commits(repo, ref, this.path) },
        ] : [];
        return [...file, ...rows];
      },

      // ── The guide, and the PRs it can walk ──────────────────────────────

      // The PR the scan found, which is the OPEN one for the ref on display.
      // It is the starting point rather than the whole story: a branch in this
      // estate routinely carries several PRs over its life, since a merge ends a
      // PR but not the branch, and the next push opens a new one.
      // A pin's PRs are its line's, which is the key loadBranchPrs files them
      // under too.
      get currentPr() {
        const ref = this.refLine || this.viewingRef;
        const row = this.pageBranches.find(b => b.name === ref);
        return (row && row.pr) || null;
      },

      // What the arrows walk: every PR ever opened for this branch, newest
      // first, with the open one first when the fuller list has not loaded yet.
      get branchPrs() {
        const all = this._prsFor === (this.refLine || this.viewingRef) ? this.prHistory : [];
        if (all.length) return all;
        return this.currentPr ? [this.currentPr] : [];
      },
      get guidePr() { return this.branchPrs[this.guideIdx] || this.branchPrs[0] || null; },
      get guideCount() { return this.branchPrs.length; },
      // The PR card's state badge: GitHub's four states, daisyUI's colors.
      get guideState() {
        const p = this.guidePr || {};
        if (p.state === 'merged') return { label: 'Merged', cls: 'badge-secondary' };
        if (p.state === 'closed') return { label: 'Closed', cls: 'badge-error' };
        if (p.draft) return { label: 'Draft', cls: 'badge-neutral' };
        return { label: 'Open', cls: 'badge-success' };
      },
      // BRANCH VIEW heads the guide off the default branch, PR or not.
      get branchViewLabel() {
        const r = this.refLine || this.viewingRef;
        return !!r && r !== (this.defaultBranch || 'main');
      },
      stepGuide(n) {
        const next = this.guideIdx + n;
        if (next < 0 || next >= this.guideCount) return;
        this.guideIdx = next;
        this.renderPrBody();
      },

      // ── The guide, on open ──────────────────────────────────────────────
      // Three cheap reads, at once, none waiting on the branch scan: the repo's
      // facts (default branch, whether it serves Pages), every PR this ref has
      // had, and the last commit that touched this file on this ref. The scan
      // behind the ref bar (branchesForPath over 500-odd heads, then a compare
      // per row and a session walk) is the dropdown's and runs when it opens.
      // Until 2026-09-02 the guide waited on all of that: two loading marks and
      // several seconds ahead of a body that needed one REST call.
      loadGuide() {
        if (this.subjectLocal || !window.GH) return;
        const gh = this._guideGh();
        this.loadRepoFacts(gh);
        this.loadBranchPrs();
        this.loadPageLast(gh);
        this.loadPageChanges(gh);
      },
      _guideGh() {
        const token = this._savedToken();
        return new window.GH({ repo: this.repo || 'mehrlander/web-tools', token });
      },
      async loadRepoFacts(gh) {
        if (!this.repo) return;
        try {
          const r = await this._scanRead('repo|' + this.repo, () => gh.req('/repos/' + this.repo, { quiet: true }));
          if (r && r.default_branch) this.defaultBranch = r.default_branch;
          this.subjectPages = !!(r && r.has_pages);
        } catch (e) { /* unknown stays unknown */ }
      },
      async loadPageLast(gh) {
        const repo = this.repo || 'mehrlander/web-tools', ref = this.viewingRef, path = this.path;
        if (!path || !window.GH) { this.pageLast = null; return; }
        gh = gh || this._guideGh();
        try {
          const list = await this._scanRead('last|' + repo + '|' + ref + '|' + path, () => gh.req(
            'commits?path=' + encodeURIComponent(path) + '&sha=' + encodeURIComponent(ref) + '&per_page=1', { quiet: true }));
          if (this.viewingRef !== ref || this.path !== path) return;   // moved on meanwhile
          const c = (list || [])[0];
          this.pageLast = c ? {
            sha: String(c.sha || '').slice(0, 7), url: c.html_url || '',
            subject: String(c.commit?.message || '').split('\n')[0].slice(0, 100),
            ago: this._ago(c.commit?.committer?.date || c.commit?.author?.date || ''),
          } : null;
        } catch (e) { this.pageLast = null; }
      },
      // THE PAGE'S CHANGE LIST (inquiry page-changes-abbayb, questions 2 to 4).
      // Its own files come from kits/page-reach.js over the default branch's
      // registries; their recent commits there, each mapped to the merged pull
      // request that carried it (commits/<sha>/pulls), give the entries. A
      // page file or an app view, in web-tools, whose registries PageReach reads, and
      // only with a token: one read is about twenty calls, against an
      // anonymous limit of sixty an hour shared by the whole browser. Reads go
      // through _scanRead, so a reopen inside a minute asks nothing again.
      async loadPageChanges(gh, force) {
        const repo = this.repo || 'mehrlander/web-tools', path = this.path, base = this.defaultBranch || 'main';
        const view = this._changesView(), key = repo + '|' + path + '|' + view;
        if (!force && (this._changesFor === key || this.pageChangesBusy)) return;
        this._changesFor = key; this.pageChanges = []; this.pageChangesNote = '';
        const page = /^pages\/[^?#]+\.html$/.test(path);
        if (!path || this.subjectLocal || !window.GH || repo !== 'mehrlander/web-tools' || !(page || view)) return;
        if (!this.hasToken) { this.pageChangesNote = 'Save a GitHub token to list this page\'s merged changes.'; return; }
        this.pageChangesBusy = true;
        try {
          if (!window.PageReach && !await this._selfLoad('kits/page-reach.js', () => !!window.PageReach)) throw new Error('kits/page-reach.js did not load');
          const R = window.PageReach, q = { quiet: true };
          const hub = new window.GH({ repo, ref: base, token: this._savedToken() });
          gh = gh || this._guideGh();
          const [comp, kits] = await Promise.all(['docs/components.csv', 'docs/kits.csv']
            .map(f => this._scanRead('reg|' + repo + '|' + base + '|' + f, () => hub.get(f))));
          const target = page ? 'web-tools:' + path : R.target('web-tools:view/' + view);
          const files = R.ownFiles(R.index(R.csv(comp.text), R.csv(kits.text)), target).slice(0, 8);
          const lists = await Promise.all(files.map(f => this._scanRead('chg|' + repo + '|' + base + '|' + f, () => gh.req(
            'commits?path=' + encodeURIComponent(f) + '&sha=' + encodeURIComponent(base) + '&per_page=8', q)).catch(() => [])));
          const seen = new Set(), when = c => String(c.commit?.committer?.date || '');
          const commits = lists.flat().filter(c => c && c.sha && !seen.has(c.sha) && seen.add(c.sha))
            .sort((a, b) => when(b).localeCompare(when(a))).slice(0, 10);
          const prs = new Map();
          let next = 0;
          const worker = async () => {
            while (next < commits.length) {
              const c = commits[next++];
              try {
                const list = await this._scanRead('cpr|' + repo + '|' + c.sha, () => gh.req('commits/' + c.sha + '/pulls', q));
                for (const p of list || []) if (p && p.merged_at && p.base?.ref === base && !prs.has(p.number)) prs.set(p.number, p);
              } catch (e) { if (e?.status === 401 || e?.status === 403) throw e; }
            }
          };
          await Promise.all([0, 1, 2, 3].map(worker));
          if (this._changesFor !== key) return;
          const site = 'https://mehrlander.github.io/web-tools/';
          this.pageChanges = [...prs.values()].sort((a, b) => b.merged_at.localeCompare(a.merged_at)).slice(0, 8).map(p => {
            const g = R.guideEntry(p.body), sha = String(p.merge_commit_sha || '').slice(0, 12);
            return {
              number: p.number, title: p.title || '', sentence: g.sentence, sha, ref: sha ? base + '@' + sha : '',
              ago: this._ago(p.merged_at),
              walk: g.look && sha ? site + 'pages/toss-render.html?top&gh=' + repo + '@' + base + '@' + sha + ':' + path
                + (page ? '' : '&view=' + encodeURIComponent(view)) + '#look=' + encodeURIComponent(g.look) : '',
            };
          }).filter(c => c.ref);
          if (!this.pageChanges.length) this.pageChangesNote = 'No merged pull request in the recent commits of this ' + (page ? 'page' : 'view') + '\'s own files.';
        } catch (e) {
          if (this._changesFor === key) { this.pageChangesNote = e?.message || String(e); this._changesFor = ''; }
        } finally {
          this.pageChangesBusy = false;
        }
      },
      // The app view on screen, for the change list: the app's ?view= read
      // from the window showing it (the subject frame inside a toss). '' on
      // a page, and on the app with no view named.
      _changesView() {
        if (this.path !== 'app/index.html') return '';
        try { return new URLSearchParams(this._subjectWin().location.search).get('view') || ''; } catch (e) { return ''; }
      },
      // The guide's own loading mark: only while the PR read is out and there
      // is nothing at all to show, never while the branch scan runs.
      get guideBusy() { return this._prsBusy && !this.branchPrs.length; },
      // The dropdown's rows that hold a different version of this file, for
      // the one line the standing card says about them once the scan has run.
      get otherVersions() {
        return this.visibleBranches.filter(b => b.name !== this.viewingRef
          && b.status !== 'same' && b.status !== 'missing' && b.status !== 'baseline');
      },

      // Every PR whose head is this branch, open or not. One REST call, made
      // when the guide pane is shown for a branch, because the scan's single
      // open-PR list cannot answer it: a merged PR is gone from that list while
      // its body is often the better account of what the branch did.
      async loadBranchPrs() {
        // A pinned commit's PRs are its branch's: searched by the commit ID
        // the guide said "no pull request" for a commit on a branch with one.
        const ref = this.refLine || this.viewingRef;
        if (this._prsFor === ref || this._prsBusy) return;
        this._prsBusy = true;
        try {
          const token = this._savedToken();
          const gh = new window.GH({ repo: this.repo, token });
          // Through kits/branch-brief.js where the page has it, because that is
          // the SAME CALL behind a sixty-second read-through cache, and on a
          // page running the branch deck the deck has already made it: the
          // drawer joins the cached read instead of issuing a second identical
          // one. Where the kit is absent (a plain page with only the fab) this
          // falls back to the bare call it always made. Not a saving in
          // latency alone; it is one fewer entry against the rate limit per
          // branch looked at.
          const list = window.BranchBrief?.readGuide
            ? (await window.BranchBrief.readGuide(gh, { repo: this.repo, branch: ref })).pulls
            : await gh.req('pulls?state=all&head='
                + encodeURIComponent((this.repo || '').split('/')[0] + ':' + ref)
                + '&per_page=20', { quiet: true });
          const rows = (list || []).map(p => ({
            number: p.number, title: p.title || '', body: p.body || '',
            draft: !!p.draft, state: p.merged_at ? 'merged' : p.state,
            updatedAt: p.updated_at || '',
          })).sort((a, b) => b.number - a.number);
          this.prHistory = rows;
          this._prsFor = ref;
          this.guideIdx = 0;
          if (rows.length) this.renderPrBody();
        } catch (e) { /* the scan's open PR is still the fallback */ }
        this._prsBusy = false;
      },

      get branchPageUrl() {
        // A pin's branch page is its line's: a commit has no branch page.
        return 'https://mehrlander.github.io/web-tools/pages/branch.html#gh=' +
          (this.repo || 'mehrlander/web-tools') + '@' + (this.refLine || this.viewingRef);
      },

      // The guide renderer lives in kits/guide-render.js, not here. It was this
      // drawer's alone until 2026-08-06; pages/branch.html renders the same
      // body under the same rules, and the estate's branch takeover renders
      // that page full-viewport, so a second copy would have been three
      // surfaces disagreeing about what a guide link means. These four are the
      // drawer's bindings to it: the kit is pure, and everything that needs to
      // know where this FAB is standing (its branch list, its viewing ref) is
      // supplied here.
      // Pages that pull fab.js alone still get the kit, by the same self-load
      // the console panel uses; the pre-build already carries it.
      _needGuideKit() {
        return window.GuideRender ? Promise.resolve(true)
             : this._selfLoad('kits/guide-render.js', () => !!window.GuideRender);
      },
      _needMarked() { return window.GuideRender.needMarked(); },
      get guideBodyClass() { return window.GuideRender?.bodyClass('drawer') || 'text-[13px]'; },

      // The branch list is the disambiguator for a slashed ref, and it is
      // already loaded here.
      get knownRefs() {
        return [this.defaultBranch || 'main', ...this.pageBranches.map(b => b.name)].filter(Boolean);
      },
      // Null-safe rather than assumed: these three are called synchronously
      // from the path picker as well as from the guide, and a page whose
      // self-load has not landed yet should get "no opinion" rather than a
      // TypeError inside a click handler.
      splitBlobRef(rest) { return window.GuideRender?.splitBlobRef(rest, this.knownRefs) || null; },
      openTarget(href) { return window.GuideRender?.openTarget(href, this.knownRefs) || null; },
      renderTarget(repo, ref, path, any) {
        return window.GuideRender?.renderTarget(repo, ref, path, any) || null;
      },

      // The guide body, rendered once per PR through the shared kit. The
      // drawer supplies only what it alone knows: the branch list that
      // disambiguates a slashed ref, and the ref on display, which breaks the
      // chip strip's dedupe tie in favor of the version being looked at.
      // `quiet` re-renders the body already on screen (the branch scan landed
      // and knownRefs grew) and swaps it in only when the output differs, so a
      // reader mid-scroll is not reset for a render that changed nothing.
      async renderPrBody(quiet) {
        const pr = this.guidePr;
        const key = pr ? String(pr.number) : '';
        if (quiet) { if (this.prBodyFor !== key || !pr || !pr.body) return; }
        else {
          if (this.prBodyFor === key) return;
          this.prBodyFor = key;
          this.prBodyHtml = ''; this.prTargets = [];
          if (!pr || !pr.body) return;
        }
        try {
          if (!await this._needGuideKit()) return;
          await this._needMarked();
        } catch (e) { if (!quiet) this.prBodyHtml = ''; return; }
        if (this.prBodyFor !== key) return;     // a switch landed while loading
        const out = window.GuideRender.render(pr.body, {
          knownRefs: this.knownRefs, preferRef: this.viewingRef,
        });
        if (quiet && out.html === this.prBodyHtml) return;
        this.prTargets = out.targets;
        this.prTargetsByAddr = out.byAddr;
        this.prBodyHtml = out.html;
      },

      // The prose is x-html, so its links carry no Alpine bindings; one
      // delegated handler on the container does the interception instead. Only
      // a link renderPrBody recognized is claimed (it stamped the address);
      // everything else keeps the browser's own behavior.
      onGuideClick(e) {
        const a = e.target && e.target.closest && e.target.closest('a[data-render-addr]');
        if (!a) return;
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button > 0) return;  // let a deliberate new tab through
        const t = this.prTargetsByAddr[a.getAttribute('data-render-addr')];
        if (!t) return;
        e.preventDefault();
        this.goTarget(t);
      },

      // Drawer continuity across a toss. Tossing is a real navigation, so the
      // fab on the far side boots closed and you lose your place: you were
      // comparing refs, and the list you were comparing them in is gone. Hand
      // the open state forward through sessionStorage (same tab, cleared with
      // it) and re-open on the next boot. The far side still has to load, so
      // the drawer reappears after the page does rather than with it.
      _DRAWER_KEY: '__fabDrawer',

      _handOffDrawer() {
        if (!this.open) return;
        try {
          sessionStorage.setItem(this._DRAWER_KEY, JSON.stringify({
            tab: this.activeTab, console: this.consoleOpen, t: Date.now(),
          }));
        } catch (e) {}
      },

      // Drop any pending handoff, so a stash from an earlier action cannot
      // reopen the drawer over a render that deliberately closed it.
      _clearDrawerHandoff() {
        try { sessionStorage.removeItem(this._DRAWER_KEY); } catch (e) {}
      },

      _restoreDrawer() {
        let raw = null;
        try {
          raw = sessionStorage.getItem(this._DRAWER_KEY);
          sessionStorage.removeItem(this._DRAWER_KEY);   // one-shot, not sticky
        } catch (e) {}
        if (!raw) return;
        let s; try { s = JSON.parse(raw); } catch (e) { return; }
        // Only honor a handoff from the navigation that just happened, so a
        // stale entry (a tab restored hours later) doesn't force the drawer open.
        if (!s || typeof s.t !== 'number' || Date.now() - s.t > 15000) return;
        this.open = true;
        if (this.TABS.some(t => t.key === s.tab)) this.activeTab = s.tab;
        this.consoleOpen = !!s.console;
      },

      // The toss action. In a toss, re-address the shell at the picked ref in
      // place (toss-render re-fetches, re-stamps the subject, this fab re-adopts).
      // Outside one, go TO the toss: navigate to toss-render at the picked ref,
      // same tab, so the fab rides along and the escape handle brings you back.
      // No bespoke overlay renderer — toss-render is the one renderer now.
      async renderAtRef(refArg) {
        const ref = refArg || this.frameRef || 'main';
        if (this.viaToss) {
          if (!this.repo || !this.path) return;
          // Through renderTarget rather than straight to __tossNavigate, which
          // speaks #gh= only: the subject may be a markdown file the shell is
          // showing through the data route, and switching ITS ref has to come
          // back through that same route or the shell would try to mount a
          // .md as a page. One routing table decides, here as everywhere.
          //
          // The table is in the guide kit, which a toss shell (fab.js alone,
          // no pre-build) has only once the drawer has rendered a PR guide.
          // Before that renderTarget answered null and this did nothing: the
          // newer badge's tap and its menu row, reported 2026-10-29, and the
          // branch dropdown alike. So it waits for the kit, and only when the
          // kit is missing, so a shell that has it still re-addresses at once.
          if (!window.GuideRender) await this._needGuideKit();
          const t = this.renderTarget(this.repo, ref, this.path, true);
          if (t) this.goTarget(t);
          return;
        }
        if (this.tossUrl) { this._handOffDrawer(); location.href = this.tossUrl; }
      },

      // Everything the take menu operates on, resolved once: which page, whose
      // module registry, whose data, and a GH pointed at the right repo and ref.
      // Outside a toss that is simply this window. Inside one the page on screen
      // lives in the frame while the globals belong to the shell around it, so
      // every take action has to be aimed rather than left to read the globals.
      // Aiming it in one place is what lets the menu be shown in both.
      get takeTarget() {
        // A #gz= payload toss is not an adopted subject (opaque origin, nothing
        // to read), but the shell holds its HTML and that HTML is already the
        // finished artifact. Nothing to fetch, inline, or count.
        if (this.payloadHtml) {
          return { gh: window.gh, scripts: null, reads: null, path: this.path,
                   reachable: true, payload: this.payloadHtml };
        }
        if (!this.viaToss) {
          return { gh: window.gh, scripts: null, reads: null, path: this.path, reachable: true };
        }
        // Routed files use their renderer's loader and runtime registries.
        const repo = (this.subjectVia && this.subjectVia.repo) || this.repo;
        let gh = window.gh;
        if (window.GH && repo) {
          try { gh = new window.GH({ repo, ref: this.takeRef, loadBase: 'lib/' }); } catch (e) {}
        }
        // The subject's own byte ledger, so the brief can size itself before
        // fetching anything; the shell's would describe the wrong page.
        let files = null;
        const surface = this._subjectSurface();
        try { files = surface?.win.__ghFiles || null; } catch (e) {}
        return {
          gh: surface?.gh || gh,
          scripts: this.subjectScripts || [],
          reads: this.subjectReads || [],
          files,
          path: this.takePath,
          reachable: this.subjectReached,
        };
      },

      // The file a take operates on, and the ref it is read at: the renderer's
      // document. Only a routed subject makes these differ from the pair the
      // drawer is titled with, and when they differ EVERY take label has to use
      // them. A row reading "CLAUDE.md at claude/thing" over an action that
      // stages data-view.html at main is worse than either answer alone, since
      // it looks like it was thought about.
      get takePath() { return (this.subjectVia && this.subjectVia.path) || this.path; },
      get takeRef() { return (this.subjectVia ? this.subjectVia.ref : this.ref) || 'main'; },

      // What a take-away would contain, read off the runtime closure without
      // fetching anything: the menu can be honest about scope before you pick.
      // briefReady is the reactive gate: window.brief is not reactive, so the
      // menu would render its fallback copy forever without a tracked flag to
      // re-run these getters once the kit lands.
      get takePlan() {
        if (!this.briefReady || !window.brief) return null;
        const t = this.takeTarget;
        try { return window.brief.plan({ path: t.path, gh: t.gh, scripts: t.scripts, reads: t.reads, files: t.files }); }
        catch (e) { return null; }
      },

      // Pull the kit in when the menu is about to open, so it can say what a
      // brief would contain before you commit to one. ~10K, once per page.
      async ensureBrief() {
        if (this.briefReady) return;
        if (this._briefWait) return this._briefWait;
        this.briefLoading = true;
        this._briefWait = (async () => {
          try {
            if (!window.brief) await this._selfLoad('kits/brief.js', () => !!window.brief);
            this.briefReady = !!window.brief;
          } catch (e) { /* menu falls back to generic copy */ }
          finally { this.briefLoading = false; this._briefWait = null; }
        })();
        return this._briefWait;
      },

      // What every button below operates on, stated once so no label has to
      // repeat it. "Stage" had to be asked about because the labels named the
      // verb and the form but never the subject, and the subject is the same for
      // all six: this page and what it loaded.
      get takeSubject() {
        // Named for what a take would actually contain. Under a route that is
        // the RENDERER's document, not the file it is displaying: zipping a
        // markdown read gets you data-view.html and its modules, which is a
        // strange answer but the true one, and labelling it with the markdown
        // file would be the kind of small lie that costs an hour later.
        const base = (this.takePath || '').split('/').pop() || 'this page';
        const p = this.takePlan;
        if (!p) return base;
        const bits = [];
        if (p.own.length) bits.push(p.own.length + ' module' + (p.own.length === 1 ? '' : 's'));
        if (p.reads.length) bits.push(p.reads.length + ' data');
        return bits.length ? base + ' + ' + bits.join(' + ') : base;
      },

      // The full closure, for the header's tooltip: true but too long to read at
      // a glance, and the boot and vendor rings are loop detail.
      get takeDetail() {
        const p = this.takePlan;
        if (!p) return 'Page source, its modules, and the data it reads.';
        const bits = [(p.own.length || 0) + ' own module' + (p.own.length === 1 ? '' : 's')];
        if (p.floor.length) bits.push(p.floor.length + ' boot');
        if (p.reads.length) bits.push(p.reads.length + ' data');
        if (p.vendor.length) bits.push(p.vendor.length + ' vendor');
        return bits.join(' · ');
      },

      // The four outputs. Labels are bare nouns: the group heading above them
      // already says whether the action copies, navigates, or downloads, so
      // repeating the verb in every row is noise. The sentence each label used
      // to carry becomes the row's tooltip.
      get takeGroups() {
        const p = this.takePlan;
        const own = p ? p.own.length : 0;
        const mods = own + ' module' + (own === 1 ? '' : 's');
        const whole = p && p.wholeLib;
        const files = p ? 1 + p.own.length : 0;
        const base = (this.takePath || '').split('/').pop() || 'this page';
        const data = p && p.reads.length ? ' + ' + p.reads.length + ' data' : '';
        // Name the actual files while the list is short enough to read. A count
        // is what you fall back to, not what you lead with: "kits/url-params.js,
        // shorter-payload.js" answers the question that "2 modules" only labels.
        const names = p ? [base, ...p.own.map(m => m.path)] : [base];
        const list = names.length <= 4 ? names.join(', ')
                   : names.slice(0, 3).join(', ') + ' +' + (names.length - 3) + ' more';
        const t = this.takeTarget;
        const blind = this.viaToss && !t.reachable;
        const caveat = blind ? ' Subject frame unreadable: page source only, no modules.' : '';
        return [
          { kind: 'Copy', items: [
            { key: 'render', icon: 'ph-code', label: 'HTML',
              desc: t.payload
                ? 'The tossed payload as it is rendering here, already self-contained.'
                : (own || (p && p.reads.length)
                    ? list + data + ', all inlined into one file.' + caveat
                    : base + ' as it stands: nothing to inline.' + caveat) },
            { key: 'brief', icon: 'ph-clipboard-text', label: 'LLM',
              desc: whole ? 'Unavailable: ' + (p.tokens ? '~' + Math.round(p.tokens / 1000) + 'K tokens of own modules' : 'this page boots the whole library')
                            + ', over the cap. Peek an element and Copy page instead.'
                          : list + ' as readable source' + (p && p.tokens ? ' (~' + Math.round(p.tokens / 1000) + 'K tokens of modules)' : '')
                            + ', boot chain named but excluded.' + caveat },
            // Capture is the one output about the VIEW rather than the subject:
            // what actually loaded and ran, both sides of a toss, for handing a
            // session the page's real state instead of a screenshot.
            { key: 'capture', icon: 'ph-stethoscope', label: 'Capture',
              desc: 'This view’s state as JSON: scripts, components, console, and reads (sizes, not payloads).' },
          ] },
          { kind: 'Open', items: [
            { key: 'stage', icon: 'ph-stack', label: files ? 'Stage (' + files + ' file' + (files === 1 ? '' : 's') + ')' : 'Stage',
              desc: list + ' at ' + this.takeRef + ', in the app.' + caveat },
            // The takes scoped to a PART of the page are Peek's verbs on the
            // picked element since 2026-12-10 (Copy page, PNG: _peekVerbs).
          ] },
          { kind: 'Image', items: [
            { key: 'shot-view', icon: 'ph-crop', label: 'View',
              desc: 'Preview the visible part of this page as a PNG reconstructed from the DOM. '
                  + 'It may differ where CSS or cross-origin media cannot be reproduced; download it from the preview.' },
            { key: 'shot-page', icon: 'ph-file-image', label: 'Page',
              desc: 'Preview the full scrolling page as a PNG reconstructed from the DOM. '
                  + 'Very long pages may be downscaled to fit the browser canvas; download it from the preview.' },
          ] },
          { kind: 'Save', items: [
            { key: 'export', icon: 'ph-file-archive', label: 'Zip',
              desc: base + data + ' as files. Code still loads from the CDN.' },
            { key: 'offline', icon: 'ph-hard-drives', label: 'Zip + code',
              desc: list + data + ' as files, code inlined. Opens without this repo.' },
          ] },
        ];
      },

      // The deck reads the built-in takes, group by group. The page's own
      // actions are not outputs to show, so they have their own row in the
      // drawer (pageActionRow), and the region takes are Peek's verbs.
      get takeDeckItems() {
        return this.takeGroups.flatMap(g => g.items.map(a => ({ ...a, kind: 'take', group: g.kind })));
      },

      // THE PAGE'S OWN ACTIONS (the `actions` contract), one plain row of
      // buttons in the drawer under the take browser, each saying where it
      // came from in its tip.
      get pageActionRow() {
        return this.pageActions.map((a, i) => ({ key: 'page:' + i, icon: a.icon || 'ph-lightning', label: a.label,
          desc: (a.desc || a.label) + ' ' + this.actionOrigin(a), kind: 'page', side: a.side, from: a.from, run: a.run }));
      },

      _takeHtmlEstimate() {
        const t = this.takeTarget;
        if (t.payload) return String(t.payload).length;
        const p = this.takePlan;
        if (!p) return Infinity;
        let bytes = Number(p.bytes) || 0;
        try { bytes += this._annDoc().documentElement?.outerHTML?.length || 0; } catch (e) {}
        let files = t.files;
        try { files ||= this._annDoc().defaultView?.__ghFiles; } catch (e) {}
        files ||= window.__ghFiles || {};
        for (const path of p.reads || []) bytes += Number(files[path]?.bytes) || 0;
        return bytes;
      },


      _takeLoadLabel(a) {
        if (a.key === 'render') return 'Load HTML';
        if (a.key === 'brief') return 'Load LLM brief';
        if (a.key === 'stage') return 'Load manifest';
        if (a.key === 'shot-view') return 'Render visible view';
        if (a.key === 'shot-page') return 'Render full page';
        if (a.key === 'export') return 'Load Zip contents';
        if (a.key === 'offline') return 'Load Zip + code contents';
        return a.label;
      },

      async openTakeDeck(start = 0) {
        // The drawer starts this read in the background, but a fast tap can
        // reach the deck first (and callers may open it directly). The plan is
        // what makes the small-HTML decision bounded; if it cannot load,
        // _takeHtmlEstimate() returns Infinity and preserves the Load button.
        if (!this.briefReady) await this.ensureBrief();
        await this._ensureShotDeck();
        const items = this.takeDeckItems;
        if (!items.length) return null;
        const startAt = Math.max(0, Math.min(items.length - 1, start));
        const states = items.map(() => ({ status: 'idle', value: null, error: '' }));
        const urls = new Set();
        let handle = null;
        const h = window.swipeDeck.h;

        const stageText = plan => {
          const files = [plan.path, ...plan.own.map(m => 'lib/' + m.path)];
          const lines = [plan.repo + ' @ ' + plan.ref, '', 'Files', ...files.map(path => '  ' + path)];
          if (plan.reads.length) lines.push('', 'Runtime data', ...plan.reads.map(path => '  ' + path));
          return lines.join('\n');
        };
        const byteSize = value => {
          if (typeof value === 'string') return value.length;
          if (Number.isFinite(value?.byteLength)) return value.byteLength;
          if (Number.isFinite(value?.size)) return value.size;
          try { return JSON.stringify(value).length; } catch { return 0; }
        };
        const archiveText = value => [value.filename, '', 'Files',
          ...value.files.map(file => '  ' + file.path + '  ' + byteSize(file.data).toLocaleString() + ' bytes')].join('\n');
        const asText = (text, meta, type = 'text') => ({ type, text: String(text), meta });
        const seed = (i, value) => { states[i] = { status: 'loaded', value, error: '' }; };

        items.forEach((a, i) => {
          if (a.key === 'capture') {
            const text = JSON.stringify(this.captureData(), null, 2);
            seed(i, asText(text, Math.max(1, Math.round(text.length / 1024)) + 'K JSON'));
          } else if (a.key === 'stage' && this.takePlan) {
            const plan = this.takePlan;
            seed(i, { type: 'stage', text: stageText(plan), plan,
                      meta: (1 + plan.own.length) + ' files' });
          } else if (a.key === 'render' && this.takeTarget.payload) {
            const text = String(this.takeTarget.payload);
            seed(i, asText(text, Math.max(1, Math.round(text.length / 1024)) + 'K HTML', 'html'));
          }
        });

        const ensureIo = async method => {
          if (!window.io?.[method]) await this._selfLoad('kits/io.js', () => !!window.io?.[method]);
          if (!window.io?.[method]) throw new Error('io.' + method + ' unavailable (kits/io.js failed to load)');
        };
        const ensureBriefKit = async () => {
          if (!window.brief) await this._selfLoad('kits/brief.js', () => !!window.brief);
          this.briefReady = !!window.brief;
          if (!window.brief) throw new Error('LLM brief unavailable (kits/brief.js failed to load)');
        };
        const markAction = async (button, icon, work) => {
          if (button) button.disabled = true;
          const mark = button?.querySelector('i');
          const before = mark?.className;
          if (mark) mark.className = 'ph ph-spinner-gap animate-spin';
          try {
            await work();
            if (mark) mark.className = 'ph ph-check';
            setTimeout(() => { if (mark?.isConnected) mark.className = before || ('ph ' + icon); }, 1200);
          } catch (e) {
            if (mark) mark.className = 'ph ph-warning';
            if (button) button.dataset.titleTip = (e && e.message) || String(e);
          } finally { if (button) button.disabled = false; }
        };
        const actionsFor = (a, state) => {
          if (state.status !== 'loaded' || !state.value) return [];
          const value = state.value;
          if (value.type === 'text' || value.type === 'html') return [{
            icon: 'ph-copy', title: a.key === 'capture' ? 'Copy capture' : a.key === 'brief' ? 'Copy LLM brief' : 'Copy HTML',
            onClick: (_deck, button) => markAction(button, 'ph-copy', async () => {
              await ensureIo('copy');
              await window.io.copy(value.text);
            }),
          }];
          if (value.type === 'stage') return [{
            icon: 'ph-arrow-square-out', title: 'Open Stage',
            onClick: (_deck, button) => markAction(button, 'ph-arrow-square-out', () => this.openStage()),
          }];
          if (value.type === 'image') return [{
            icon: 'ph-download-simple', title: 'Download PNG',
            onClick: (_deck, button) => markAction(button, 'ph-download-simple', async () => {
              window.DomShot.download(value.result.blob, value.result.filename, value.doc);
            }),
          }];
          if (value.type === 'archive') return [{
            icon: 'ph-download-simple', title: 'Download ' + value.build.filename,
            onClick: (_deck, button) => markAction(button, 'ph-download-simple', async () => {
              await ensureIo('saveZip');
              await window.io.saveZip(value.build.files, value.build.filename);
            }),
          }];
          return [];
        };
        const syncHeader = i => {
          const a = items[i];
          if (!a || !handle) return;
          const state = states[i];
          handle.setTitle(a.label);
          handle.setSubtitle((state.value?.meta || a.group) + ' \u00b7 ' + this.takeSubject);
          handle.setIcon(a.icon || 'ph-lightning');
          handle.setActions(actionsFor(a, state));
        };

        const obtain = async a => {
          const t = this.takeTarget;
          if (a.key === 'render') {
            await this._ensureExporter();
            const result = t.payload
              ? { html: t.payload, bytes: t.payload.length }
              : await window.exporter.renderCopy({ path: t.path, gh: t.gh, scripts: t.scripts, reads: t.reads });
            return asText(result.html, Math.max(1, Math.round(result.bytes / 1024)) + 'K HTML', 'html');
          }
          if (a.key === 'brief') {
            await ensureBriefKit();
            const result = await window.brief.assemble({ path: t.path, gh: t.gh, scripts: t.scripts,
                                                         reads: t.reads, files: t.files });
            return asText(result.text, '~' + result.tokens.toLocaleString() + ' tokens');
          }
          if (a.key === 'stage') {
            await ensureBriefKit();
            const plan = this.takePlan;
            if (!plan) throw new Error('Stage manifest unavailable');
            return { type: 'stage', text: stageText(plan), plan,
                     meta: (1 + plan.own.length) + ' files' };
          }
          if (a.key === 'shot-view' || a.key === 'shot-page') {
            await this._ensureDomShot();
            const doc = this._annDoc();
            const target = this._captureRoot();
            const result = await window.DomShot.capture(target, this._captureOptions(a.key === 'shot-page' ? 'page' : 'viewport'));
            result.filename = window.DomShot.filename(target, result.mode);
            const objectUrl = URL.createObjectURL(result.blob);
            urls.add(objectUrl);
            return { type: 'image', result, objectUrl, doc,
                     meta: result.width.toLocaleString() + '\u00d7' + result.height.toLocaleString() + ' PNG' };
          }
          if (a.key === 'export' || a.key === 'offline') {
            await this._ensureExporter();
            const build = await window.exporter.build({ path: t.path, gh: t.gh, scripts: t.scripts,
                                                        reads: t.reads, offline: a.key === 'offline' });
            return { type: 'archive', build, text: archiveText(build),
                     meta: build.files.length + ' files' };
          }
          return null;
        };

        const redraw = (i, slide) => {
          // A far slide can be pruned while its load is in flight. Its empty
          // node is rebuilt from cached state when the reader comes back.
          if (slide.isConnected && slide.childNodes.length) draw(i, slide);
        };
        const load = async (i, slide) => {
          if (states[i].status === 'loading') return;
          states[i] = { status: 'loading', value: null, error: '' };
          draw(i, slide);
          try {
            const value = await obtain(items[i]);
            states[i] = { status: 'loaded', value, error: '' };
          } catch (e) {
            states[i] = { status: 'error', value: null, error: (e && e.message) || String(e) };
          }
          redraw(i, slide);
          if (handle?.deck.active() === i) syncHeader(i);
        };

        const draw = (i, slide) => {
          const a = items[i];
          const state = states[i];
          slide.replaceChildren();
          if (state.status === 'loaded') {
            const value = state.value;
            if (value.type === 'image') {
              slide.append(h('div', { class: 'flex h-full w-full items-start justify-center overflow-auto bg-base-200' },
                h('img', { class: 'block h-auto max-w-none bg-white', src: value.objectUrl,
                           alt: a.label + ' DOM render' })));
            } else {
              slide.append(h('pre', { class: 'h-full w-full overflow-auto whitespace-pre-wrap break-words bg-base-100 p-4 font-mono text-xs leading-relaxed text-base-content sm:p-6' }, value.text));
            }
            return;
          }
          if (state.status === 'error') {
            const retry = h('button', { class: 'btn btn-primary gap-2' }, h('i', { class: 'ph ph-arrow-clockwise' }), 'Try again');
            retry.addEventListener('click', () => load(i, slide));
            slide.append(h('div', { class: 'flex h-full w-full flex-col items-center justify-center gap-4 p-6 text-center' },
              h('p', { class: 'max-w-lg text-sm text-error', role: 'alert' }, state.error), retry));
            return;
          }
          const button = h('button', { class: 'btn btn-primary gap-2' },
            h('i', { class: 'ph ' + (state.status === 'loading' ? 'ph-spinner-gap animate-spin' : (a.icon || 'ph-lightning')) }),
            state.status === 'loading' ? 'Loading' : this._takeLoadLabel(a));
          button.disabled = state.status === 'loading';
          button.addEventListener('click', () => load(i, slide));
          slide.append(h('div', { class: 'flex h-full w-full items-center justify-center p-6' }, button));
        };
        const render = (i, slide) => {
          draw(i, slide);
          // HTML is the first slide and, for ordinary pages, already small
          // enough to be the answer. Only ask for another tap when the known
          // closure is large; other costly outputs remain explicitly loaded.
          if (items[i].key === 'render' && states[i].status === 'idle'
              && this._takeHtmlEstimate() <= TAKE_HTML_AUTO_BYTES) void load(i, slide);
        };
        handle = window.swipeDeck.open({
          count: items.length,
          start: startAt,
          title: items[startAt].label,
          subtitle: items[startAt].group + ' \u00b7 ' + this.takeSubject,
          icon: items[startAt].icon || 'ph-lightning',
          index: i => ({ title: items[i].label, subtitle: items[i].desc,
                         icon: items[i].icon, group: items[i].group }),
          render,
          onSlide: syncHeader,
          slideScroll: false,
          innerClass: 'h-full w-full min-w-0',
          onClose: () => {
            urls.forEach(url => URL.revokeObjectURL(url));
            urls.clear();
          },
        });
        // open() reports slide zero while constructing its handle. Apply the
        // requested start once the handle exists; later swipes use onSlide.
        syncHeader(startAt);
        // The catalog is tool chrome. A screenshot generated from one of its
        // slides must render the page beneath it, not the catalog itself.
        handle.el?.setAttribute('data-dom-shot-ignore', '');
        this.open = false;
        return handle;
      },



      async runTake(key) {
        this.outError = ''; this.outMsg = ''; this.outBusy = true;
        try {
          if (key === 'render') await this.copyRenderCopy();
          else if (key === 'brief') await this.copyBrief();
          else if (key === 'capture') await this.copyCapture();
          else if (key === 'stage') await this.openStage();
          else if (key === 'shot-view') await this.previewDomShot('viewport');
          else if (key === 'shot-page') await this.previewDomShot('page');
          else await this.exportPage(key === 'offline');
        } catch (e) {
          this.outError = (e && e.message) || String(e);
        } finally {
          this.outBusy = false;
        }
      },

      // Assemble the brief and put it on the clipboard. io.copy (inside the
      // kit) carries the iOS click-to-copy fallback, so this works on a phone.
      async copyBrief() {
        await this.ensureBrief();
        if (!window.brief) throw new Error('brief kit unavailable (kits/brief.js failed to load)');
        const t = this.takeTarget;
        const b = await window.brief.copy({ path: t.path, gh: t.gh, scripts: t.scripts, reads: t.reads });
        this.outMsg = 'Copied ' + b.tokens.toLocaleString() + ' tokens (' +
          (b.modules + 1) + ' files, ' + Math.round(b.bytes / 1024) + 'K)';
      },

      // Hand the computed closure to the stage. The FAB is the only thing that
      // knows which files a running page actually pulled in; the stage is the
      // tool that specializes in choosing among them. Open in a new tab so the
      // page you are reviewing stays put.
      async openStage() {
        await this.ensureBrief();
        if (!window.brief) throw new Error('brief kit unavailable (kits/brief.js failed to load)');
        const t = this.takeTarget;
        const u = window.brief.stageUrl({ path: t.path, gh: t.gh, scripts: t.scripts, reads: t.reads,
                                          prompts: BRIEF_PROMPTS });
        if (!u) throw new Error('No page path to stage');
        window.open(u, '_blank', 'noopener');
        this.outMsg = 'Opened on the stage';
      },

      // Turn the annotator on, aimed at what the drawer is looking at: the
      // subject frame's document when a #gh= toss is readable (same-origin, so
      // the kit running in this shell can paint highlights and mount its UI
      // there), this document otherwise. A #gz= sandbox is opaque and gets the
      // shell, which the take's caveat already says.
      // Peek aims where Annotate aims: at the subject frame's document inside a
      // readable toss, at this one otherwise. It carries its own panel, so
      // unlike the annotator there is nothing here to stage or hand it.
      async openPeek(o = {}) {
        if (!window.Peek) {
          try { await this._selfLoad('kits/peek.js', () => !!window.Peek); }
          catch (e) { this.outMsg = 'Peek unavailable (kits/peek.js failed to load)'; return; }
        }
        // The same aim openAnnotate() takes, and for the same reason: in a
        // readable toss the page a viewer is looking at lives in the subject
        // frame, and pointing at the shell would name the renderer's own DOM.
        let doc = document;
        if (this.viaToss && this.subjectReached && window.__tossFrame) {
          doc = window.__tossFrame.contentWindow.document;
        }
        if (window.Peek.enabled) window.Peek.disable();
        // HOSTED in the floor panel: Peek's readings fill the panel's Peek
        // tab, its cover and outlines stay on the page it reads, and it hands
        // back the moment it ends. No onDock: the panel stays on the bottom
        // edge, so a hosted Peek's request for the other edge does nothing
        // (kits/peek.js returns early when a host is set).
        this.open = false;
        this.openFloor('peek');
        await this.$nextTick();
        if (!this.$refs.peekHost) await new Promise(r => requestAnimationFrame(() => r()));
        const host = this.$refs.peekHost || null;
        this.peekHosted = !!host;
        if (!host) this.bottom = '';
        window.Peek.enable({ doc, view: o.view || 'facts', verbs: this._peekVerbs(),
          host: host || undefined,
          onOff: () => { this.peekHosted = false; if (this.bottom === 'peek') this.bottom = ''; } });
        this.outMsg = 'Peek on: tap anything, tap again for its parent';
      },

      // PEEK'S VERBS ON THE PICKED ELEMENT, which were the Quick actions'
      // two Region takes until 2026-12-10 (the Content program's brief, on
      // the owner's direction): Copy page copies the element as a page that
      // renders alone (Peek.wrap, the string the Render reading proves in a
      // frame: the theme and vendor tags ride along, framework attributes do
      // not), and PNG previews the renderer's image of it. The reader steps
      // to the ancestor they mean first, with Peek's own up and down.
      //
      // Note (inquiry fab-ring-notes-onlgdp, questions 3 to 5, 2026-12-13)
      // writes a note on the element Peek shows, through the composer the
      // ring's Note opens: the element's text is the note's quoted passage,
      // so the note lands in the notes store anchored to that text, as a note
      // on a selection does (noteSelection). An element with no text, or
      // more than PEEK_NOTE_MAX characters of it, asks for another pick.
      PEEK_NOTE_MAX: 600,
      _peekVerbs() {
        return [
          { label: 'Note', run: (el) => {
            if (!el) return 'Pick an element';
            const text = String(el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
            if (!text) return 'No text here to anchor a note; step to its parent';
            if (text.length > this.PEEK_NOTE_MAX) return 'Too much text to quote; step down to a smaller element';
            const doc = el.ownerDocument;
            const range = doc.createRange();
            range.selectNodeContents(el);
            if (window.Peek?.enabled) window.Peek.disable();
            this.noteSelection({ range, doc });
            return 'Noting';
          } },
          { label: 'Copy page', run: async (el) => {
            if (!el) return 'Pick an element';
            const html = window.Peek.wrap(el);
            if (!window.io?.copy) await this._selfLoad('kits/io.js', () => !!window.io?.copy);
            if (window.io?.copy) await window.io.copy(html);
            else await navigator.clipboard.writeText(html);
            return 'Copied';
          } },
          { label: 'PNG', run: async (el) => {
            if (!el) return 'Pick an element';
            const r = await this.previewDomShot('element', el);
            // Peek's panel sits above the house takeover. Once it has supplied
            // the element, put it away so the image is what the reader sees.
            if (window.Peek?.enabled) window.Peek.disable();
            return 'Previewing ' + r.width.toLocaleString() + '\u00d7' + r.height.toLocaleString();
          } },
        ];
      },

      async _ensureDomShot() {
        if (!window.DomShot) await this._selfLoad('kits/dom-shot.js', () => !!window.DomShot);
        if (!window.DomShot) throw new Error('DOM screenshot kit unavailable (kits/dom-shot.js failed to load)');
      },

      async _ensureShotDeck() {
        if (!window.swipeDeck) await this._selfLoad('kits/swipe-deck.js', () => !!window.swipeDeck);
        if (!window.swipeDeck) throw new Error('Image preview unavailable (kits/swipe-deck.js failed to load)');
      },

      _shotResult(r) {
        const size = r.width.toLocaleString() + '\u00d7' + r.height.toLocaleString();
        return 'Previewing ' + r.filename + ' (' + size + ' DOM render'
          + (r.warnings.length ? '; ' + r.warnings.join('; ') : '') + ')';
      },

      _openDomShotPreview(r, parent = null) {
        const labels = { viewport: 'Visible view', page: 'Full page', element: 'Selected region' };
        const objectUrl = window.URL.createObjectURL(r.blob);
        let released = false;
        const release = () => {
          if (released) return;
          released = true;
          window.URL.revokeObjectURL(objectUrl);
        };
        const options = {
          count: 1,
          title: labels[r.mode] || 'DOM render',
          subtitle: r.width.toLocaleString() + '\u00d7' + r.height.toLocaleString() + ' PNG',
          icon: 'ph-image',
          innerClass: 'mx-auto max-w-5xl space-y-4',
          actions: [{
            icon: 'ph-download-simple',
            title: 'Download PNG',
            onClick: () => {
              window.DomShot.download(r.blob, r.filename, document);
              this.outMsg = 'Saved ' + r.filename;
            },
          }],
          render: (_i, slide) => {
            const note = document.createElement('div');
            note.className = 'rounded-box border border-base-300 bg-base-200/60 px-3 py-2 text-xs text-base-content/70';
            note.textContent = 'Reconstructed from the DOM by ' + r.renderer + '.'
              + (r.warnings.length ? ' ' + r.warnings.join('; ') + '.' : '');
            const image = document.createElement('img');
            image.src = objectUrl;
            image.alt = (labels[r.mode] || 'Page') + ' DOM render';
            image.className = 'block h-auto max-w-full rounded-box border border-base-300 bg-white shadow-sm';
            const frame = document.createElement('figure');
            frame.className = 'flex w-full justify-center';
            frame.append(image);
            slide.append(note, frame);
          },
          release,
          onClose: release,
        };
        const deck = parent
          ? window.swipeDeck.drill(parent, options)
          : window.swipeDeck.open(options);
        // The FAB remains reachable over an open deck. If it starts another
        // shot, the preview is tooling around the page, not part of the page.
        deck.el?.setAttribute('data-dom-shot-ignore', '');
        this.open = false;
        return deck;
      },

      async previewDomShot(mode, node, parent = null) {
        await Promise.all([this._ensureDomShot(), this._ensureShotDeck()]);
        const doc = node?.ownerDocument || this._annDoc();
        const target = node || this._captureRoot();
        const r = await window.DomShot.capture(target, this._captureOptions(mode));
        r.filename = window.DomShot.filename(target, r.mode);
        this._openDomShotPreview(r, parent);
        this.outMsg = this._shotResult(r);
        return r;
      },

      // ── The probe, standing equipment rather than an address ──────────────
      //
      // kits/probe.js draws a page's live conditions and a rolling trace of
      // every popup guard decision, and until now `?probe=` on the address was
      // the only way in: a reader already looking at the fault had to retype
      // the URL to instrument it, on the phone where that class of fault
      // lives. The precedent is this file's own crash trail, which left
      // pages/audit-render.html for exactly this reason (see
      // _reportUnfinished): a diagnostic that lives on one page can only be
      // run on one page.
      //
      // IT IS ARMED IN THE WATCHED REALM, not in this one, and that is the one
      // way it differs from openPeek() below. Peek can run here and paint into
      // the subject frame's document because it only ever touches the DOM; the
      // probe listens for window events and reads `window.__panelTipProbe`, and
      // both of those belong to the frame's own realm. So the load goes
      // through the subject's own gh chain, which makes this the same code
      // path the address takes rather than a second one to keep in step.
      //
      // The one view it cannot reach is a framed page with no loader of its
      // own, and it says so rather than appearing to have worked: there is
      // nothing to hand the file to, and the address still is.
      // The window `_annDoc()` reads the document of, and READ THE SAME WAY:
      // by asking the frame, not by reading `subjectReached`. That flag is set
      // by the drawer's own scan, so a path that never opens the drawer, which
      // is every path through the launcher menu, would find it false and arm
      // the probe on the shell while the reader watched the page. Measured
      // 2026-09-10 in a real browser, which is the only place the two differ.
      _probeWin() {
        if (this.viaToss && window.__tossFrame) {
          try {
            const w = window.__tossFrame.contentWindow;
            if (w && w.document && w.document.body) return w;
          } catch (e) { /* cross-origin: the shell is all there is */ }
        }
        return window;
      },
      get probeOn() {
        try { const w = this._probeWin(); return !!(w && w.Probe && w.Probe.on); }
        catch (e) { return false; }
      },
      // One guarded read of the probe in the watched realm, since every caller
      // here wants the same try/catch around a cross-origin frame.
      _probeRead(fn, dflt) {
        try {
          const w = this._probeWin();
          const P = w && w.Probe;
          return (P && P.on) ? fn(P) : dflt;
        } catch (e) { return dflt; }
      },

      // Whether a filed capture can actually be written, asked of the store
      // rather than of gh: kits/page-report.js carries the note that the token
      // is not on the gh instance after construction, because gh-auth.js patches
      // the `headers` getter and only pulls it in when a request is about to go
      // out. localStorage is what that getter reads, and the shell and a blob
      // frame share this origin, so either realm answers the same.
      _probeCanFile() { return this._readToken(); },

      // The verbs on the probe row. Each one exists because a phone cannot
      // press the chord that used to be the only way to it.
      async probeVerb(verb) {
        const w = this._probeWin();
        let P = null;
        try { P = w && w.Probe; } catch (e) {}
        if (!P || !P.on) { this.probeArmed = false; this.outMsg = 'No probe on this view'; return; }

        if (verb === 'hold') {
          let held = false;
          try { held = !!P.hold(); } catch (e) {}
          this.probeHeld = held;
          this.outMsg = held ? 'Trace held: it will not move while you read it' : 'Trace running again';
          return;
        }
        if (verb !== 'send') return;

        // FILE, OR SHARE, DECIDED BEFORE THE AWAIT. With a token the capture
        // goes where a session can read it without the reader relaying
        // anything, which is the whole point of filing. Without one there is
        // nothing to write with, and the honest answer on a phone is the share
        // sheet: the same JSON, handed to whatever the reader wants to put it
        // in. The clipboard is the last resort, for a browser with no share.
        if (this.probeCanFile) {
          this.outMsg = 'Filing the capture…';
          let res = null;
          try { res = await P.file('probe:snapshot', { note: this.probeNote }); } catch (e) { res = { ok: false, why: String(e && e.message || e) }; }
          this.outMsg = (res && res.ok)
            ? 'Filed ' + String(res.path || '').split('/').pop()
            : 'Not filed: ' + ((res && res.why) || 'unknown');
          return;
        }
        let cap = null;
        try { cap = P.snapshot ? P.snapshot({ note: this.probeNote }).doc : P.state(); } catch (e) {}
        if (!cap) { this.outMsg = 'Nothing to send'; return; }
        const text = JSON.stringify(cap, null, 2);
        const name = 'probe-' + (cap.probeId || 'capture') + '.json';
        // SAID IN THE TRACE, not only in the drawer. Filing reports itself on
        // the overlay through the kit's own note; this path builds the JSON
        // here, so nothing would appear where the reader is looking. A trace
        // line is the surface they already have open.
        const said = (line) => { try { P.log('probe:send', line); } catch (e) {} };
        try {
          const f = new File([text], name, { type: 'application/json' });
          if (navigator.canShare && navigator.canShare({ files: [f] })) {
            await navigator.share({ files: [f], title: name });
            this.outMsg = 'Capture shared';
            said('handed to the share sheet');
            return;
          }
        } catch (e) {
          // A reader who backs out of the share sheet has not failed at anything.
          if (e && e.name === 'AbortError') { this.outMsg = 'Share cancelled'; said('share cancelled'); return; }
        }
        try {
          await navigator.clipboard.writeText(text);
          const kb = Math.round(text.length / 1024);
          this.outMsg = 'Capture copied to the clipboard (' + kb + 'KB)';
          said('copied to the clipboard, ' + kb + 'KB');
        } catch (e) {
          this.outMsg = 'Could not send the capture: no token, no share sheet, no clipboard';
          said('nowhere to send it: no token, no share sheet, no clipboard');
        }
      },

      // The Snapshot row's note goes to the kit as it is typed, so the
      // reading draws it as the preview of what will be filed.
      probeMemo() {
        this._probeRead((P) => { if (typeof P.memo === 'function') P.memo(this.probeNote); }, null);
      },
      // Copy writes before any await: iOS Safari refuses a clipboard write
      // once the tap's activation is spent (skills/ios-clipboard).
      probeSnapCopy() {
        const P = this._probeRead((p) => p, null);
        let s = null;
        try { s = P && typeof P.snapshot === 'function' ? P.snapshot({ note: this.probeNote }) : null; } catch (e) {}
        if (!s) { this.outMsg = 'No probe on this view'; return; }
        try { (window.copy || ((t) => navigator.clipboard.writeText(t)))(s.text); } catch (e) {}
        const kb = Math.round(s.text.length / 1024);
        this.outMsg = 'Snapshot copied (' + kb + 'KB)';
        try { P.log('probe:copy', 'snapshot copied, ' + kb + 'KB'); } catch (e) {}
      },

      // THE PROBE'S TAB. Arms the probe on the watched view when it is off,
      // then draws its reading in the floor panel's Probe tab. The kit runs
      // in the watched realm and draws into an element of this document
      // (Probe.host), which a same-origin subject frame can do. Putting the
      // panel away sends the reading back to the kit's corner overlay, so an
      // armed probe is never out of sight; probeOff() takes it off whole.
      async openProbe(opts) {
        const w = this._probeWin();
        if (!w) { this.outMsg = 'The probe cannot reach this view'; return; }
        let P = null;
        try { P = w.Probe; } catch (e) {}
        if (!(P && P.on)) {
          // ARMED STRAIGHT INTO THE PANEL. The panel is built first so its
          // host element exists, and the kit is armed with it, so the first
          // draw lands in the panel; armed bare and hosted after, the first
          // frame drew the dark corner overlay (the owner saw it flash).
          this.bottomBuilt = true;
          await this.$nextTick();
          if (!this.$refs.probeHost) await new Promise(r => requestAnimationFrame(() => r()));
          const host = this.$refs.probeHost || null;
          const armWith = host ? { host } : true;
          // Loaded already but idle (a page that pulled the kit with no
          // ?probe=): arm the object, since gh.load caches by path and a
          // second load would return the first one's promise without
          // re-executing the file.
          if (P && typeof P.arm === 'function') {
            try { P.arm(host ? { host } : undefined); } catch (e) {}
          } else {
            try { w.__probeArm = armWith; } catch (e) {}
            if (w === window) {
              await this._selfLoad('kits/probe.js', () => !!(window.Probe && window.Probe.on));
            } else if (w.gh && typeof w.gh.load === 'function') {
              try { await w.gh.load('kits/probe.js', { by: 'alpineComponents/fab.js' }); } catch (e) {}
            }
          }
          this.probeHeld = false;
        }
        let ok = false;
        try { ok = !!(w.Probe && w.Probe.on); } catch (e) {}
        this.probeArmed = ok;
        this.probeCanFile = this._probeCanFile();
        if (ok && this.probeNote) this.probeMemo();
        // WHERE THE ANSWER IS READ. `outMsg` is a line inside the sidebar's
        // take area, so a failure tapped from the launcher menu would write
        // its reason into a panel that is shut: the reader taps Probe, nothing
        // happens, and the sentence saying why is behind a sidebar they have
        // no reason to open. So a failure opens it.
        if (!ok) {
          this.open = true;
          this.outMsg = 'The probe cannot load into this view: it has no loader of its own.';
          return;
        }
        // From the sidebar's own footer the sidebar stays up on a wide screen,
        // as it does for the console; openFloor still puts it away on a phone.
        if (!opts?.keepSidebar) this.open = false;
        this.openFloor('probe');
        await this.$nextTick();
        if (!this.$refs.probeHost) await new Promise(r => requestAnimationFrame(() => r()));
        this._probeHost(true);
        this.outMsg = 'Probe on: its reading is in the panel. alt+shift+W opens the window, alt+shift+P files the capture.';
      },

      // ?probe=on or ?probe=1 on the page's address, or on a toss's subject,
      // opens the Probe tab armed into the panel: the address way in to the
      // same instrument the footer's Probe button reaches. Other values are
      // other pages' own parameters (text-lab, toss-top-probe), so they do
      // nothing here. Once per load, after the subject frame has had a moment
      // to arrive.
      _probeAddressDone: false,
      _probeFromAddress() {
        if (this._probeAddressDone || this.hosted) return;
        const asks = (w) => { try { const v = new URLSearchParams(w.location.search).get('probe'); return v === 'on' || v === '1'; } catch (e) { return false; } };
        const go = () => {
          if (this._probeAddressDone) return true;
          const w = this._probeWin();
          if (!(asks(window) || (w && w !== window && asks(w)))) return false;
          this._probeAddressDone = true;
          this.openProbe();
          return true;
        };
        if (go() || !window.__tossFrame) return;
        let tries = 0;
        const again = () => { if (go() || ++tries > 10) return; setTimeout(again, 300); };
        setTimeout(again, 300);
      },

      _probeHost(on) {
        this._probeRead((P) => { if (typeof P.host === 'function') P.host(on ? (this.$refs.probeHost || null) : null); }, null);
      },

      // Off means gone: stop() is the kit's, so the listeners, the overlay,
      // the stylesheet, the window and the card hook all go back where they
      // were.
      probeOff() {
        this._probeRead((P) => { try { P.stop(); } catch (e) {} }, null);
        this.probeArmed = false;
        this.probeHeld = false;
        if (this.bottom === 'probe') this.bottom = this.peekHosted ? 'peek' : '';
        this.outMsg = 'Probe off';
      },

      // `docOverride` is for the selection offer, which knows which document
      // the passage is in (the shell's or the subject frame's) because that
      // is the document whose selectionchange it heard; `_annDoc()` below is
      // the answer for a caller with no better one. (It read "the probe below"
      // until 2026-09-10, when a literal Probe arrived two methods up.)
      //
      // THE CARD DOCKS IN THE BOTTOM PANEL'S NOTES TAB (the note dock), so
      // the panel opens with it, as the sidebar did from 2026-10-20 until
      // 2026-11-28; before that the card floated over the page. The
      // kit's realm is this one and its document may be the subject frame's:
      // it annotates `doc` and draws in the dock.
      async openAnnotate(docOverride) {
        if (!window.Annotate) await this._loadAnnotate();
        const doc = docOverride || this._annDoc();
        const subject = this._annSubject(doc);
        this.notesView = 'card';
        this.openFloor('notes');
        await this.$nextTick();
        // No status line: the card in the dock is the sign the annotator is
        // on, and the line it replaced sat under the card, clipped.
        const dock = this.$refs.noteDock || null;
        window.Annotate.enable({ doc, subject, host: dock });
        this.annDocked = !!dock;
        this.annOn = true;
      },

      // ── The selection offer ───────────────────────────────────────────────
      // WHY A LISTENER ON THE HOST DOCUMENT, when this component has declined
      // one for years: the Text tab snapshots the selection at the launcher
      // tap rather than watching it, and the annotator's own chip lives in the
      // kit, so that a page with a fab on it paid nothing for a feature it
      // might never use. What that bought was a fab with no way from a
      // selection to a note (the launcher's press collapses the selection,
      // and the menu behind it offers every aim but the text). The listener is
      // one handler, debounced, that reads the selection and sets a string;
      // the kit loads only when the offer is taken. Asked for on 2026-09-08.
      //
      // THE OFFER IS THE LAUNCHER ITSELF since 2026-10-20: a live selection
      // lights it (see the template), and the tap that would open the drawer
      // takes the passage instead. It was a control drawn on the passage
      // until then, which the platform's callout covered on a phone and which
      // interrupted every copy on a desktop.
      //
      // WHAT IT DECLINES TO OFFER: a collapsed selection (a caret), one inside
      // this component or inside the annotator's own UI, and one in a field
      // the reader is typing in. Nor anything on a page whose root declares
      // `data-fab-no-sel-offer`: that page notes a selection itself, and a
      // second note filing into another place is the same words for two
      // systems. Dictate is the one (2026-10-07): only its own note reaches the
      // answer.
      _watchSelection(doc) {
        if (!doc || typeof doc.addEventListener !== 'function') return;
        if (!this._selWatched) this._selWatched = new WeakSet();
        if (this._selWatched.has(doc)) return;
        this._selWatched.add(doc);
        doc.addEventListener('selectionchange', () => {
          // selectionchange fires on every step of a drag; the offer is about
          // where it settles, so a short trailing debounce.
          if (this._selTimer) clearTimeout(this._selTimer);
          this._selTimer = setTimeout(() => { this._selTimer = null; this._readSelection(doc); }, this.SEL_SETTLE);
        });
      },
      SEL_SETTLE: 180,

      _readSelection(doc) {
        const clear = () => {
          if (this._selDoc === doc || !this.selOffer) { this.selOffer = null; this._selRange = null; this._selDoc = null; }
        };
        try {
          if (doc.documentElement && doc.documentElement.hasAttribute('data-fab-no-sel-offer')) return clear();
          const w = doc.defaultView;
          const sel = w && w.getSelection();
          if (!sel || sel.isCollapsed || !sel.rangeCount) return clear();
          const text = String(sel).replace(/\s+/g, ' ').trim();
          if (!text) return clear();
          const range = sel.getRangeAt(0);
          const anc = range.commonAncestorContainer;
          const el = anc.nodeType === 1 ? anc : anc.parentElement;
          if (!el || !doc.body || !doc.body.contains(el)) return clear();
          if (this.$el.contains(el) || el.closest('[data-annotate-ui]')) return clear();
          const ae = doc.activeElement;
          if (ae && (/^(INPUT|TEXTAREA)$/.test(ae.tagName) || ae.isContentEditable)) return clear();
          this._selRange = range.cloneRange();
          this._selDoc = doc;
          this.selOffer = { quote: text.length > 60 ? text.slice(0, 59).trimEnd() + '\u2026' : text };
        } catch (e) { clear(); }
      },

      dropSelOffer() {
        this.selOffer = null;
        this._selRange = null;
        this._selDoc = null;
      },

      // Take the offer: load the trio if it is not here, turn the annotator on
      // aimed at the document the passage is in, and open the composer on the
      // passage. The Range is handed over, so the note is about what was
      // offered even where the tap, or the platform, has collapsed the live
      // selection by now. The launcher's tap passes the pair it held at the
      // press (see onDown), since the press itself is what collapses a
      // selection in the launcher's own document and the debounced read may
      // have cleared the offer before the release arrives.
      //
      // IDLE, NOT LISTENING, and typing on a desktop. A lit launcher tapped may
      // be a reader who wanted the drawer, so the draft must not switch the
      // microphone on; on a fine pointer the keyboard editor opens so the note
      // can just be typed, and on a phone nothing takes focus, since a focused
      // field is a keyboard over half the drawer.
      get notePageSubject() {
        const a = this.pageAbout;
        return a?.subject || { about: this.repo && this.takePath ? this.repo + ':' + this.takePath : '',
          label: a?.title || this.takePath || 'Page' };
      },
      get noteItemSubject() { return this.pageAbout?.selection || null; },
      // Whether the note is about a user call (kits/notes.js reads a
      // user-calls/<id>.json locator as kind 'call'), so it may carry a vote.
      get noteOnCall() { return /:user-calls\/[\w.-]+\.json$/.test(this.noteChoice.about || ''); },
      get noteChoice() { return this.noteScope === 'item' && this.noteItemSubject || this.notePageSubject; },
      noteRegistry() { return window.__app?.REGISTRY_REPO || 'mehrlander/web-tools-private'; },

      // The Render tab's open: the guide, and About's content under it.
      openRender() {
        this.openAbout();
        return this.loadGuide();
      },
      openAbout() {
        this.detect();
        this.loadCompIndex();
        this.noteSync();
        this.loadNoteItems();
      },

      // A separate draft for each subject prevents changing the selection or
      // the Item/Page choice from moving words to a different record.
      noteRemember() {
        if (!this.noteDraftKey) return;
        const raw = x => window.Alpine?.raw ? window.Alpine.raw(x) : x;
        this.noteDrafts[this.noteDraftKey] = { text: this.noteText, quote: this.noteQuote,
          target: raw(this.noteTarget), range: this._noteRange, doc: this._noteDoc };
      },
      noteSync() {
        const key = this.noteChoice.about;
        if (key !== this.noteDraftKey) {
          this.noteRemember();
          const draft = this.noteDrafts[key] || {};
          this.noteDraftKey = key;
          this.noteText = draft.text || ''; this.noteQuote = draft.quote || '';
          this.noteTarget = draft.target || null;
          this._noteRange = draft.range || null; this._noteDoc = draft.doc || null;
          this.noteMsg = ''; this.noteError = false;
          const K = this._annKit();
          if (K?.pend) K.pend(this.bottom === 'notes' ? this.noteTarget : null);
          this.$nextTick(() => this.noteGrow());
        }
        this._noteRefresh();
      },

      async _noteStore() {
        const token = this._savedToken();
        if (!token) throw new Error('Save a GitHub token to read and save notes');
        for (const [name, global] of [['repo-address', 'RepoAddress'], ['notes', 'Notes']]) {
          if (!window[global]) await window.gh.load('kits/' + name + '.js');
        }
        return new window.GH({ token, repo: this.noteRegistry(), ref: 'main' });
      },
      async loadNoteItems() {
        if (this.noteLoading || !this._savedToken()) return;
        const epoch = this.noteEpoch;
        this.noteLoading = true;
        try {
          const reg = await this._noteStore();
          const items = await window.Notes.load(reg);
          if (epoch !== this.noteEpoch) return;
          this.noteItems = items;
          this.noteLoaded = true;
          this._noteRefresh();
        } catch (e) {
          if (epoch === this.noteEpoch) { this.noteError = true; this.noteMsg = 'Notes not loaded: ' + (e.message || e); }
        } finally { this.noteLoading = false; }
      },

      // A LIT LAUNCHER TAPPED: the drawer opens on About with the
      // passage quoted over an empty field. Everything up to the focus runs
      // inside the tap, since iOS raises the keyboard only for a focus made
      // there; the anchoring, which may have to load the kit, follows.
      noteSelection(held) {
        const range = held ? held.range : this._selRange, doc = held ? held.doc : this._selDoc;
        this.dropSelOffer();
        if (!range || !doc) return;
        const quote = String(range.toString()).replace(/\s+/g, ' ').trim();
        if (!quote) return;
        // THE PAGE'S SELECTION GOES HERE, inside the tap and before any field
        // is focused. It carries the platform's Copy menu, which would sit
        // over the page, and clearing it later is not safe: in WebKit the
        // document's selection includes the caret of a focused field, so a
        // removeAllRanges() after the Note field took the focus left the
        // keyboard up with nowhere to type (reported from an iPhone,
        // 2026-10-20). The Range was read already; the highlight follows it.
        try { const sel = doc.defaultView.getSelection(); if (sel) sel.removeAllRanges(); } catch (e) {}
        this.detect();
        this.noteSync();
        this.noteQuote = quote;
        this.noteTarget = null;
        this.noteMsg = '';
        // Kept for the way back: leaving the tab selects the passage again.
        this._noteRange = range; this._noteDoc = doc;
        this.openNotes();
        return this._noteAnchor(range, doc);
      },

      // The passage as the annotator's target, highlighted on the page while
      // the reader writes. Turning the kit on happens while the reader may
      // already be typing, so a focus it costs the Note field is put back.
      async _noteAnchor(range, doc) {
        const key = this.noteDraftKey;
        const ta = () => this.$refs.noteTa;
        const had = () => !!ta() && ta().ownerDocument.activeElement === ta();
        const before = had();
        const K = await this._noteKit(doc);
        if (key !== this.noteDraftKey) return;
        if (!K) { this.noteMsg = 'The annotator did not load; the note will be about the page'; return; }
        const t = K.targetFor ? K.targetFor(range) : null;
        if (t) { this.noteTarget = t; if (K.pend) K.pend(t); this.noteRemember(); }
        if (before && !had()) this._noteFocusField();
      },

      // The kit, on for `doc`. Already on for that document, it stays where it
      // is (an aim may have it in the dock); otherwise it is turned on with its
      // card in the hidden holder, since this tab is the surface.
      async _noteKit(doc) {
        try { if (!window.Annotate) await this._loadAnnotate(); } catch (e) { return null; }
        // This realm's kit, as openAnnotate uses: its card can live in this
        // document while it annotates the subject frame's.
        const K = window.Annotate;
        if (!K) return null;
        doc = doc || this._annDoc();
        if (!(K.enabled && K.doc === doc)) {
          await this.$nextTick();
          K.enable({ doc, subject: this._annSubject(doc), host: this.$refs.noteHold || null });
          this.annDocked = false;
          this.annOn = true;
        }
        this._noteRefresh();
        return K;
      },

      _annSubject(doc) {
        if (doc === document) return null;
        return { title: this.takePath,
                 url: window.RepoAddress.github.blob(this.repo, this.takeRef, this.takePath) };
      },

      // THE NOTES TAB, opened on the composer. It was the Comment tab
      // until 2026-12-06, renamed so one kind of record, a note
      // (kits/notes.js), carries one label; "comment" means GitHub's and
      // artifacts' own. openFloor still takes 'comment' for a caller written
      // before the rename. The panel along the foot of
      // the window leaves the page in view at its full width while a note is
      // written, which the sidebar's About tab, nearly the window's width on
      // a phone, did not. Everything up to the focus runs inside the tap that
      // asked, since iOS raises the keyboard only for a focus made there.
      openNotes() {
        this.notesView = 'compose';
        this.detect();
        this.openFloor('notes');
        this.noteTabOpen();
      },

      // On every visit to the tab: the list read fresh, and the field focused,
      // through the foothold first so a touch keyboard comes up with it.
      noteTabOpen() {
        this.noteSync();
        if (!this.noteLoaded) this.loadNoteItems();
        const proxy = this.$refs.noteProxy;
        try { proxy && proxy.focus({ preventScroll: true }); } catch (e) {}
        this.$nextTick(() => this._noteFocusField());
        // THE MOVE CAN MISS on a phone: the field may not be laid out yet on
        // the drawer's first open. So it is tried again while, and only while,
        // the focus is still on the foothold; a reader who has moved on is
        // left where they went.
        for (const ms of [50, 150, 400]) setTimeout(() => {
          if (this.bottom === 'notes' && proxy && proxy.ownerDocument.activeElement === proxy) this._noteFocusField();
        }, ms);
      },

      _noteFocusField() {
        const ta = this.$refs.noteTa || this.$root.querySelector('[data-fab-note-ta]');
        if (!ta) return;
        try { ta.focus({ preventScroll: true }); } catch (e) {}
        const end = ta.value.length;
        try { ta.setSelectionRange(end, end); } catch (e) {}
        this.noteGrow();
      },

      // Typing that reached the foothold anyway is carried into the field, and
      // the focus moves with it: a keystroke is a gesture, so the move cannot
      // be refused there.
      noteProxyInput() {
        const proxy = this.$refs.noteProxy;
        if (!proxy || !proxy.value) return;
        this.noteText += proxy.value;
        proxy.value = '';
        this._noteFocusField();
        // The caret again once the field holds the carried text.
        this.$nextTick(() => this._noteFocusField());
      },

      // Keep the bottom composer above a phone's keyboard.
      noteViewportFit() {
        const v = window.visualViewport;
        const writing = document.activeElement === this.$refs.noteTa || document.activeElement === this.$refs.noteProxy;
        this.noteViewport = v && this.bottom === 'notes' && (writing || this.noteViewport)
          && v.height < window.innerHeight - 80 ? { top: v.offsetTop, height: v.height } : null;
        this.noteGrow();
      },
      // Grow to the smaller of 128px and a quarter of the visible viewport.
      noteGrow() {
        const ta = this.$refs.noteTa;
        if (!ta) return;
        ta.style.height = 'auto';
        const cap = Math.min(128, Math.round((window.visualViewport?.height || window.innerHeight || 800) * 0.25));
        ta.style.height = Math.min(ta.scrollHeight + 2, cap) + 'px';
      },

      async saveNote() {
        this.noteSync();
        const text = this.noteText.trim();
        if (!text || this.noteSaving) return;
        const subject = { ...this.noteChoice }, key = this.noteDraftKey, written = this.noteText, epoch = this.noteEpoch;
        const t = this.noteTarget && window.Alpine && window.Alpine.raw ? window.Alpine.raw(this.noteTarget) : this.noteTarget;
        this.noteSaving = true; this.noteError = false; this.noteMsg = '';
        this.noteRemember();
        try {
          const reg = await this._noteStore();
          const vote = this.noteOnCall && this.noteVote ? this.noteVote : undefined;
          const note = window.Notes.make({ about: subject.about, text, anchor: t?.quote, vote, author: await window.Notes.author(reg) });
          const items = await window.Notes.append(reg, note);
          if (epoch !== this.noteEpoch) return;
          this.noteItems = items;
          this.noteLoaded = true;
          // Keep the current session's passage highlighted. Exporting the
          // annotation set must not save this same note a second time.
          const K = this._annKit();
          if (K && t) { const mark = K.add(t, text); mark.noteId = note.id; }
          if (this.noteDrafts[key]?.text === written) delete this.noteDrafts[key];
          if (this.noteDraftKey === key && this.noteText === written) this.noteClear();
          this._noteRefresh();
          this.noteMsg = 'Saved';
        } catch (e) {
          this.noteError = true; this.noteMsg = 'Not saved: ' + (e.message || e);
        } finally { this.noteSaving = false; }
      },

      noteDropQuote() {
        this.noteQuote = ''; this.noteTarget = null;
        this._noteRange = this._noteDoc = null;
        const K = this._annKit();
        if (K && K.pend) K.pend(null);
      },

      noteClear() {
        this.noteText = '';
        this.noteVote = '';
        this.noteDropQuote();
        delete this.noteDrafts[this.noteDraftKey];
        this.$nextTick(() => this.noteGrow());
      },

      async noteCopyAll() {
        try {
          await navigator.clipboard.writeText(this.notesList.map(n =>
            (n.anchor?.exact ? '> ' + n.anchor.exact + '\n\n' : '') + n.text + '\n\n' + n.author + ' · ' + n.at).join('\n\n'));
          this.noteError = false; this.noteMsg = 'Copied as Markdown';
        } catch (e) { this.noteError = true; this.noteMsg = 'Copy failed'; }
        setTimeout(() => { if (/^Cop/.test(this.noteMsg)) this.noteMsg = ''; }, 1600);
      },

      // Notes follow the stable record key, including its consolidated IDs.
      _noteRefresh() {
        const subject = this.noteChoice, abouts = [subject.about, ...(subject.aliases || [])];
        const flat = (n, depth) => [{ ...n, depth }, ...n.replies.flatMap(r => flat(r, depth + 1))];
        this.notesList = window.Notes ? window.Notes.threads(this.noteItems, a => abouts.includes(a)).flatMap(n => flat(n, 0)) : [];
      },

      // The other half of the same row, and the reason it exists: the card has
      // one state now, so the only way to stop looking at it is to put it away.
      // disable() unmounts the card and KEEPS the set, which is what makes this
      // safe to tap: the notes are the kit's, not the card's, and the next aim
      // opens onto them again.
      annOff() {
        const A = this._annKit();
        if (A && A.enabled) A.disable();
        this.annOn = false;
        this.annDocked = false;
        this.notesView = 'compose';
      },

      // THE DOCUMENT THE ANNOTATOR WOULD MARK, factored out of openAnnotate so
      // the menu asks about the same one it is about to arm an aim on. In a
      // toss that is the subject frame, and getting it wrong would offer a
      // markdown aim on the shell.
      //
      // IT PROBES RATHER THAN READING subjectReached, and the difference is a
      // bug openAnnotate carried. That flag is set inside detect(), which runs
      // when the DRAWER opens, so before a reader has ever opened the drawer it
      // is still its initial false: a long press over a readable toss annotated
      // the SHELL, which is the one document the reader is not looking at.
      // Measured 2026-08-31 driving toss-render over data-view, where the frame
      // held a declared markdown render and the fab reported no kind. The
      // honest question is whether the frame can be read right now, and the
      // probe is the answer to it; the cached flag is an answer to whether a
      // scan has happened. annBlind keeps reading the flag, since it describes
      // the drawer's own scan and runs after it.
      _annDoc() {
        if (this.viaToss && window.__tossFrame) {
          try {
            const d = window.__tossFrame.contentDocument;
            if (d && d.body) return d;
          } catch (e) { /* cross-origin: the shell is all there is */ }
        }
        return document;
      },

      // ── Reaching the annotator ────────────────────────────────────────────
      // WHICH kit: in a toss the annotated page runs in the subject frame and
      // loads its own copy, while this component is the shell's. So the notes
      // being taken can live in a window it does not own, and reading
      // window.Annotate alone finds nothing (or, worse, a second empty
      // instance the take grid opened). An ENABLED kit wins wherever it lives;
      // the shell's is the fallback. Cross-origin frames and #gz= sandboxes
      // throw on access; the take grid's own caveat names that case.
      // The annotator's two entry points both go through here, because the kit
      // arrives as a TRIO: kits/annotate.js owns the notes, kits/dictate.js is
      // the voice buffer its composer reads at the point of use, and
      // kits/peek.js is what its DOM reading calls. Loading only the first
      // leaves a composer with no microphone and a card with no DOM chip,
      // silently, since the annotator treats either absence as a capability the
      // browser does not have.
      // Both before annotate, so its card never mounts in the window between
      // loads and decides there is nothing to dictate with or read structure
      // from. Both are best-effort: a failure costs one chip, not the notes.
      async _loadAnnotate() {
        if (!window.Dictate) {
          try { await this._selfLoad('kits/dictate.js', () => !!window.Dictate); } catch (e) {}
        }
        if (!window.Peek) {
          try { await this._selfLoad('kits/peek.js', () => !!window.Peek); } catch (e) {}
        }
        await this._selfLoad('kits/annotate.js', () => !!window.Annotate);
      },
      // A #gz= sandbox is opaque, so notes taken through the take grid would pin
      // to the renderer shell rather than the page inside it. Worth saying
      // before the fact, which the Annotate entry's caveat does.
      //
      // An IN-DOCUMENT subject is the opposite case and must not be caught by
      // this: a file deck slide is rendered in this very document, so notes
      // land on the thing being described and the annotator is not blind at
      // all. `subjectFramed` is the distinction the flag actually wanted;
      // `viaToss` only ever stood in for it because until 2026-08-14 every
      // subject arrived inside a frame. The take grid's own `blind` local is
      // still the viaToss reading, which is right for the module caveat beside
      // it and wrong for this one, so the two are kept apart.
      get annBlind() { return !!(this.subjectFramed && !this.subjectReached); },

      _annKit() {
        const mine = window.Annotate;
        let framed = null;
        try {
          const w = window.__tossFrame && window.__tossFrame.contentWindow;
          if (w && w.Annotate) framed = w.Annotate;
        } catch (e) {}
        // An ENABLED kit wins: it is the one marking a document right now.
        for (const k of [mine, framed]) if (k && k.enabled) return k;
        // Otherwise the one holding NOTES. Dismissing the card turns the
        // annotator off without discarding the set, and in a toss the set is
        // in the frame; preferring the shell's empty instance there would make
        // the tab report zero notes over a page that has several.
        for (const k of [framed, mine]) if (k && k.items && k.items.length) return k;
        return mine || framed || null;
      },
      // The kit keeps its last subject after disable(), so the off state has to
      // be checked first: naming a document nobody is annotating reads as a
      // claim that they are.

      // Export this page + the data it read()s as one zip, via the export kit
      // (self-loaded on first use, like the console panel). Default is local-DATA
      // (code still loads from the CDN); the "Fully offline" toggle also bakes the
      // gh.load chain in (build.js) so the zip opens with no network.
      async exportPage(offline) {
        await this._ensureExporter();
        const t = this.takeTarget;
        const r = await window.exporter.page({ path: t.path, gh: t.gh, scripts: t.scripts,
                                               reads: t.reads, offline: !!offline });
        this.outMsg = 'Saved ' + r.filename +
          (r.offline ? ' (+' + r.codeFiles + ' code' + (r.reads.length ? ', +' + r.reads.length + ' data)' : ')')
                     : (r.reads.length ? ' (+' + r.reads.length + ' data)' : ' (no data read yet)'));
      },

      async _ensureExporter() {
        if (!window.exporter) await this._selfLoad('kits/export.js', () => !!window.exporter);
        if (!window.exporter) throw new Error('export kit unavailable (kits/export.js failed to load)');
      },

      // The paste-and-render output: one HTML string on the clipboard, with the
      // page's own code and its read() data inlined and the third-party CDN tags
      // left as they are. io.copy carries the iOS click-to-copy fallback, so this
      // works from one tap on a phone.
      async copyRenderCopy() {
        await this._ensureExporter();
        if (!window.io?.copy) await this._selfLoad('kits/io.js', () => !!window.io?.copy);
        if (!window.io?.copy) throw new Error('io kit unavailable (kits/io.js failed to load)');
        const t = this.takeTarget;
        const r = t.payload
          ? { html: t.payload, codeFiles: 0, reads: [], dropped: [], chainless: true,
              bytes: t.payload.length, cdnRefs: window.exporter.cdnRefs(t.payload) }
          : await window.exporter.renderCopy({ path: t.path, gh: t.gh, scripts: t.scripts, reads: t.reads });
        await window.io.copy(r.html);
        const size = window.Traffic.fmtBytes(r.bytes);
        // Say which of the two shapes came back. A page with no chain is not a
        // failed bundle, so it gets its own wording rather than "0 code".
        const notes = [];
        if (r.dropped.length) notes.push(r.dropped.length + ' read not serializable');
        // Say it at copy time. This is the difference between a paste that works
        // and one that half-renders on a private repo, and it is invisible in the
        // string itself.
        if (r.cdnRefs) notes.push(r.cdnRefs + ' runtime CDN ref' + (r.cdnRefs === 1 ? '' : 's') + ' left');
        // "Nothing to inline" used to be the whole story for a page with no
        // gh.load chain, and on app/index.html it was a 428K file whose one
        // import is ../dist/app.js: it renders nowhere else. Say so.
        if (r.relRefs) notes.push(r.relRefs + ' relative script ref' + (r.relRefs === 1 ? '' : 's') + ': will not render outside this repo');
        this.outMsg = (r.chainless
          ? 'Copied ' + size + (t.payload ? ' (the tossed payload as-is)'
                                          : ' (self-contained page, nothing to inline)')
          : 'Copied ' + size + ' (+' + r.codeFiles + ' code' +
            (r.reads.length ? ', +' + r.reads.length + ' data)' : ')'))
          + (notes.length ? ', ' + notes.join(', ') : '');
      },

      scrollConsole() {
        this.$nextTick(() => {
          const p = document.getElementById('__fab-console-panel');
          if (p) p.scrollTop = p.scrollHeight;
        });
      }
    };
  });
};
if (window.Alpine && window.Alpine.data) registerFab();
else document.addEventListener('alpine:init', registerFab);
