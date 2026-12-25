// fab.js: the launcher in the page's corner and the frame of its floor panel
// (Alpine.data('fab')). docs/fab.md is the account of what a reader sees.
//
// This file holds what a page needs before anyone touches the launcher: the
// disc, its colour and its badges, the gestures on it, which view it describes,
// the panel's standing footer, and the switching between the panel's tabs. The
// sidebar, the ring, the drop ears and each tab are files of their own, read the
// first time one is opened: the kits in FAB_KITS (lib/kits/fab-*.js), whose
// members join this component, and the components in FLOOR_PARTS
// (floor-*.js), which mount in the panel.

// The ?view= keys whose subject is one repo rather than the estate: the rows
// docs/app-routes.csv files under group=repo, held to that column by the same
// test. Read only where the shell itself is not on the window to ask.
const REPO_VIEWS = ['landing', 'pages', 'atlas', 'config', 'files', 'project'];

// Every element the launcher's own subtree activates by a tap. holdTouch
// cancels touchstart across that subtree to hold a drag inside a sheet-
// presented in-app browser, and a cancelled touchstart takes the compatibility
// click AND an anchor's navigation with it, so anything left out of this
// selector is a control that does nothing on a phone and says nothing about
// why. Named once here because two places have to agree about it: the guard,
// and the test that reads the template back.
const TAPPABLE = 'button, a';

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
// The declaration reader and the framed page's half, for node/test.
window.FabDropButtons = { cleanDropButtons, dropButtonsIn, wireDropButtonFrame, DROP_BUTTONS_ASK, DROP_BUTTONS, DROP_BUTTON };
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
  stage: `<span x-show="stagedCount" class="font-mono opacity-80 tabular-nums" x-text="stagedCount" data-fab-stage-count></span>`,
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
  { key: 'data',    label: 'Data',    icon: 'ph-database',         on: 'openData' },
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
// The Prompts tab holds three lists, one shown at a time (floorList): the
// owner's prompts, and the finds and questions that come from them. Finds and
// Questions were tabs of their own until 2026-12-24 (inquiry
// floor-tab-groups-ptuo4j); ?floor=finds and ?floor=questions still open them.
const FLOOR_LISTS = [
  { key: 'prompts',   label: 'Prompts',   icon: 'ph-chat-teardrop-text' },
  { key: 'finds',     label: 'Finds',     icon: 'ph-binoculars' },
  { key: 'questions', label: 'Questions', icon: 'ph-seal-question' },
];
const FLOOR_VIEWS = [
  { key: 'branches', label: 'Page', click: "openFloor('branches')", extra: '', attrs: ':data-title-tip="pageIdent.tip" data-fab-bottom-branches', face: FLOOR_PAGE_FACE },
  { key: 'new',      label: 'New',      click: "openFloor('new')",      extra: '',                   attrs: 'data-fab-bottom-new' },
  { key: 'search',   label: 'Files',    click: "openFloor('search')",   extra: '',                   attrs: 'data-fab-bottom-search data-fab-bottom-files' },
  { key: 'threads',  label: 'Threads',  click: "openFloor('threads')",  extra: '',                   attrs: 'data-fab-bottom-threads' },
  { key: 'matters',  label: 'Matters',  click: "openFloor('matters')",  extra: '',                   attrs: 'data-fab-bottom-matters' },
  { key: 'standing', label: 'Standing', click: "openFloor('standing')", extra: '',                   attrs: 'data-fab-bottom-standing' },
  { key: 'prompts',  label: 'Prompts',  click: "openFloor('prompts')",  extra: '',                   attrs: 'data-fab-bottom-prompts' },
  { key: 'stage',    label: 'Stage',    click: "openFloor('stage')",    extra: FLOOR_EXTRA.stage,    attrs: 'data-fab-bottom-stage' },
  { key: 'traffic',  label: 'Traffic',  click: "openFloor('traffic')",  extra: '',                   attrs: 'data-fab-bottom-traffic' },
];
// THE FLOOR TABS' ANATOMY (inquiry ui-anatomy-25hs9f): for each FLOOR_VIEWS
// tab, the template that draws it, the UI codebook Body pattern it is closest
// to (data/ui-units/codes.csv) and how it departs from that pattern, the
// methods that load its data, and its parts (the codebook's part names, plus
// `Frame` for what describes the whole list: its count line, filter strip or
// a card above it, which the codebook codes on the frame axis), each with the
// fields it shows. A field's binding is where its value comes `from`:
//   file      repo:path, and the JSON key path read in it (`key`)
//   endpoint  a GitHub API call, and what is read from its answer
//   browser   what the browser holds: the page in view, its store, its
//             ledgers, localStorage or IndexedDB
//   derived   computed from another value, named in `from`
// `models` says, for each list of rows the tab draws, what one row is, what
// identifies it (`key`), the sources that supply the rows (`base`) and those
// matched to them (`joined`, each with the value it is matched by), a source
// written as the `from` of a field here; `cache` and `note` are keyed by
// source. A source that no row draws on goes
// in `outside`, with what it is for. A browser source a model names is
// written localStorage:, sessionStorage:, indexedDB: or memory:, then its key.
// node/build/view-models.mjs puts them in docs/view-models.csv.
// A field's `note` says what the drawing should add; a file source that does
// not exist yet is allowed only with a note saying when it will.
// node/build/floor-anatomy.mjs derives docs/floor-anatomy.csv from this
// literal at commit, and the Map's Anatomy tab draws it. Keep it a plain
// literal (strings, arrays, objects) ending on the marked line.
// node/test/floor-anatomy.test.mjs fails when a tab here or in FLOOR_VIEWS
// lacks its pair, a source path does not exist, or a loader named here reads
// a path literal its tab does not declare: edit this beside the tab.
const FLOOR_ANATOMY = {
  traffic: {
    template: 'inline', pattern: 'list-detail',
    departs: 'Four dense diagnostic pills (Now, History, Live, Routes): Live carries list-detail for jobs and calls, Now pairs the rate counter with 1h callers, History pairs the 7-day lane and callers with stored logs and tripwires, and Routes lists navigation stops.',
    loaders: ['_floorTrafficLoad'],
    parts: [
      { part: 'Frame', fields: [
        { field: 'calls per bin (the lane)', kind: 'browser', from: 'localStorage:traffic:hours' },
      ] },
      { part: 'List', fields: [
        { field: 'warnings', kind: 'browser', from: 'localStorage:traffic:flags' },
        { field: 'account rate counter', kind: 'browser', from: 'localStorage:traffic:counter' },
        { field: 'callers', kind: 'browser', from: 'localStorage:traffic:hours', key: 'calls per caller in each hour' },
        { field: 'callers in the last hour', kind: 'browser', from: 'localStorage:traffic:quarters', key: 'calls per caller in each quarter hour' },
        { field: 'stored logs', kind: 'file', from: 'mehrlander/web-tools-private:logs/traffic-store/{from}--{to}-{browser}.json', note: 'written on a first store; absent on main until then' },
        { field: 'route history', kind: 'browser', from: 'localStorage:wt:navHistory' },
      ] },
      { part: 'Item', fields: [
        { field: 'jobs', kind: 'browser', from: 'memory:window.__jobs' },
        { field: 'armed timers', kind: 'browser', from: 'memory:window.__jobArmed' },
      ] },
      { part: 'Detail', fields: [
        { field: 'page load', kind: 'browser', from: 'memory:performance resource entries' },
        { field: 'slow frames', kind: 'browser', from: 'memory:window.BrowserPerf' },
        { field: 'calls of the picked job', kind: 'browser', from: 'memory:window.__traffic' },
      ] },
    ],
    models: [
      { list: 'now', label: 'Now',
        row: 'One file whose code called the GitHub API in the last hour.',
        key: 'the calling file',
        base: ['localStorage:traffic:quarters'],
      },
      { list: 'history', label: 'History',
        row: 'One file whose code called the GitHub API in the range chosen.',
        key: 'the calling file',
        base: ['localStorage:traffic:hours', 'localStorage:traffic:quarters'],
      },
      { list: 'stored', label: 'History, stored logs',
        row: 'One stored traffic log.',
        key: 'the file name',
        base: ['mehrlander/web-tools-private:logs/traffic-store/{from}--{to}-{browser}.json'],
      },
      { list: 'live', label: 'Live',
        row: 'One job, one armed timer, one view\'s calls made outside any job, or the page\'s own load, since this page loaded.',
        key: 'the job key, the timer key, the view, or load for the page\'s own load',
        base: ['memory:window.__jobs', 'memory:window.__jobArmed', 'memory:window.__traffic', 'memory:performance resource entries'],
      },
      { list: 'routes', label: 'Routes',
        row: 'One view or page opened in this browser.',
        key: 'the time and the address',
        base: ['localStorage:wt:navHistory'],
        joined: {
          'memory:window.__traffic': 'view',
        },
      },
      { list: 'browser', label: 'Browser',
        row: 'One slow frame of this page in the last five minutes.',
        key: 'the time and the duration',
        base: ['memory:window.BrowserPerf'],
      },
    ],
    outside: {
      'localStorage:traffic:counter': 'the rate figures above the callers',
      'localStorage:traffic:flags': 'the warnings above the callers',
    },
  },
}; // FLOOR_ANATOMY end
// THE LAUNCHER'S PARTS IN FILES OF THEIR OWN (inquiry
// large-files-split-pdi6ly). This file is the launcher at rest, the floor
// panel's frame and the switching between its tabs. Every other part is a kit:
// a file at `path` that registers window[ns], { seats(), members() }, and joins
// this component the first time something asks for it (_kitLoad). Its members
// become the launcher's own, so `this` is the launcher in every file, and its
// markup is drawn where its seat stands (FAB_SEAT). A page that never opens the
// sidebar or the panel reads none of them.
//   needs  the kits whose members this one reads, which load and join with it
//   doors  its methods another file calls first: the call loads the kit, then
//          reaches the method; at once when the file is already here
//   rests  its methods with nothing to do until it has joined
//   opens  the doors that answer a reader's own tap. One whose file could not
//          be read says so over the launcher (doorNote), since nothing opened
//          to say it in. What each puts up is named, so that one still waiting gives way to what
//          the reader opened after it (_door): 'floor', the panel; 'over', the
//          launcher's own; '', nothing, and it never gives way.
// A kit may also answer four calls, with the launcher as `this`: joined(), its
// members are the launcher's now; left(), the launcher is going;
// subjectChanged({ repo, ref, path }), the launcher describes another view,
// each true when that part of the address moved; and tokenChanged(), the
// saved token was set or cleared. A kit already in the window when the launcher
// is made joins then. node/test/fab-kits.test.mjs holds the table to the files.
const FAB_KITS = {
  drawer: { path: 'kits/fab-drawer.js', ns: 'FabDrawer', needs: ['refs', 'guide'],
    doors: ['ensurePicker'] },
  refs: { path: 'kits/fab-refs.js', ns: 'FabRefs', needs: ['inspect'],
    doors: ['goNewer', 'goTarget'] },
  guide: { path: 'kits/fab-guide.js', ns: 'FabGuide', needs: ['inspect', 'refs', 'take'],
    doors: [
      'openRender', 'openAbout', 'loadVersion', 'loadGuide',
    ],
    rests: ['renderPrBody', 'loadBranchPrs'] },
  take: { path: 'kits/fab-take.js', ns: 'FabTake', needs: ['guide'],
    doors: ['ensureBrief'] },
  inspect: { path: 'kits/fab-inspect.js', ns: 'FabInspect',
    doors: ['openInspect', 'detect'],
    rests: ['clearHighlight'] },
  traffic: { path: 'kits/fab-traffic.js', ns: 'FabTraffic', needs: ['inspect'],
    doors: ['refreshTraffic'] },
  data: { path: 'kits/fab-data.js', ns: 'FabData',
    doors: ['openData'] },
  text: { path: 'kits/fab-text.js', ns: 'FabText',
    doors: ['textScan'] },
  notes: { path: 'kits/fab-notes.js', ns: 'FabNotes', needs: ['inspect'],
    doors: [
      'loadNoteItems', 'noteSelection', 'openAnnotate', 'notesHeard', 'noteCopyAll',
    ],
    rests: [
      'noteViewportFit', 'noteProxyInput', 'noteSync', '_noteReselect', '_noteRepend', '_annSync',
    ],
    opens: { openNotes: 'floor', noteSelection: 'floor', openAnnotate: 'floor' } },
  probe: { path: 'kits/fab-probe.js', ns: 'FabProbe', needs: ['token'],
    doors: ['openProbe', 'probeOff'],
    opens: { openProbe: 'floor' } },
  peek: { path: 'kits/fab-peek.js', ns: 'FabPeek', needs: ['take'],
    doors: ['openPeek'],
    opens: { openPeek: 'floor' } },
  ring: { path: 'kits/fab-ring.js', ns: 'FabRing',
    doors: ['openRadial', 'startWalk'],
    rests: [
      'closeRadial', '_radialRecede', '_radialReturn', '_ringDrag', '_ringSave',
    ],
    opens: { openRadial: 'over', startWalk: 'over' } },
  drop: { path: 'kits/fab-drop.js', ns: 'FabDrop', needs: ['ring'],
    doors: [
      '_askDropButtons', 'readDropDir', 'openDropWheel', 'takeLinkDrop', 'receiveDrop', 'deliverDrop',
      'dropCardDo',
    ],
    rests: ['_dropButtonsHeard', 'dropLeave'],
    opens: { takeLinkDrop: '', receiveDrop: '' } },
  stage: { path: 'kits/fab-stage.js', ns: 'FabStage', needs: ['drop', 'links'],
    doors: ['showStaged', 'stageOpenView'],
    opens: { showStaged: '' } },
  token: { path: 'kits/fab-token.js', ns: 'FabToken',
    doors: ['openTokenCard'],
    opens: { openTokenCard: 'over' } },
  pad: { path: 'kits/fab-pad.js', ns: 'FabPad',
    doors: ['raisePad'],
    rests: ['lowerPad'],
    opens: { raisePad: 'over' } },
  dock: { path: 'kits/fab-dock.js', ns: 'FabDock',
    doors: ['_lookWatch'],
    rests: ['_endWalk', '_flipFrom'] },
  crash: { path: 'kits/fab-crash.js', ns: 'FabCrash',
    doors: ['_reportUnfinished'] },
  page: { path: 'kits/fab-page.js', ns: 'FabPage', needs: ['new', 'refs', 'links', 'inspect'],
    doors: ['loadFloorBranches'] },
  new: { path: 'kits/fab-new.js', ns: 'FabNew', needs: ['links', 'finds'],
    doors: [
      'loadPages', 'loadRecent', 'pushTipToggle', 'openRecentFile',
    ],
    rests: ['_floorAtApply'],
    opens: { pushTipToggle: 'over' } },
  search: { path: 'kits/fab-search.js', ns: 'FabSearch', needs: ['links'],
    doors: ['floorSearchOpen', 'floorSearchShown', 'floorFilesOpen'],
    opens: { floorSearchOpen: 'floor', floorFilesOpen: 'floor' } },
  links: { path: 'kits/fab-links.js', ns: 'FabLinks' },
  finds: { path: 'kits/fab-finds.js', ns: 'FabFinds', needs: ['links'],
    rests: ['findTipShut'] },
};
// The kit that draws each floor panel tab this file does not (FLOOR_PARTS has
// the rest).
const FLOOR_KIT = { branches: 'page', new: 'new', search: 'search', stage: 'stage', notes: 'notes', probe: 'probe' };
// Where a kit's markup goes: a marker its markup is drawn after, once (_seat).
// `when` is what it waits for besides the kit, a term ending in &&.
const FAB_SEAT = (name, when = '') => `<template data-fab-seat="${name}" x-effect="${when}_seat($el, '${name}')"></template>`;
// A floor panel tab's page waits for its own turn (floorDrawn), not only for its
// kit, which another tab can join for its methods.
const FLOOR_TURN = (tab) => `floorDrawn.${tab} &amp;&amp; `;
// A floor panel tab's page while its kit is on the way, or why it is not coming.
const FLOOR_KIT_WAIT = (tab) => `
                <div x-show="!kitIn.${FLOOR_KIT[tab]} &amp;&amp; (bottom === '${tab}' &amp;&amp; floorDrawn.${tab} || kitError.${FLOOR_KIT[tab]})" class="flex items-center gap-2 px-1 py-2 text-sm text-base-content/50" data-fab-floor-part-loading>
                  <span x-show="!kitError.${FLOOR_KIT[tab]}" class="loading loading-spinner loading-xs"></span>
                  <span x-text="kitError.${FLOOR_KIT[tab]} || 'Loading…'"></span>
                </div>`;
// A kit and every kit it needs, each once.
const kitsOf = (key, out = []) => {
  if (!out.includes(key)) { out.push(key); for (const k of FAB_KITS[key].needs || []) kitsOf(k, out); }
  return out;
};
const kitHere = (key) => !!window[FAB_KITS[key].ns]?.members;
// The kits' members laid over the launcher's object, getters kept as getters,
// and then their markup, which reads any of them. Through `live`, the reactive
// view of that object, whatever read a name before it was there reads it again.
const kitsLay = (own, keys, live) => {
  for (const key of keys) {
    for (const [name, d] of Object.entries(Object.getOwnPropertyDescriptors(window[FAB_KITS[key].ns].members()))) {
      if (live) live[name] = 'value' in d ? d.value : undefined;
      if (!live || !('value' in d)) Object.defineProperty(own, name, d);
    }
  }
  for (const key of keys) {
    Object.assign((live || own).kitSeats, window[FAB_KITS[key].ns].seats?.());
    (live || own).kitIn[key] = true;
  }
};
// `fn` once the next frame is painted, or at once in a page no one is looking at,
// which gets no frames.
const whenPainted = (fn) => { if (document.visibilityState === 'visible') requestAnimationFrame(() => setTimeout(fn)); else fn(); };
let WHEN = null;   // floorWhen's formatter
// `was` brought up to `now` in place, a list by position: only a value that
// differs is written, so only what reads it is drawn again.
const renew = (was, now) => {
  if (!was || !now || typeof was !== 'object' || typeof now !== 'object' || Array.isArray(was) !== Array.isArray(now) || window.Alpine.raw(was) === now) return now;
  if (Array.isArray(now) && was.length > now.length) was.length = now.length;
  for (const k of Object.keys(now)) { const v = renew(was[k], now[k]); if (window.Alpine.raw(v) !== window.Alpine.raw(was[k])) was[k] = v; }
  return was;
};
// `fn` when the browser has nothing else to do, or a moment later where it
// cannot say (Safari has no requestIdleCallback).
const whenIdle = (fn) => { if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(fn); else setTimeout(fn, 200); };
// What stands in for a kit's methods until it joins (doors and rests).
const kitStubs = () => Object.fromEntries(Object.entries(FAB_KITS).flatMap(([key, k]) => [
  ...(k.doors || []).map(name => [name, function (...args) { return this._door(key, name, args); }]),
  ...(k.rests || []).map(name => [name, () => {}]),
]));

// THE FLOOR TABS IN FILES OF THEIR OWN (Code program, 2026-12-16; the
// owner's go-ahead: "Go ahead"). A tab named here keeps its markup, state
// and methods in `file`, an Alpine component (`data`) that registers itself
// and sets window.__floorParts[key]. The panel keeps the tab's page box on
// the track (FLOOR_PART_PAGE) and, the first time that page is drawn
// (_floorDraw), loads the file (_floorPartLoad) and mounts the component in
// the box by x-if, its markup (the component's `template`) seated by x-html,
// which walks what it seats where an init() that sets innerHTML in an x-if clone is not. The
// component's methods run in the panel's scope, which Alpine merges in, and
// a component that the panel's ring and spinner serve hands them a handle
// (floorPartHandle): `refresh(auto)` for a tap of the ring or the clock's
// tick, `busy()` for the spinner, and, on the Prompts tab's page, `note()` for
// what the switch's row says of the rows: their age while they are not known to
// be current, and why a read of them failed. The app's pre-build carries each file,
// since its path is a literal here; it still runs only on first show.
// `needs` names the kit (FAB_KITS) whose members the tab calls. A component
// reads as its tab comes into view on the track; `load` is that same read,
// which FLOOR_PART_BODY calls when the tab shows in the dock.
const FLOOR_PARTS = {
  finds: { file: 'alpineComponents/floor-finds.js', data: 'floorFindsTab', needs: 'finds', load: 'loadFloorFinds' },
  threads: { file: 'alpineComponents/floor-threads.js', data: 'floorThreadsTab', needs: 'links', load: 'loadFloorThreads' },
  matters: { file: 'alpineComponents/floor-matters.js', data: 'floorMattersTab', needs: 'links', load: 'loadMatters' },
  questions: { file: 'alpineComponents/floor-questions.js', data: 'floorQuestionsTab', needs: 'finds', load: 'loadFloorQuestions' },
  prompts: { file: 'alpineComponents/floor-prompts.js', data: 'floorPromptsTab', needs: 'finds', load: 'loadFloorPrompts' },
  standing: { file: 'alpineComponents/floor-standing.js', data: 'floorStandingTab', needs: 'new', load: 'loadStanding' },
};
// The page box for a FLOOR_PARTS tab: its slide on the track, a line while
// its file loads, and the component once it has.
const FLOOR_PART_BODY = (key) => `
                <div x-show="!floorPartReady.${key} &amp;&amp; (floorShown === '${key}' || floorPartError.${key})" class="flex items-center gap-2 px-1 py-2 text-sm text-base-content/50" data-fab-floor-part-loading>
                  <span x-show="!floorPartError.${key}" class="loading loading-spinner loading-xs"></span>
                  <span x-text="floorPartError.${key} || 'Loading…'"></span>
                </div>
                <template x-if="floorPartReady.${key}"><div class="contents" x-data="${FLOOR_PARTS[key].data}" data-fab-floor-part="${key}"
                  x-init="floorDocked === '${key}' &amp;&amp; ${FLOOR_PARTS[key].load}(); $watch('floorDocked', v => v === '${key}' &amp;&amp; ${FLOOR_PARTS[key].load}())"><div class="contents" x-html="template"></div></div></template>`;
const FLOOR_PART_PAGE = (key, cls, attrs = '', tail = '') => `
              <div :aria-hidden="bottom === '${key}' ? 'false' : 'true'" data-fab-floor-page="${key}" data-slide
                   class="${cls}" ${attrs}>${FLOOR_PART_BODY(key)}${tail}
              </div>`;
// The Prompts tab's page: the switch, then each FLOOR_LISTS list in a scroller
// of its own, so a list keeps its place while another shows.
const FLOOR_LISTS_PAGE = (tails = {}) => `
              <div :aria-hidden="bottom === 'prompts' ? 'false' : 'true'" data-fab-floor-page="prompts" data-slide
                   class="w-full shrink-0 h-full snap-start snap-always overflow-hidden flex flex-col">
                <div class="flex flex-none flex-wrap items-center gap-x-2 px-2 pt-1.5 pb-1">
                  <div class="flex flex-none items-center gap-1" role="tablist" aria-label="Prompts, finds or questions" data-at="floor-lists">${FLOOR_LISTS.map(l => `
                  <button type="button" role="tab" class="btn btn-xs h-7 min-h-7 gap-1 px-2" :class="floorList === '${l.key}' ? 'btn-neutral' : 'btn-ghost'"
                          :aria-selected="floorList === '${l.key}'" @click="openFloor('${l.key}')" data-fab-floor-list-pick="${l.key}"><i class="ph ${l.icon} text-sm"></i>${l.label}</button>`).join('')}
                  </div>
                  <span x-show="floorNote" x-text="floorNote" class="ml-auto min-w-0 px-1 text-xs text-base-content/50" data-fab-floor-note></span>
                </div>${FLOOR_LISTS.map(l => `
                <div x-show="floorList === '${l.key}'" role="tabpanel" aria-label="${l.label}" data-fab-${l.key} data-fab-floor-list="${l.key}"
                     class="@container min-h-0 grow overflow-y-auto overscroll-y-contain px-2 pb-2">${FLOOR_PART_BODY(l.key)}${tails[l.key] || ''}
                </div>`).join('')}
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
  homes: FLOOR_HOMES, homeOf: floorHomeOf, pageIdent: floorPageIdent,
  floorTools: FLOOR_TOOLS.map(({ key, label, icon }) => ({ key, label, icon })),
  kits: Object.values(FAB_KITS).map(k => k.path), seat: FAB_SEAT, footBtn: () => FOOT_BTN,
};
const FLOOR_BTN = "relative shrink-0 size-5 pointer-coarse:size-6 grid place-items-center rounded-full cursor-pointer text-blue-100 hover:bg-blue-50/15 hover:text-blue-50 disabled:opacity-40 disabled:cursor-default before:absolute before:-inset-px pointer-coarse:before:-inset-2.5 before:content-['']";
// A verb on the light footer: FLOOR_BTN's shape in the footer's colors.
const FOOT_BTN = "relative shrink-0 size-4 pointer-coarse:size-5 grid place-items-center rounded-full cursor-pointer text-base-content/60 hover:bg-base-content/10 hover:text-base-content disabled:opacity-40 disabled:cursor-default before:absolute before:-inset-0.5 pointer-coarse:before:-inset-3 before:content-['']";

// Registered at once when Alpine is already running (gh-boot loads this file
// after a page's own chain since 2026-09-02, so Alpine may have started), and
// on alpine:init otherwise. A component registered late is fine: gh-boot
// mounts the launcher with initTree after the registration lands.
const registerFab = function() {
  const WARM_TIMERS = new WeakMap();
  Alpine.data('fab', function() {
    // The kits that have joined this launcher, those told so, the loads under
    // way, and what moved under the open sidebar while some were still out
    // (FAB_KITS). A move made while it is closed owes them nothing: opening it
    // reads the view it is on. `turns`, the last opening asked for in each place
    // (FAB_KITS, `opens`), `parts`, the FLOOR_PARTS files being read, and `gone`,
    // this launcher has been taken down.
    const joined = new Set(), told = new Set(), asks = new Map(), turns = {}, parts = new Set();
    let missed = null, gone = false, noteT = 0;
    const own = {
      ...kitStubs(),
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
          ${FAB_SEAT('ears')}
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
               @keydown.shift.f10.prevent="onContextMenu()" @keydown.context-menu.prevent="onContextMenu()"
               @keydown.escape="closeRadial(); walkChoice = false"
               :aria-expanded="radial ? 'true' : 'false'"
               class="relative size-14 rounded-2xl border-[1.5px] flex items-center justify-center cursor-grab active:cursor-grabbing outline-none transition-all select-none [-webkit-touch-callout:none]"
               :class="(tuckAim ? 'scale-[0.78] opacity-60 duration-150 '
                        : padAim ? 'scale-110 duration-150 '
                        : (down && !dragged && !lpFired) ? 'scale-[0.92] duration-700 ease-out ' : 'duration-300 ')
                 + (offRef
                 ? (open ? 'bg-[color-mix(in_oklab,var(--color-warning)_30%,var(--color-base-100))] border-warning/70' : 'bg-[color-mix(in_oklab,var(--color-warning)_22%,var(--color-base-100))] border-warning/90 hover:bg-[color-mix(in_oklab,var(--color-warning)_30%,var(--color-base-100))] hover:border-warning')
                 : (open ? 'bg-[color-mix(in_oklab,var(--color-primary)_30%,var(--color-base-100))] border-primary/50' : 'bg-[color-mix(in_oklab,var(--color-primary)_10%,var(--color-base-100))] border-primary/35 hover:bg-[color-mix(in_oklab,var(--color-primary)_20%,var(--color-base-100))] hover:border-primary/50'))
                 + (linkDrop ? ' ring-4 ring-offset-2 ring-offset-[var(--color-base-100)] ring-[var(--color-info)]' + (linkOver ? ' scale-110' : ' animate-pulse')
                   : selOffer ? (offRef ? ' ring-2 ring-offset-2 ring-offset-[var(--color-base-100)] ring-[var(--color-warning)]'
                                       : ' ring-2 ring-offset-2 ring-offset-[var(--color-base-100)] ring-[var(--color-primary)]') : '')
                 + (tuckNow && !stow ? ' !hidden' : '')
                 + (docked ? ' !size-10 !border-transparent !bg-transparent' : '')">
            <!-- THE PRESS CUE: a ring that closes onto the disc while a press
                 is held still, landing as the long press fires and the ring of
                 circles opens. Its delay and duration sum to LONG_PRESS (750ms,
                 held together by node/test/fab-radial.test.mjs), and the delay
                 keeps an ordinary tap from showing it at all. A transition,
                 not a timer: nothing runs while the launcher is idle. -->
            <span aria-hidden="true" data-fab-press-cue
                  class="pointer-events-none absolute -inset-1.5 rounded-[20px] border-2 border-primary ease-linear motion-reduce:transition-none"
                  :class="lpCue ? 'opacity-100 scale-100 transition-[opacity,transform] duration-[550ms] delay-[200ms]' : 'opacity-0 scale-[1.4] transition-opacity duration-100'"></span>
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
            <span class="sr-only" aria-hidden="true" data-fab-newer-tick
                  x-init="everyTick($el, 5000, () => _newerTickRun())"></span>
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

          <p x-show="doorNote" x-cloak x-text="doorNote" role="status" data-fab-door-note
             class="pointer-events-none absolute bottom-full mb-2 w-56 rounded-box border border-warning bg-base-100 px-2 py-1 text-sm text-base-content shadow-lg"
             :class="menuLeft ? 'left-0' : 'right-0'"></p>
          ${FAB_SEAT('ring')}
          ${FAB_SEAT('token')}
          ${FAB_SEAT('walks')}
          ${FAB_SEAT('pad')}
        </div>

        ${FAB_SEAT('ghost')}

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
        ${FAB_SEAT('push')}
        <!-- THE DRAG WASH: while a link drag is in flight the page under the
             launcher goes a little pale, so the FAB, its ears and the floor
             panel, which stand above the wash, read against a busy page.
             It takes no events. The owner, 2026-12-17: "the page could go
             just a little pale when you hover and that would help the FAB
             and accompanying buttons stand out a little on a busy page". -->
        <div data-fab-drag-wash aria-hidden="true" :data-state="linkDrop ? 'on' : null"
             class="fixed inset-0 z-[2147482800] pointer-events-none bg-base-100/40 transition-opacity duration-150 motion-reduce:transition-none"
             :class="linkDrop ? 'opacity-100' : 'opacity-0'"></div>
        <div class="fixed inset-0 z-[2147482850] overflow-hidden pointer-events-none" data-fab-bottom-viewport
             :style="noteViewport ? { top: noteViewport.top + 'px', height: noteViewport.height + 'px', bottom: 'auto' } : {}">
        <!-- THE FLOOR PANEL IS A DROP TARGET while a link drag is in flight,
             open or shut, and it is Stage: a link let go on it stages, even a
             Web Tools link (data-fab-drop 'stage'; the app's fabDropChoice,
             and _recvChoice off the app). The disc keeps 'info', the
             reception card. Until 2026-12-17 the floor panel opened the
             reception card too (inquiries/drop-reception-ty6mwn.md, question
             6 (B)); the owner, 2026-12-17: "that is what we call 'Stage',
             right?"

             OPEN, the whole panel is the target, and its drop face says so:
             an info border round the panel's body (between the header and
             the footer, which it leaves uncovered), a tint, and a label at
             its centre of what a drop does. Available, the border is dashed,
             the tint faint and the label outlined; with the pointer over the
             panel (floorOver) the border turns solid, the tint deepens and
             the label fills. The face is drawn over the panel's own
             contents, since an inset ring on the panel itself is painted
             under its children and showed only at the sides. The label reads
             "Stage". A page zone inside the panel that takes the drag
             (linkQuiet) keeps it, and the label stands down.

             SHUT, the panel rises for the drag (floorRise) when the pointer
             reaches the window's bottom zone: the standing footer, or, where
             no footer stands, the invisible rise strip below, as tall as the
             footer. Risen, it is the open panel's target with the same face
             and drop, over an empty body; the reader's saved state and tab
             (bottom, bottomLast) are untouched. It goes down again 400 ms
             after the pointer leaves it (floorSink), or as the drag ends
             anywhere else; a drop in it holds it up until the Stage page
             opens on what staged (floorRelease). The owner, 2026-12-17: "the
             floor panel itself comes up when you drag over, so that we don't
             need the extra box above it when it's closed". Until 2026-12-17
             a floor box, a band above the footer, stood in for the shut
             panel. -->
        <div x-show="linkDrop &amp;&amp; !bottom &amp;&amp; !floorRise &amp;&amp; !footerOn" x-cloak data-fab-floor-rise
             :data-fab-drop="linkDrop ? 'stage' : null" aria-hidden="true"
             @dragenter="if (linkDrop) { $event.preventDefault(); riseFloor() }"
             @dragover="if (linkDrop) { $event.preventDefault(); riseFloor() }"
             @drop="floorCaught()"
             class="pointer-events-auto absolute inset-x-0 bottom-0 h-6.5 pointer-coarse:h-7.5"></div>
        <div data-fab-bottom :aria-hidden="bottom || footerOn || floorRise ? 'false' : 'true'" aria-label="Floor panel"
             :data-fab-standing-footer="!bottom &amp;&amp; footerOn ? '' : null"
             :data-fab-risen="floorRise ? '' : null"
             :data-fab-drop="linkDrop &amp;&amp; (bottom || floorRise || footerOn) ? 'stage' : null"
             @dragenter="if (linkDrop) { $event.preventDefault(); riseFloor(); floorOver = true }"
             @dragover="if (linkDrop) { $event.preventDefault(); riseFloor(); floorOver = true }"
             @dragleave="if (!$el.contains($event.relatedTarget)) { floorOver = false; floorSink() }"
             @drop="floorCaught()"
             class="absolute left-0 flex flex-col bg-base-100 transition-transform duration-200 ease-out motion-reduce:transition-none"
             :style="{ height: bottomPct + '%' }"
             :class="'bottom-0 right-0'
                     + (bottom || floorRise ? ' translate-y-0 pointer-events-auto shadow-[0_-4px_16px_rgb(0_0_0/0.18)]'
                        : footerOn ? ' ${FOOTER_LIFT} pointer-events-auto' : ' translate-y-full')">
          <div x-show="linkDrop &amp;&amp; (bottom || floorRise)" x-cloak data-fab-floor-face :data-state="floorOver ? 'over' : 'lit'"
               class="pointer-events-none absolute inset-x-0 z-20 border-4 flex items-center justify-center p-3 bottom-[calc(1.25rem+1px+env(safe-area-inset-bottom))] pointer-coarse:bottom-[calc(1.5rem+1px+env(safe-area-inset-bottom))]"
               :class="(!bottom &amp;&amp; footerOn ? 'top-6.5 pointer-coarse:top-7.5 ' : 'top-5.5 pointer-coarse:top-6.5 ')
                       + (floorOver ? 'border-solid border-info bg-info/20' : 'border-dashed border-info bg-info/5')">
            <div x-show="!linkQuiet" class="flex items-center gap-2 rounded-2xl border-2 border-info px-4 py-3 text-sm font-medium shadow-lg"
                 :class="floorOver ? 'bg-info text-info-content scale-105 shadow-[0_0_24px_var(--color-info)]' : 'bg-base-100 text-base-content'">
              <i class="ph ph-tray-arrow-down text-2xl" :class="floorOver ? '' : 'text-info'"></i>
              <span>Stage</span>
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
          <div x-init="floorDragAt($el)" data-fab-bottom-head @pointerenter="floorPrebuild()" @focusin="floorPrebuild()" @pointerdown="floorPress($event)"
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
                 is put away. The tick is a keyframe-less Web Animation on an
                 invisible element that exists only while the panel is up
                 (everyTick), not a JavaScript timer: an interval held every
                 jsdom test file open that left the panel up. Below 640px the
                 push age drops out. -->
            <template x-if="clockOn">
              <span class="sr-only" aria-hidden="true" data-fab-clock-tick
                    x-init="everyTick($el, 1000, () => clockTick())"></span>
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
              ${FAB_SEAT('probeNote')}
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
              <div :aria-hidden="bottom === 'branches' ? 'false' : 'true'" data-fab-floor-page="branches" data-slide class="@container w-full shrink-0 h-full snap-start snap-always overflow-y-auto overscroll-y-contain p-2" data-fab-floor-branches>${FLOOR_KIT_WAIT('branches')}
                ${FAB_SEAT('page', FLOOR_TURN('branches'))}
              </div>
              <div :aria-hidden="bottom === 'new' ? 'false' : 'true'" data-fab-floor-page="new" data-slide class="@container w-full shrink-0 h-full snap-start snap-always overflow-y-auto overscroll-y-contain p-2" data-fab-pages>${FLOOR_KIT_WAIT('new')}
                ${FAB_SEAT('new', FLOOR_TURN('new'))}
              </div>
              <div :aria-hidden="bottom === 'search' ? 'false' : 'true'" data-fab-floor-page="search" data-slide class="@container w-full shrink-0 h-full snap-start snap-always flex flex-col min-h-0 overflow-hidden" data-fab-search>${FLOOR_KIT_WAIT('search')}
                ${FAB_SEAT('search', FLOOR_TURN('search'))}
              </div>
              <!-- THE THREADS TAB: floor-threads.js (FLOOR_PARTS). -->
              ${FLOOR_PART_PAGE('threads', '@container w-full shrink-0 h-full snap-start snap-always overflow-y-auto overscroll-y-contain p-2', 'data-fab-threads')}
              <!-- THE MATTERS TAB: floor-matters.js (FLOOR_PARTS). The page
                   itself does not scroll: its head stays put and the list
                   scrolls inside the rest of the page at any height. -->
              ${FLOOR_PART_PAGE('matters', '@container w-full shrink-0 h-full snap-start snap-always overflow-hidden flex flex-col gap-1 p-2', 'data-fab-matters')}
              <!-- THE STANDING TAB: floor-standing.js (FLOOR_PARTS). -->
              ${FLOOR_PART_PAGE('standing', '@container w-full shrink-0 h-full snap-start snap-always overflow-y-auto overscroll-y-contain p-2', 'data-fab-standing')}
              <!-- THE PROMPTS TAB: floor-prompts.js, floor-finds.js and
                   floor-questions.js (FLOOR_PARTS), one shown at a time. -->
              ${FLOOR_LISTS_PAGE({ finds: '\n                ' + FAB_SEAT('findTip') })}
              <div :aria-hidden="bottom === 'stage' ? 'false' : 'true'" data-fab-floor-page="stage" data-slide class="@container w-full shrink-0 h-full snap-start snap-always overflow-y-auto overscroll-y-contain p-2 pb-20" data-fab-stage>${FLOOR_KIT_WAIT('stage')}
                ${FAB_SEAT('stage', FLOOR_TURN('stage'))}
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
                <div x-show="(bottom === 'traffic' || floorDocked === 'traffic') &amp;&amp; floorDrawn.traffic &amp;&amp; !floorTrafficReady" class="flex items-center gap-2 px-1 py-2 text-sm text-base-content/50" data-fab-floor-traffic-loading>
                  <span x-show="!floorTrafficError" class="loading loading-spinner loading-xs"></span>
                  <span x-text="floorTrafficError || 'Loading…'"></span>
                </div>
                <template x-if="(bottom === 'traffic' || floorDocked === 'traffic') &amp;&amp; floorTrafficReady">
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
          ${FAB_SEAT('notes')}
          <!-- THE FOOTER, since 2026-12-08 (the owner): the tools as icon
               buttons, along the panel's bottom edge for as long as the panel
               is open, the one showing marked as a pill is, and on the right
               the verbs of the tool showing. It replaced the gear and the
               subheader it opened, so Peek is always offered: its button
               starts Peek when none runs, and shows it when one does. It sits
               over the iPhone's home indicator, so it pads by the safe area. -->
          <div data-fab-floor-footer role="tablist" aria-label="Floor panel tools"
               class="relative z-10 mt-auto shrink-0 box-content h-5 pointer-coarse:h-6 pb-[env(safe-area-inset-bottom)] flex items-center gap-1 pl-2 pr-0.5 bg-base-200 text-base-content border-t border-base-300 select-none">
            ${FLOOR_TOOLS.map(t => FLOOR_TOOL(t.key, t.icon, t.label, t.click, t.extra, t.attrs)).join('')}
            <div class="ml-auto flex items-center gap-0.5 pointer-coarse:gap-2">
            ${FAB_SEAT('probeHold')}
            ${FAB_SEAT('bridge')}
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
          <!-- Built on the FIRST OPEN, not at mount: the launcher is on every
               page, the drawer on few of them, and its body is a file of its
               own (kits/fab-drawer.js), loaded then. -->
          <div x-show="opened &amp;&amp; !kitIn.drawer" x-cloak data-fab-drawer-wait
               class="flex-1 min-h-0 bg-base-100 border-l border-base-300 shadow-2xl pointer-events-auto p-3 text-sm text-base-content/50" x-text="kitError.drawer || 'Loading…'"></div>
          ${FAB_SEAT('sidebar', 'opened &amp;&amp; ')}

          </div>
        </div>`,

      x: 0, y: 0, sx: 0, sy: 0,
      down: false, dragged: false,
      dockBridgeUrl: '',
      // A link drag is in flight in the app (linkDrop), and over the launcher
      // or its drop wheel (linkOver, the wheel open). See the
      // 'web-tools:link-drag' listener in init. linkQuiet: a page zone or a
      // field under the pointer takes the drag, so the hint stands down.
      // dropAim: the wheel's target under the pointer ('go', 'open'), or
      // ''.
      linkDrop: false, linkOver: false, linkQuiet: false, dropAim: '',
      // floorOver: the pointer is over the floor panel, open or risen, so its
      // drop face shows its stronger state.
      floorOver: false,
      // floorRise: the shut panel is up for a link drag (the markup's "THE
      // FLOOR PANEL IS A DROP TARGET" says when). It is not `bottom`, so the
      // reader's saved state and tab stay as they were. _floorCaught: a link
      // was let go in the risen panel, which stays up for what it staged.
      floorRise: false, _floorRiseT: 0, _floorCaught: false,
      riseFloor() {
        clearTimeout(this._floorRiseT);
        if (this.bottom || this.floorRise) return;
        this._bottomRead();
        this.floorRise = true;
      },
      // Down again after the pointer has been off the risen panel for 400 ms
      // (a drag that comes back in time keeps it up), or `ms` after the drag
      // ends, unless a drop in it is held.
      floorSink(ms = 400) {
        clearTimeout(this._floorRiseT);
        if (!this.floorRise || this._floorCaught) return;
        this._floorRiseT = setTimeout(() => { if (!this.floorOver || !this.linkDrop) this.floorRise = false; }, ms);
      },
      // A drop in the risen panel: held up until the Stage page opens on what
      // staged (openFloor sets bottom, and the watch releases), the app says
      // it is done (floorRelease), or 4 s pass.
      floorCaught() {
        if (!this.floorRise) return;
        clearTimeout(this._floorRiseT);
        this._floorCaught = true;
        this._floorRiseT = setTimeout(() => this.floorRelease(), 4000);
      },
      floorRelease() {
        clearTimeout(this._floorRiseT);
        this._floorCaught = false;
        this.floorRise = false;
      },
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
      // Centred, up to six ears (two built-ins and four a page declared) keep
      // that step and radius and wrap down around the disc; at a corner the
      // arc stays within a quarter turn, so more ears narrow the step and
      // push the radius out (dropSpread). The app keeps its dock pads clear
      // of the wheel's keep (dropKeep).
      DROP_R: 104, DROP_HALF: 40, DROP_STEP: 56, DROP_CHORD: 96,
      get dropSpread() {
        const n = 2 + this.dropExtras.length;
        const step = Math.min(this.DROP_STEP, this.dropCentred ? 360 / n : 90 / (n - 1));
        return { step, r: Math.max(this.DROP_R, Math.ceil(this.DROP_CHORD / 2 / Math.sin(step * Math.PI / 360))) };
      },
      // Which way the ears open, as a sign per axis: into the page, away
      // from the nearer edge on each axis. Set at the drag's start.
      dropDir: { x: -1, y: -1 },
      // The buttons pages declared at the drag's start (the declaration
      // shape is at DROP_BUTTONS_ASK, near the top of this file).
      dropExtras: [],
      dropCard: null,
      closeDropWheel() { this.linkOver = false; this.dropAim = ''; },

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
          // Stopped here, so the panel's own @drop never hears it.
          if (e.target?.closest?.('[data-fab-bottom], [data-fab-floor-rise]')) this.floorCaught();
          e.stopPropagation();
          let uri = '', text = '';
          try { uri = (window.LinkRoute?.firstUri || ((l) => String(l || '').split(/\r?\n/).map(x => x.trim()).find(x => x && !x.startsWith('#')) || ''))(e.dataTransfer.getData('text/uri-list')); } catch (err) {}
          try { text = e.dataTransfer.getData('text/plain') || ''; } catch (err) {}
          this.takeLinkDrop({ uri, text: text || uri }, how);
        }, on);
      },
      // The app's fabDropChoice: which target a link fell on, or null. The
      // floor panel, open or risen, and the rise strip under a shut one are
      // targets too (data-fab-drop 'stage' while lit), though they sit
      // outside the launcher's wrapper. Off the app a link dropped on the
      // page itself (null here) stays the browser's: staging would leave
      // this page for the app's #take=, which is no gentler than what the
      // browser does with it.
      _recvChoice(t) {
        if (!this._recvOnFab(t) && !(t?.closest?.('[data-fab-bottom], [data-fab-floor-rise]') && this.$root.contains(t))) return null;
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
      // How far the launcher's home stands above the window's foot: while the
      // floor panel is open, the panel's height, so the disc rests HOME px
      // above the panel's header, beside the drawer, which stops at the same
      // edge (--fab-floor), and never over a floor tab's rows (2026-12-18,
      // web-tools#2283: the disc covered the age and actions of whichever
      // row scrolled under it, in every tab); while it is closed,
      // footerLift.
      get launchLift() {
        if (!this.bottom) return this.footerLift;
        const h = typeof window !== 'undefined' ? window.innerHeight || 0 : 0;
        return Math.round(h * this.bottomPct / 100);
      },
      // The --fab-bottom a page framed by this renderer sets for its own
      // launcher (toss-render.html, announceMark), '' for none: the disc rests
      // on it, and on the footer under it, while the floor panel is closed.
      subjectFoot: '',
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
      // The New page's body, for a host outside this component: its seat, which
      // draws the list (PAGES_BODY, kits/fab-new.js) once the kit has joined.
      pagesBody: FAB_SEAT('new'),
      // How many rows a list of the panel shows, and how many more a tap of its
      // "Show more" adds; and the find an address names (&floor.find=), which
      // the Finds list marks once its list holds it. A list builds only the rows
      // it shows (node/test/fab-floor-lists.test.mjs).
      FLOOR_FINDS: 20, _floorFind: '',
      // A LIST OF TALL ROWS IS DRAWN FROM THE TOP, a few rows a frame, so it
      // never holds the page: `floorReach`, by tab, is how far each has come,
      // and _floorReachTo takes it on to `n`. The first step fills the panel at
      // its default height.
      FLOOR_STEP: 8, floorReach: { new: 0, finds: 0, matters: 0 },
      _painted() { return new Promise(whenPainted); },
      _floorReachTo(tab, n) {
        if (this.floorReach[tab] >= n) return;
        this.floorReach[tab] += this.FLOOR_STEP;
        whenPainted(() => this._floorReachTo(tab, n));
      },
      // A list's rows drawn again: `next`, in the row objects of `was` with the
      // same id, so a mark that has arrived is drawn and the rest is left alone.
      _floorRenew(was, next) {
        const held = new Map(was.map(r => [r.id, r]));
        return next.map(r => renew(held.get(r.id), r));
      },
      // A row's date and time, by the one formatter: making one costs far more
      // than using it.
      floorWhen(at) { return at ? (WHEN ||= new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })).format(at) : ''; },
      // The Traffic page: whether the Traffic view and its kits are loaded
      // (_floorTrafficLoad), and what to say when they could not be.
      floorTrafficReady: false, floorTrafficError: '',
      // The find panel-tip (FIND_TIP): { id, kind, pinned, x, y, w, mh } while
      // open, `kind` the hit kind of the mark that opened it ('' from the cue);
      // findHitState, a pull request's or an inquiry's state by its URL, read
      // once a panel lists it (null while reading or when it cannot be read).
      findTip: null, findTipClose: '', _findTimer: null, _findTipWired: false, findHitState: {},
      // The panel header's clock: a timestamp a one-second tick moves while
      // the panel is up, which every clock reading below derives from.
      clockNow: Date.now(),
      // Local midnight of clockNow's day. It changes once a day, so what
      // sorts by day (the New list's bands) does not re-run on each tick.
      clockDay: new Date().setHours(0, 0, 0, 0),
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
      consoleLogs: [],
      // How many the drawer keeps, and the ceiling the take already assumed.
      CONSOLE_CAP: 300,
      consoleDropped: 0,

      frameRef: 'main',
      defaultBranch: 'main',
      // The frame stack this document sits at the top of, outermost first, and
      // which of its layers the drawer is describing. Derived, never
      // remembered: see readLayers.
      layers: [], layerIndex: 0, _layerPick: null,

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
      compareRef: '', compareOff: false,
      subjectReads: [], subjectReached: false, payloadHtml: '',
      shellRepo: '', shellPath: '', shellRef: 'main',
      outBusy: false, outMsg: '', outError: '',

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
        this.$root.setAttribute('data-web-tools-fab', '');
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
            this._kitLoad('drawer');
            this.ensurePicker();
            this._requestBridgeRegistration();
            if (this.activeTab === 'render') this.openAbout();
            else {
              if (this.activeTab === 'inspect') this.openInspect();
              // The Notes pill counts this page's notes on any tab.
              if (!this.noteLoaded) this.loadNoteItems();
            }
          }
        });
        this.$watch('floorSettled', (tab) => { if (tab) this._floorNear(tab); });
        this.$watch('bottom', (now, was) => { if (now) this.floorRelease(); this._bottomChanged(now, was); if (!now !== !was) this._liftDocks(!!now || this.footerOn); });
        // THE PANEL'S BODY IS BUILT WHEN THE READER REACHES FOR IT: on the
        // first open, or once the pointer or focus enters the footer strip
        // (floorPrebuild), which gives a tap the head start an idle build
        // gave it. Until then the closed panel holds no body, so a page whose
        // panel is never opened runs none of its bindings. Built at idle on
        // every app page instead (to 2026-12-22), the closed body held 2,343
        // elements and 3,907 Alpine directives, and its New list re-rendered
        // on each tick of the clock (inquiry app-loading-gs1bxg). Once built
        // the body stays, so its tabs keep their state and their reads.
        // At idle, where the standing footer shows, the body's classes are
        // still primed for a page that compiles Tailwind in the browser.
        const warm = () => {
          if (this.$root) WARM_TIMERS.delete(this.$root);
          if (!this.footerOn) return;
          this.$nextTick(() => this._primeClasses());
        };
        if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(warm, { timeout: 4000 });
        else if (typeof navigator !== 'undefined' && !/jsdom/i.test(navigator.userAgent)) {
          const root = this.$root;
          if (root) WARM_TIMERS.set(root, setTimeout(warm, 2000));
        }
        if (this.bottom) this._liftDocks(true);
        this._lookStartListener = () => { if (this.bottom || this.footerOn) this._liftDocks(true); };
        window.addEventListener('look:start', this._lookStartListener);
        this._bridgeUrlListener = () => this._syncBridgeUrl();
        window.addEventListener('wt:bridge-registration', this._bridgeUrlListener);
        if (typeof MutationObserver === 'function') {
          this._bridgeUrlObs = new MutationObserver(() => this._syncBridgeUrl());
          this._bridgeUrlObs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-wt-bridge-registered-url'] });
        }
        this._requestBridgeRegistration();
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
          if (!this.linkDrop) { this.closeDropWheel(); this.dropShift = null; this.floorOver = false; this.floorSink(120); }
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
          this._kitsTell('tokenChanged');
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
          // and on the page's subject: the user call page's add-note
          // icon (alpineComponents/user-call-form.js) sends it.
          if (e && e.detail && e.detail.note && this.activeTab === 'render') {
            this.noteScope = 'page';
            // On a phone the form takes the sidebar's place, now and not when
            // the notes' file is in.
            if (this._narrow()) this.close();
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
        this._restoreDrawer();
        // Adopt the rendered subject when hosted inside toss-render: the
        // shell stamps window.__tossSubject per render and fires the event.
        // After adoptSubject below has run at least once, so the report can say
        // what this fab was pointed at. Deliberately not awaited: a report is
        // never allowed to hold up the launcher.
        // Its file is read only when a trail was left, and the trail is taken
        // now: a tap made while the file is on its way starts one of its own.
        setTimeout(() => {
          let left = null;
          try { left = localStorage.getItem('fab:step'); localStorage.removeItem('fab:step'); } catch { }
          if (left) this._reportUnfinished(left);
        }, 1200);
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
        // Notes read or written elsewhere on the page are this page's too: the
        // Notes tool counts them.
        this._noteListener = e => {
          if (e.detail?.repo === this.noteRegistry() && this.hasToken) this.notesHeard(e.detail.notes);
        };
        window.addEventListener('notes:changed', this._noteListener);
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
        // The page pill names the page in view from here on.
        this._pageIdentWatch();
        // The kits that joined as the component was made (FAB_KITS).
        this._kitsTold();
      },

      destroy() {
        this._footerPad(false);
        this._kitsTell('left');
        gone = true;
        cancelAnimationFrame(this._floorLiftRaf);
        if (this.$root && WARM_TIMERS.has(this.$root)) {
          clearTimeout(WARM_TIMERS.get(this.$root));
          WARM_TIMERS.delete(this.$root);
        }
        if (this._offConsole) this._offConsole();
        if (this._consoleListener) window.removeEventListener('consolelog', this._consoleListener);
        if (this._pageIdentListener) {
          clearTimeout(this._pageIdentT);
          document.removeEventListener('click', this._pageIdentListener, true);
          document.removeEventListener('keyup', this._pageIdentListener, true);
          window.removeEventListener('popstate', this._pageIdentListener);
          for (const e of ['hashchange', 'toss-subject-route', 'toss-subject-mark']) window.removeEventListener(e, this._pageIdentListener);
        }
        if (this._subjectListener) window.removeEventListener('toss-subject', this._subjectListener);
        if (this._frameLoadListener) document.removeEventListener('load', this._frameLoadListener, true);
        if (this._lookSlotListener) window.removeEventListener('look:slot', this._lookSlotListener);
        if (this._lookStartListener) window.removeEventListener('look:start', this._lookStartListener);
        if (this._bridgeUrlListener) window.removeEventListener('wt:bridge-registration', this._bridgeUrlListener);
        if (this._bridgeUrlObs) this._bridgeUrlObs.disconnect();
        this.$root?.removeAttribute('data-web-tools-fab');
        if (this._noteListener) window.removeEventListener('notes:changed', this._noteListener);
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
        if (this.repo !== was.repo) this._scan = {};
        if (refChanged) {
          // The comparison is a pair, so it survives a swipe (same branch, one
          // file along) and does not survive the branch changing under it.
          this.compareRef = ''; this.compareOff = false;
          // defaultBranch is a property of the repo just dropped, and
          // previewRef compares against it, so carrying a stale 'master' into a
          // main-defaulted repo would re-mislabel main as a preview. 'main' is
          // the guess until loadPageBranches says otherwise.
          this.defaultBranch = 'main';
        }
        if (refChanged || pathChanged) setTimeout(() => this.readPageWalks(), 300);
        if (refChanged) { this.checkNewer(); this.checkLine(); }
        // What each part of the launcher keeps about the subject, it drops and
        // reads again itself (subjectChanged, in its kit).
        this._kitsTell('subjectChanged', { repo: this.repo !== was.repo, ref: refChanged, path: pathChanged });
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

      // THE LONG PRESS OPENS THE RING (the owner, 2026-12-18: "a long tap
      // would bring up the array of buttons, the button ring, whereas a
      // single short tap would bring up the sidebar as it used to"). See the
      // note at the timer in onDown for the threshold.
      LONG_PRESS: 750,
      lpCue: false,
      lpFired: false,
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
        // A press ends as a tap or as the long press, so the files either opens
        // are asked for while the gesture decides.
        if (!this._secondary(e)) this._kitLoad('drawer');
        this._kitLoad('ring');
        // A LIT LAUNCHER HOLDS A PASSAGE, and in the launcher's own document
        // this press is what collapses it: the debounced read then clears the
        // offer, often before the release arrives (taps measured 59 to 732ms
        // against a 180ms settle). The pair is kept here so the release can
        // take what the reader lit the launcher with.
        this._tapSel = this.selOffer && this._selRange ? { range: this._selRange, doc: this._selDoc } : null;
        // A SECONDARY BUTTON IS NOT A TAP AND NOT A DRAG. It opens the ring
        // and nothing else, which the button number settles here rather than
        // leaving to onContextMenu's flag: see the note on _secondary.
        if (this._secondary(e)) return;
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
        this._pressY = e.clientY;
        e.currentTarget.setPointerCapture(e.pointerId);
        // A press held in place is the long press (the ring); a press that
        // moves is the drag this launcher has always been. The timer is
        // cancelled by either, so the two gestures never both fire, and a
        // fired long press eats the pointerup so it is not also a tap. Once
        // it has fired, the pointer's moves no longer drag the launcher, so a
        // thumb settling on the glass does not drag the ring away; travel up
        // or down past a few px sizes the ring instead (_ringDrag).
        //
        // THE THRESHOLD IS A TAP'S CEILING, not a taste call. At 450ms a
        // reader reported the launcher dead: a probe logging pointer timings
        // on their own phone came back 59, 563, 595 and 732ms for four
        // ordinary taps, so three of the four read as holds and the tap's
        // surface never came. 800ms cleared that; 750ms (2026-12-18) still
        // clears the slowest measured tap and opens the ring a little sooner.
        // What makes the wait feel short is the press cue (lpCue), a ring
        // that closes onto the disc from 200ms on and lands as this fires.
        this._lpFired = false;
        this.lpFired = false;
        this._clearLongPress();
        this.lpCue = true;
        this._lpTimer = setTimeout(() => {
          this._lpTimer = null;
          this.lpCue = false;
          if (this.dragged) return;
          this._lpFired = true;
          this.lpFired = true;
          this.longPress();
          // The press held on from here is the held drag (_ringDrag).
          this._ringFrom = this.radial ? { y: this._pressY, g: this.ringG } : null;
          this._ringMoved = false;
        }, this.LONG_PRESS);
      },

      _clearLongPress() {
        this.lpCue = false;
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
      // component (node/test/fab-menu.test.mjs, "right-click opens the ring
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
      // from counting as a tap as well. A second right-click puts the ring
      // away. A contextmenu that a touch platform raises from the same long
      // press the timer already answered (or within the ring's first 400ms)
      // is that press, not a second one, and leaves the ring up. The keyboard
      // reaches the ring the same way, by Shift+F10 or the context-menu key
      // on the focused disc, since Enter and Space are its tap.
      onContextMenu() {
        const same = (this.down && this._lpFired) || (this.radial && Date.now() - this._radialAt < 400);
        this._clearLongPress();
        this._lpFired = true;
        this.lpFired = true;
        if (same) return;
        if (this.radial) { this.closeRadial(); return; }
        this.longPress();
      },

      // THE LONG PRESS OPENS THE RING (2026-12-18). From 2026-12-10 it showed
      // or hid the page's header ("Like full screen mode"); that switch is
      // now the ring's header circle (toggleHeader), so the press that opens
      // the ring still reaches it.
      longPress() {
        this.walkChoice = false;
        if (!this.radial) this.openRadial();
        return true;
      },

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
      // THE KITS (FAB_KITS): which have joined, which could not load, and the
      // markup each brought, by seat.
      kitIn: {}, kitError: {}, kitSeats: {},
      // THE FLOOR PANEL'S PAGES ARE DRAWN ONE AT A TIME (_floorDraw): the one in
      // view when it shows, a docked one with it, and the two a swipe reveals
      // once the one in view has read what it reads and the browser is idle
      // (_floorNear), or as a swipe toward one starts (_floorReveal). A page
      // drawn stays, so its tab keeps its state.
      floorDrawn: {},
      // Joins a kit, with those it needs, when their files are here. True once
      // it is in.
      _kitJoin(key) {
        if (joined.has(key)) return true;
        if (gone) return false;
        const set = kitsOf(key), fresh = set.filter(k => !joined.has(k));
        if (!set.every(kitHere)) return false;
        fresh.forEach(k => joined.add(k));
        kitsLay(own, fresh, window.Alpine.reactive(own));
        this._kitsTold();
        if (missed) for (const k of fresh) window[FAB_KITS[k].ns].subjectChanged?.call(this, missed);
        return true;
      },
      // Reads a kit's file and those it needs, and joins them. Resolves to
      // whether it is in; a file that would not load is asked for again at the
      // next call.
      _kitLoad(key) {
        if (this._kitJoin(key)) return Promise.resolve(true);
        if (!asks.has(key)) asks.set(key, (async () => {
          this.kitError[key] = '';
          if (window.gh?.load) await Promise.all(kitsOf(key).map(k => this._selfLoad(FAB_KITS[k].path, () => kitHere(k))));
          const ok = this._kitJoin(key);
          if (!ok) this.kitError[key] = 'This part of the launcher could not be loaded on this page.';
          return ok;
        })().finally(() => asks.delete(key)));
        return asks.get(key);
      },
      // A door's call: the kit's own method has the name once it has joined.
      _door(key, name, args) {
        if (this._kitJoin(key)) return this[name](...args);
        const place = FAB_KITS[key].opens?.[name], turn = turns[place] = {}, at = this._doorAt(place);
        return this._kitLoad(key).then(ok => {
          if (!ok && place != null && !gone) {
            this.doorNote = this.kitError[key];
            clearTimeout(noteT); noteT = setTimeout(() => { this.doorNote = ''; }, 4000);
          }
          if (!ok || place && (turn !== turns[place] || at !== this._doorAt(place))) return undefined;
          return this[name](...args);
        });
      },
      // What the launcher says of a tap it could not answer, for four seconds.
      doorNote: '',
      // What a reader who has moved on since has changed.
      _doorAt(place) {
        return (place === 'floor' ? [this.bottom, this._narrow() && this.open] : [this.bottom, this.open, this.padOn]).join();
      },
      _kitsTold() {
        for (const key of joined) if (!told.has(key)) { told.add(key); window[FAB_KITS[key].ns].joined?.call(this); }
      },
      _kitsTell(name, ...args) {
        for (const key of joined) window[FAB_KITS[key].ns][name]?.apply(this, args);
        if (name === 'subjectChanged' && this.open && joined.size < Object.keys(FAB_KITS).length)
          missed = Object.fromEntries(Object.entries(args[0]).map(([k, v]) => [k, v || !!missed?.[k]]));
      },
      // Draws a kit's markup after its seat, once.
      _seat(el, name) {
        const html = this.kitSeats[name];
        if (!html || el._fabSeated) return;
        el._fabSeated = true;
        const box = document.createElement('template');
        box.innerHTML = html;
        this._primeClasses(box.content);
        const nodes = [...box.content.childNodes];
        window.Alpine.mutateDom(() => {
          el.after(...nodes);
          for (const n of nodes) if (n.nodeType === 1) window.Alpine.initTree(n);
        });
      },
      // The Notes tab while its file is on the way: the foothold takes the
      // focus inside the tap that asked, which is where iOS raises a keyboard.
      openNotes() {
        this._noteFoothold();
        return this._door('notes', 'openNotes', []);
      },
      _noteFoothold() { try { this.$refs.noteProxy?.focus({ preventScroll: true }); } catch (e) {} },
      // The matter the Matters page shows over the view (&floor.matter=;
      // floor-matters.js draws it and moves it), '' when none.
      floorMatter: '',
      async _floorPartLoad(key) {
        const p = FLOOR_PARTS[key];
        if (!p || this.floorPartReady[key]) return;
        const ok = () => !!(window.__floorParts && window.__floorParts[key]);
        if (!ok() && window.gh?.load) {
          // Kept out of the launcher's state: an effect that calls this
          // would hear the read end and ask again, without end for a file
          // that cannot be read.
          if (parts.has(key)) return;
          parts.add(key);
          try { await this._selfLoad(p.file, ok); } finally { parts.delete(key); }
        }
        const leans = ok() && await this._kitLoad(p.needs);
        if (leans) { this.floorPartReady[key] = true; this.floorPartError[key] = ''; }
        else this.floorPartError[key] = 'This tab could not be loaded on this page.';
      },
      // How many items the app has staged, which the Stage pill counts whether
      // or not the tab has been opened.
      get stagedCount() { const s = Alpine.store('browser')?.stage; return window.StageIntake && Array.isArray(s) ? s.length : 0; },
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
        this.subjectFoot = (window.__tossFrame && window.__tossSubjectMark?.foot) || '';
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
      _requestBridgeRegistration() {
        window.dispatchEvent(new Event('wt:bridge-registration-request'));
        this._syncBridgeUrl();
      },
      _syncBridgeUrl() {
        // The userscript supplies its browser-local registration even when its
        // launcher yields to this FAB. An app configuration or cached address
        // alone does not opt this browser into the Bridge shortcut.
        const raw = document.documentElement.getAttribute('data-wt-bridge-registered-url');
        const trimmed = String(raw || '').trim();
        let norm = '';
        if (trimmed) {
          try {
            const u = new URL(trimmed);
            const isLocal = u.hostname === '127.0.0.1' || u.hostname === 'localhost';
            if (!u.username && !u.password && (u.protocol === 'https:' || (u.protocol === 'http:' && isLocal))) {
              norm = u.origin + (u.pathname === '/' ? '/' : u.pathname);
            }
          } catch {}
        }
        this.dockBridgeUrl = norm;
      },

      radial: false,
      _radialAt: 0,
      // THE RING'S SIZE UNDER A HELD DRAG (ringGrow): ringG runs 0 to 1, set
      // by _ringDrag while the long press is held and remembered per browser
      // (RING_KEY) when a press that moved is released, so the next long
      // press, right-click or Shift+F10 opens at it. ringRight and ringDown
      // say which way the labelled column opens, read from where the disc
      // stands as the ring opens: toward the wider side of the window.
      ringG: 0,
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
      _slide(x, y) {
        this.padNudge = true;
        this.x = x; this.y = y;
        clearTimeout(this._slideT);
        this._slideT = setTimeout(() => { this.padNudge = false; }, 250);
      },

      // THE TAP, from a pointer or from the keyboard (Enter or Space on the
      // focused disc).
      //
      // A TAP OPENS THE SIDEBAR, at once (the owner, 2026-12-18: "a single
      // short tap would bring up the sidebar as it used to"). From 2026-12-06
      // a single tap opened the ring and two quick taps the sidebar, so the
      // single tap waited DOUBLE_TAP_MS for a second; with the ring on the
      // long press there is no pair to wait for, and the wait is gone.
      //
      // Other meanings come first, in this order: with the arrow pad up the
      // tap takes the pad off; with a passage held it takes the passage (the
      // drawer opens on it); an open drawer or floor panel closes, so a tap
      // toggles the sidebar; an open ring or walkthrough choice is put away.
      // Otherwise the sidebar opens.
      tap(held) {
        const choice = this.walkChoice;
        this.walkChoice = false;
        if (this.padOn) { this.lowerPad(); return; }
        if (held && !this.open) { this.closeRadial(); if (!this.kitIn.notes) this._noteFoothold(); this.noteSelection(held); return; }
        if (this.open) { this.closeRadial(); this.toggle(); return; }
        if (this.bottom) { this.closeRadial(); this.closeFloor(); return; }
        if (this.radial || choice) { this.closeRadial(); return; }
        this.openDrawer();
      },
      openDrawer() {
        this.closeRadial();
        this.walkChoice = false;
        if (!this.open) this.toggle();
      },
      tapKey() { this.tap(null); },

      onMove(e) {
        // Once the long press has fired, the press's moves size the ring and
        // do not drag the launcher (_ringDrag).
        if (this.down && this._lpFired) return this._ringDrag(e);
        if (!this.down) return;
        this._pressY = e.clientY;
        const nx = e.clientX - this.sx;
        const ny = e.clientY - this.sy;
        if (!this.dragged && Math.hypot(nx - this.x, ny - this.y) > 4) {
          this.dragged = true; this._clearLongPress();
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
        this.lpFired = false;
        // The click that ends a long press lands outside the ring it opened
        // (radialOutside), however long the press was held.
        if (wasLong) this._radialAt = Date.now();
        // A held drag that moved leaves the ring at its size and remembers it;
        // one that ended at the bottom of the travel forgets it.
        if (wasLong && this._ringMoved) this._ringSave(this.ringG);
        this._ringFrom = null;
        this._ringMoved = false;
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
      // above it stays put. An open deck's footer lifts it the same way.
      // yShown is the y the launcher is drawn at; the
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
          // Over a deck, it stands on the deck's own footer, whose next button
          // is in the launcher's corner.
          if (!lift && open) { const foot = this.deckFloor(); if (foot) lift = Math.max(0, foot - this.launchLift) + 12; }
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

      padOn: false,
      padAim: false,
      padNudge: false,
      PAD_ROOM: 46,
      // The drag's limits on x and y: the disc may reach each edge of the
      // window (HOME px past its home on the right and the bottom), or stop
      // PAD_ROOM short of it while the pad is up.
      _dragLimits() {
        const size = 56, edge = this.HOME, m = this.padOn ? this.PAD_ROOM : 0, lift = this.launchLift;
        return {
          x: [-(window.innerWidth - size - edge) + m, edge - m],
          y: [-(window.innerHeight - size - edge - lift) + m, edge - m],
        };
      },
      // IN A WALKTHROUGH'S DOCK. kits/look.js keeps a slot between the dock's
      // arrows where a FAB is on screen and says so on its root
      // (data-look-open); the launcher stands in the slot (lookSlot, its
      // viewport position, the toss frame's offset added) and follows it
      // frame by frame as the reader drags the dock. It slides in from where
      // it stood and back there when the walkthrough ends (_flipFrom). While
      // docked it is drawn over the look kit's layer (2147483000), which it
      // otherwise sits under, or the dock would cover it. A tap
      // opens the sidebar and a long press the ring, a fan above the dock
      // with an X that ends the walkthrough (radialItems); a drag that
      // takes it more than 48px from the slot ends the walkthrough and leaves
      // it where it was dropped, which is why the dock has no corner ✕ of
      // its own.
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
        const lift = this.launchLift, foot = !this.bottom && this.subjectFoot;
        return (foot ? `--fab-bottom:calc(${foot} + ${lift}px);` : lift ? `--fab-bottom:${this.HOME + lift}px;` : '') + `transform:translate(${this.x + (f ? f.dx : 0) + (c ? c.dx : 0)}px,${this.yShown + (f ? f.dy : 0) + (c ? c.dy : 0)}px)`;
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
      // compile is paid there once. A page with a prebuilt stylesheet (the
      // app's dist/app.css, marked data-app-css) runs no compiler, so it
      // needs no primer. A kit's markup adds its own classes as it is drawn
      // (_seat, which hands it over as `part`), in the compile that markup asks for.
      _classesPrimed: false,
      _primeClasses(part = null) {
        if (part ? !this._classesPrimed : this._classesPrimed) return;
        this._classesPrimed = true;
        if (document.querySelector('[data-app-css]')) return;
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
        try { scan(part || this.$root); } catch (e) { return; }
        if (!tokens.size) return;
        const primer = this.$root.querySelector('[data-fab-class-primer]');
        if (primer) { primer.classList.add(...tokens); return; }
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
        // The docks are found before anything is measured, and the first
        // pass waits for the next frame: a box read inside the watcher that
        // flips the panel forced a layout of the whole document mid-update,
        // which the frame then laid out again, and on a phone that doubled
        // layout was most of a tap's delay. With no dock anywhere and none
        // lifted, nothing is read at all.
        // The docks are searched for on the first frame, then again only when
        // a kept one leaves its page, a walkthrough starts (look:start
        // restarts this loop, and the look kit sends it up the whole frame
        // chain), a frame's document is replaced, or five seconds have
        // passed, a fallback for a dock that arrived some other way.
        let tail = 20, found = null, foundAt = 0;
        const search = () => {
          const docs = [];
          const own = document.querySelector('[data-look="dock"]');
          if (own) docs.push([document, own, null]);
          for (const f of document.querySelectorAll('iframe')) {
            try { const dock = f.contentDocument?.querySelector('[data-look="dock"]'); if (dock) docs.push([f.contentDocument, dock, f]); } catch (err) { /* cross-origin */ }
          }
          return docs;
        };
        const tick = (now) => {
          const seen = new Set();
          if (!found || now - foundAt > 5000 || found.some(([doc, dock, f]) => !dock.isConnected || (f && f.contentDocument !== doc))) { found = search(); foundAt = now; }
          const docs = found;
          if (!docs.length && !this._floorLifted.size) return;
          const top = docs.length && (this.bottom || this.footerOn) && panel ? panel.getBoundingClientRect().top : Infinity;
          for (const [doc, dock, frame] of docs) {
            try {
              const oy = frame ? frame.getBoundingClientRect().top : 0;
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
        this._floorLiftRaf = requestAnimationFrame(tick);
      },
      _wrapRect() {
        try { return this.$root.querySelector('[data-fab-wrap]').getBoundingClientRect(); } catch (err) { return null; }
      },
      get errorCount() { return this.consoleLogs.filter(e => e.level === 'error').length; },

      fmtTime(ts) { return new Date(ts).toTimeString().slice(0, 8); },

      // ── Traffic ─────────────────────────────────────────────────────────
      // lib/kits/traffic.js carries the arithmetic and every honesty rule; these are
      // the thin delegates the template binds to. They degrade to a plain
      // number rather than throwing when the module is not present, which is
      // the case for a page that pulled fab.js alone without the boot chain.
      fmtB(n) { return window.Traffic ? window.Traffic.fmtBytes(n) : String(n == null ? '?' : n); },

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
      _subjectsDue: false,
      // What the subjects read beside the one in view: New's pages. It was
      // loadFront until 2026-12-17, which read the retired Front dock's topic
      // feed and the standing sessions as well; the Standing tab reads its
      // own (floor-standing.js).
      loadSubjects() { this.loadPages(); },
      // Where the panel opens when nothing names a view: the page pill's
      // page, first on the strip, with New second (the owner, 2026-12-15:
      // "Yes we should land it"). A remembered floor or ?floor=new still opens
      // the view it names.
      FLOOR_HOME: 'branches',
      FLOOR_TOOLS: ['console', 'probe', 'notes', 'peek'],
      FLOOR_ALIAS: { front: 'new', comment: 'notes', recent: 'new', renders: 'new', calls: 'new', topics: 'threads', page: 'branches', files: 'search' },
      floorPrebuild() {
        if (this.bottomBuilt) return;
        this.bottomBuilt = true;
        const kit = FLOOR_KIT[this.FLOOR_ALIAS[this.bottomLast] || this.bottomLast || this.FLOOR_HOME];
        if (kit) this._kitLoad(kit);
      },
      // A press on a pill draws its page while the finger or button is still
      // down, before the tap that shows it. A press that turns into a drag has
      // only drawn it early.
      floorPress(e) {
        const tab = e.target.closest?.('[data-fab-bottom-tabs] [data-floor-key]')?.dataset.floorKey;
        if (!tab || this.floorDrawn[tab]) return;
        this.bottomBuilt = true;
        this._floorDraw(tab);
      },
      // Which of the Prompts tab's lists shows, and the name of what the panel
      // shows: that list on the Prompts tab, else the tab.
      floorList: 'prompts',
      get floorShown() { return this.bottom === 'prompts' ? this.floorList : this.bottom; },
      openFloor(tab) {
        tab = this.FLOOR_ALIAS[tab] || tab;
        if (FLOOR_LISTS.some(l => l.key === tab)) {
          const turned = this.floorList !== tab && this.bottom === 'prompts';
          this.floorList = tab; tab = 'prompts';
          if (turned) { this._floorDraw('prompts'); this.$nextTick(() => this._floorTell()); }
        }
        if (!this.FLOOR_SUBJECTS.includes(tab) && !this.FLOOR_TOOLS.includes(tab)) tab = this.FLOOR_HOME;
        if (!this.bottom) this._bottomRead();
        if (this.$root && WARM_TIMERS.has(this.$root)) {
          clearTimeout(WARM_TIMERS.get(this.$root));
          WARM_TIMERS.delete(this.$root);
        }
        this.bottomBuilt = true;
        this.bottom = tab;
        if (this.open && this._narrow()) this.close();
      },
      // THE PANEL FROM AN ADDRESS. The app calls this with what
      // ?floor=<view>&floor.session=<id> names (its readFloorParams): the
      // filter first, so the Pages list opens already narrowed, then the view,
      // New when only a filter was named. A filter that changed while New
      // shows reads the list again at once.
      floorAddress({ tab = '', session = '', at = '', find = '', matter = '', search = null, files = null } = {}) {
        const changed = this._pagesFilter(session);
        tab = this.FLOOR_ALIAS[tab] || tab || (this.pagesSession ? 'new' : '');
        if (!tab) return;
        // &floor.matter=: the matter over the view. A link that lands on it
        // with no entry of the panel's own beneath (a cold link, or one
        // pasted) gets the docket's address planted under it, so Back and
        // Close land on the docket rather than off the app.
        if (tab === 'matters') {
          if (matter && history.state?.wtFloorMatter !== matter) {
            try {
              const u = new URL(location.href), was = history.state || {};
              u.searchParams.delete('floor.matter');
              history.replaceState({ ...was, wtFloorMatter: '' }, '', u.pathname + u.search.replace(/%2F/gi, '/') + u.hash);
              u.searchParams.set('floor.matter', matter);
              history.pushState({ ...was, wtFloorMatter: matter }, '', u.pathname + u.search.replace(/%2F/gi, '/') + u.hash);
            } catch (e) {}
          }
          this.floorMatter = matter;
        } else this.floorMatter = '';
        // &floor.q= and its keys: the page on that query, group and scope,
        // the named file ringed (floorSearchOpen runs it). The retired Files
        // page's keys (an older app's `files`) are the same scope.
        if (tab === 'search' && (search || files)) {
          search = search || { q: '', group: 'files', ...files };
          if (this.bottom !== 'search' || !this._kitJoin('search') || !this.floorSearchIs?.(search)) { this.floorSearchOpen(search); return; }
        }
        // &floor.find=: the find an address names (a retired Search view
        // Finds address lands here), rung, scrolled to and its panel-tip
        // pinned once the list holds it.
        if (tab === 'finds') { this._floorFind = find || ''; this.floorParts.finds?.apply(); }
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
        // sideways strip, wherever the view was opened from, on the next frame
        // so opening does not force a layout mid-update.
        if (now) requestAnimationFrame(() => {
          if (this.bottom !== now) return;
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
        // The panel, its pill and its page's box are painted first, and then a page
        // not drawn yet is drawn into it, so the tap is answered at once. A
        // FLOOR_PARTS tab is little until it has read, so it starts at once.
        if (now && (this.floorDrawn[now] || FLOOR_PARTS[now])) this._floorDraw(now);
        else if (now) whenPainted(() => { if (this.bottom === now) this._floorDraw(now); });
        this._floorRead(now);
        // The subjects share a track, so the neighbours a swipe reveals are
        // read with the one in view; each loader keeps its own guard. Opened
        // on the Page tab, the panel holds that read (New's estate-wide merged
        // search among it) until the reader moves to another subject: the
        // Page tab reads only about its own file. New still reads itself when
        // it comes into view, and the app header reads it at boot.
        if (!now) this._subjectsDue = false;
        else if (this._subjectsDue && now !== 'branches' && this.FLOOR_SUBJECTS.includes(now)) { this._subjectsDue = false; this.loadSubjects(); }
        if (this.FLOOR_SUBJECTS.includes(now)) {
          if (!this.FLOOR_SUBJECTS.includes(was)) {
            if (now === 'branches') this._subjectsDue = true; else this.loadSubjects();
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
      // How often the open source is read again while a subject shows, a fresh read
      // past the app's copy, counted down by the ring in the panel's header.
      RECENT_EVERY: 120000,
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
        this._clockDaySet();
        if (!this.FLOOR_SUBJECTS.includes(this.bottom) || !this.recentAt || this.recentLoading) return;
        if (this.clockNow - this._recentBase() < this.RECENT_EVERY) return;
        this._recentTry = this.clockNow;
        this.loadRecent(true);
        this.floorRefresh(true);
      },
      // A TICK THAT COSTS NOTHING BETWEEN TICKS: `fn` runs every `ms` while
      // `el` stays in the page. Each period is a Web Animation with no
      // keyframes, renewed as it finishes, so no timer outlives the element
      // and the browser schedules no frame until the period ends. It
      // replaced an infinite CSS spin on the same invisible element, whose
      // iteration event was the tick: a spin is an animated style, so the
      // page recalculated style and repainted on every frame while the
      // panel's clock was up, on every view (measured 2026-12-17 in
      // node/render/hover-latency.mjs). Removing the element cancels the
      // animation, which ends the tick. jsdom has no Element.animate, so
      // there it never ticks, as the CSS event never fired there.
      everyTick(el, ms, fn) {
        if (typeof el?.animate !== 'function') return;
        const run = () => {
          const a = el.animate([], { duration: ms });
          a.onfinish = () => { if (!el.isConnected) return; fn(); run(); };
        };
        run();
      },
      _clockDaySet() {
        const day = new Date(this.clockNow).setHours(0, 0, 0, 0);
        if (day !== this.clockDay) this.clockDay = day;
      },
      panelClock(on) {
        if (on && !this.clockOn) { this.clockNow = this._clockFrom = Date.now(); this._clockDaySet(); }
        this.clockOn = !!on;
        if (!on) this.pushTip = null;
      },
      // THE PAGE MAKES ROOM FOR THE FOOTER: the body's bottom padding grows
      // by the header's height and the safe area. Tailwind's border-box
      // sizing keeps a body sized to the window (h-dvh, h-screen) at that
      // size, so its last row ends above the footer; a body that grows with
      // its content gains that much scroll. The page's own padding is kept
      // under it, and given back when the footer goes (on false). A deck
      // (kits/swipe-deck.js) ends above the footer by the same measure, its
      // --deck-bottom, so its own previous, dots and next stay in reach.
      _footerPad(on = this.footerOn) {
        const b = document.body, root = document.documentElement;
        if (!b) return;
        if (this._padWas == null) {
          if (!on) return;
          this._padWas = b.style.paddingBottom;
          try { this._padBase = getComputedStyle(b).paddingBottom || '0px'; } catch (e) { this._padBase = '0px'; }
        }
        if (!on) {
          b.style.paddingBottom = this._padWas; this._padWas = null; this.footerLift = 0;
          root.style.removeProperty('--deck-bottom');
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
        root.style.setProperty('--deck-bottom', this.footerLift + 'px');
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
      _floorAt: '',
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
      floorTrackScroll() {
        this._floorReveal();
        if (this._floorStrip) this._floorStrip.scrolled();
      },
      // What a page reads as it comes into view, on the track or in the dock
      // (a FLOOR_PARTS tab's component reads for itself).
      _floorRead(tab) {
        // Read on opening the tab, and again every RECENT_EVERY while it shows
        // (clockTick); loadRecent skips a read made in the last minute.
        if (tab === 'new') this.loadPages();
        if (tab === 'standing') this.loadRecent();
        if (tab === 'search') this.floorSearchShown();
        // The Page tab reads only when it is in view: no pill counts its rows,
        // so another subject opening reads nothing on its behalf.
        if (tab === 'branches') this.loadFloorBranches();
      },
      _floorDraw(tab) {
        if (!this.floorDrawn[tab]) this.floorDrawn[tab] = true;
        if (FLOOR_KIT[tab]) this._kitLoad(FLOOR_KIT[tab]);
        else if (tab === 'traffic') this._floorTrafficLoad();
        else this._floorPartLoad(tab === 'prompts' ? this.floorList : tab);
      },
      // `fn` on the next tick, or, where `tab` is opening and its page is still to
      // be drawn, once it is: for what looks in the page, its field or a row.
      _floorWhenDrawn(tab, fn) {
        if (this.floorDrawn[tab]) this.$nextTick(fn);
        else whenPainted(() => { if (this.bottom === tab) this._floorWhenDrawn(tab, fn); });
      },
      // The subject in view, once its page is drawn and its reads are in.
      get floorSettled() {
        const tab = this.bottom;
        if (!this.FLOOR_SUBJECTS.includes(tab)) return '';
        const drawn = FLOOR_KIT[tab] ? this.floorDrawn[tab] && this.kitIn[FLOOR_KIT[tab]]
          : FLOOR_PARTS[this.floorShown] ? this.floorPartReady[this.floorShown] : this.floorTrafficReady;
        return drawn && !this.floorLoading ? tab : '';
      },
      // The pages beside `at` on the track still to be drawn, the next first.
      _floorUndrawn(...at) {
        const keys = this._floorKeys();
        return at.map(i => keys[i]).filter(k => k && !this.floorDrawn[k]);
      },
      // A page an idle turn, while the tab stays in view with nothing to read.
      _floorNear(tab) {
        const at = this._floorKeys().indexOf(tab);
        if (at < 0 || !this._floorUndrawn(at + 1, at - 1).length) return;
        whenIdle(() => {
          if (gone || this.floorSettled !== tab) return;
          const next = this._floorUndrawn(at + 1, at - 1)[0];
          if (next) { this._floorDraw(next); this._floorNear(tab); }
        });
      },
      // A swipe under way shows part of a page beside the one in view.
      _floorReveal() {
        const at = this._floorKeys().indexOf(this.bottom);
        if (at < 0 || !this._floorStrip || !this._floorUndrawn(at - 1, at + 1).length) return;
        this._floorUndrawn(...this._floorStrip.inView()).forEach(k => this._floorDraw(k));
      },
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
      // What the dock shows, '' while it is out of sight: the docked subject,
      // or on the Prompts tab its list.
      get floorDocked() { return !this.FLOOR_SUBJECTS.includes(this.bottom) ? '' : this.floorDock === 'prompts' ? this.floorList : this.floorDock; },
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
        if (this.floorDock) {
          this._floorDraw(this.floorDock);
          this._floorRead(this.floorDock);
          this.$nextTick(() => this._floorDriver().then(d => d && d.jump()));
        }
      },
      get floorDockLabel() { return this.floorDock === 'branches' ? this.pageIdent.full : (FLOOR_VIEWS.find(v => v.key === this.floorDock) || {}).label || ''; },
      // The ring's tap reads the page in view and the activity cache again;
      // the clock's tick calls it with auto set, which leaves the Branches
      // scan (dozens of requests) and the Stage's files to their own taps.
      floorRefresh(auto) {
        if (!auto) this.loadRecent(true);
        if (auto && (this.bottom === 'branches' || this.bottom === 'stage' || this.bottom === 'threads' || this.bottom === 'search')) return;
        this.floorParts[this.floorShown]?.refresh(auto);
      },
      get floorLoading() {
        return !!this.floorParts[this.floorShown]?.busy() || false;
      },
      get floorNote() { return this.floorParts[this.floorShown]?.note?.() || ''; },
      get floorBusy() { return this.floorLoading || this.recentLoading; },
      get floorRefreshTip() {
        if (this.floorBusy) return 'Reading again…';
        const next = this.recentAt ? '. Next read in ' + this.recentDueIn : '';
        return ({ files: 'Read the folder again', branches: 'Scan the branches again', new: 'Read the headlines again', recent: 'Read the activity cache again', standing: 'Read the session index again',
          threads: 'Read the threads again', finds: 'Read the finds again', questions: 'Read the questions again', prompts: 'Read the prompts again', stage: 'Read the staged repo files again' }[this.floorShown] || 'Read again') + next;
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
            // `retry`, or one dropped read loses the file to the page: the
            // loader answers a path that failed with the same failure.
            let timer;
            await Promise.race([
              window.gh.load(path, { by: 'alpineComponents/fab.js', retry: true }),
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

      // owner/repo@ref:path, the address grammar every target carries, read
      // by lib/kits/repo-address.js, which owns it.
      _addrParts(addr) {
        return window.RepoAddress.parse(addr);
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

      // The file a take operates on, and the ref it is read at: the renderer's
      // document. Only a routed subject makes these differ from the pair the
      // drawer is titled with, and when they differ EVERY take label has to use
      // them. A row reading "CLAUDE.md at claude/thing" over an action that
      // stages data-view.html at main is worse than either answer alone, since
      // it looks like it was thought about.
      get takePath() { return (this.subjectVia && this.subjectVia.path) || this.path; },
      get takeRef() { return (this.subjectVia ? this.subjectVia.ref : this.ref) || 'main'; },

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
      noteRegistry() { return window.__app?.REGISTRY_REPO || 'mehrlander/web-tools-private'; },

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

      scrollConsole() {
        this.$nextTick(() => {
          const p = document.getElementById('__fab-console-panel');
          if (p) p.scrollTop = p.scrollHeight;
        });
      }
    };
    const here = Object.keys(FAB_KITS).filter(key => kitsOf(key).every(kitHere));
    here.forEach(key => joined.add(key));
    kitsLay(own, here, null);
    return own;
  });
};
if (window.Alpine && window.Alpine.data) registerFab();
else document.addEventListener('alpine:init', registerFab);
