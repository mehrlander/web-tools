// fab.js: the launcher in the page's corner and the frame of its floor panel
// (Alpine.data('fab')). docs/fab.md is the account of what a reader sees.
//
// This file holds what a page needs before anyone touches the launcher: the
// disc, its colour and its badges, the gestures on it, which view it describes,
// the floor panel's header, which stands along the foot of the page, and the
// opening of either surface. The rest is in files of their own, read the first
// time something asks for one: the kits in FAB_KITS (lib/kits/fab-*.js), whose
// members join this component, among them the sidebar's body (fab-drawer.js) and
// the panel's (fab-floor.js); and the panel's tabs in FLOOR_PARTS (floor-*.js),
// components that mount in it.

// Every element the launcher's own subtree activates by a tap. holdTouch
// cancels touchstart across that subtree to hold a drag inside a sheet-
// presented in-app browser, and a cancelled touchstart takes the compatibility
// click AND an anchor's navigation with it, so anything left out of this
// selector is a control that does nothing on a phone and says nothing about
// why. Named once here because two places have to agree about it: the guard,
// and the test that reads the template back.
const TAPPABLE = 'button, a';

// iOS Safari zooms a page when an input whose text is under 16px takes focus, and
// leaves it zoomed. maximum-scale=1 on the TOP document's viewport tag stops that,
// and iOS ignores it for pinch zoom. iOS only, since Android Chrome does honor it for
// a pinch (kits/annotate.js does the same for its note box). Here because every page
// that is not framed loads this file, the app among them, and a page framed in the
// app is under the app's own tag. An iPad names itself a Macintosh with touch
// (kits/browser-kind.js, which a page of its own does not load).
const guardFocusZoom = (win) => {
  try {
    const nav = win.navigator, ua = String(nav.userAgent || '');
    if (!/iPhone|iPad/.test(ua) && !(/Macintosh/.test(ua) && nav.maxTouchPoints > 1)) return;
    const meta = win.top.document.querySelector('meta[name=viewport]');
    if (meta && !/maximum-scale/.test(meta.content)) meta.content += ', maximum-scale=1';
  } catch (e) {}
};
guardFocusZoom(window);

// ── A PAGE'S OWN DROP BUTTONS ─────────────────────────────────────────────
// The shape a page declares to add a button beside the launcher's two drop
// ears (Go and Open) while a link drag is in flight in the app
// (inquiries/drop-reception-ty6mwn.json in web-tools-private,
// question 4 (C)). One declaration is a plain object:
//
//   { id: 'pin', label: 'Pin to the board', icon: 'ph-push-pin' }
//
//   id     letters, digits, '.', '_' or '-', at most 40; the page's own name
//          for the button, handed back with the drop
//   label  the button's title and aria-label, drawn inside the ear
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
const FLOOR_PILL = ({ key: tab, label, extra = '', attrs = '', face = '' }) => `
              <button type="button" role="tab" @click="openFloor('${tab}')" :aria-selected="bottom === '${tab}' ? 'true' : 'false'" data-floor-key="${tab}" ${attrs}
                      class="relative shrink-0 my-auto px-1.5 pointer-coarse:px-2 rounded-full flex items-center gap-1 font-semibold leading-none whitespace-nowrap cursor-pointer transition-colors before:absolute before:inset-x-0 before:-inset-y-[2px] pointer-coarse:before:-inset-y-3 before:content-['']"
                      :class="${FOOTER_PILL} + (bottom === '${tab}' ? 'bg-blue-50 text-blue-900' : 'bg-blue-50/10 text-blue-100 hover:bg-blue-50/20 hover:text-blue-50') + (floorDock === '${tab}' ? ' ring-1 ring-inset ring-blue-200' : '')">
                ${face || `<span>${label}</span>`}${extra}
              </button>`;
// The marks some pills carry after their names.
const FLOOR_EXTRA = {
  stage: `<span x-show="stagedCount" class="font-mono opacity-80 tabular-nums" x-text="stagedCount" data-fab-stage-count></span>`,
  console: `<span x-show="errorCount" x-text="errorCount" class="badge badge-error badge-xs tabular-nums"></span><span x-show="consoleLogs.length &amp;&amp; !errorCount" class="font-mono opacity-80 tabular-nums" x-text="consoleLogs.length"></span>`,
  notes: `<span x-show="noteLoaded &amp;&amp; notesList.length" x-text="notesList.length" class="font-mono opacity-80 tabular-nums" data-fab-notes-count></span>`,
  notesAttrs: `:data-title-tip="noteLoaded ? window.plural(notesList.length, 'note') + ' on this page' : ''" data-fab-bottom-notes`,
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
// THE PAGE PILL: the one view about the page in view leads the strip, and its
// face is that page's identifier (pageIdent), so it reads apart from the views
// about the whole estate. Narrow, it shows the identifier's last segment. The
// panel opens on it when nothing names a view (FLOOR_HOME). Its key is `branches`
// (?floor=branches, ?floor=page, a remembered floor). `label` names it where no
// page is in view: the dock's header before a read, and the Map's Structure chart.
// A hosted app's pill leads with that app's mark, the framed page's own icon as
// toss-render announces it, else the glyph its manifest declares.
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
// WHERE A FILE OPENS FROM THE FLOOR PANEL, by its kind: one table for every floor
// list that opens a repository file. The kinds are the shared viewer's (viewer.js
// KIND, the rows of docs/routes-kinds.csv), read here from the extension alone,
// since a list row has no content yet. `home` is the surface:
//   render  the page itself, rendered in the page area above (toss-render
//           #gh=, or the app that frames it, by the repo's `showing`)
//   docs    the Docs view, where its list holds the file (the held reader
//           for one a documentation call holds); else as `file`
//   file    the app's file view at the file's branch, the shared viewer in
//           the kind's resting view (`view`, viewer.js KIND_VIEW)
// The last row has no extensions and takes every file the others do not.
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
// The Prompts tab holds three lists, one shown at a time (floorList): the owner's
// prompts, and the finds and questions that come from them, each with an address
// of its own (?floor=finds, ?floor=questions).
const FLOOR_LISTS = [
  { key: 'prompts',   label: 'Prompts',   icon: 'ph-chat-teardrop-text', again: 'the prompts', timed: true },
  { key: 'finds',     label: 'Finds',     icon: 'ph-binoculars',         again: 'the finds', timed: true },
  { key: 'questions', label: 'Questions', icon: 'ph-seal-question',      again: 'the questions', timed: true },
];
// THE ACTIVITY TAB, on trial (floor-tab-groups-ptuo4j): with &floor.activity=1 on
// the page's address the New tab is named Activity and holds the threads too, a
// pull request a thread claims under that thread (kits/fab-new.js, pageSegments),
// and the Threads tab is left out. Read once, as this file runs.
const ACTIVITY = (() => { try { return new URLSearchParams(location.search).get('floor.activity') === '1'; } catch (e) { return false; } })();
// `again` is what the header's ring reads anew on that tab, and `timed` marks a
// tab the clock reads too, every RECENT_EVERY; the rest wait to be asked.
const FLOOR_VIEWS = [
  { key: 'branches', label: 'Page',     again: 'the branches', attrs: ':data-title-tip="pageIdent.tip" data-fab-bottom-branches', face: FLOOR_PAGE_FACE },
  { key: 'new',      label: 'New',      again: 'the pull requests', timed: true, attrs: 'data-fab-bottom-new' },
  { key: 'search',   label: 'Files',    again: 'the folder', attrs: 'data-fab-bottom-search data-fab-bottom-files' },
  { key: 'threads',  label: 'Threads',  again: 'the threads', attrs: 'data-fab-bottom-threads' },
  { key: 'matters',  label: 'Propositions',  again: 'the propositions', attrs: 'data-fab-bottom-matters' },
  { key: 'standing', label: 'Standing', again: 'the session index', timed: true, attrs: 'data-fab-bottom-standing' },
  { key: 'prompts',  label: 'Prompts',  attrs: 'data-fab-bottom-prompts' },
  { key: 'stage',    label: 'Stage',    again: 'the staged repo files', extra: FLOOR_EXTRA.stage, attrs: 'data-fab-bottom-stage' },
  { key: 'traffic',  label: 'Traffic',  again: 'the activity cache', attrs: 'data-fab-bottom-traffic' },
];
// The views this page shows.
const FLOOR_SHOWN = !ACTIVITY ? FLOOR_VIEWS : FLOOR_VIEWS.filter(v => v.key !== 'threads')
  .map(v => v.key === 'new' ? { ...v, label: 'Activity', again: 'the pull requests and the threads' } : v);
// A tab's first content, by one of its rows or by what it says in their place:
// what the panel times an opening to (openFloor), and node/render/floor-timing.mjs
// after it.
const FLOOR_ROWS = {
  branches: '[data-fab-floor-branch], [data-fab-floor-landed], [x-text="floorBranchesNote"]', new: '[data-fab-page-row], [data-fab-activity-thread]:not([hidden])', search: '[data-fab-search-hit]',
  threads: '[data-fab-thread]', matters: '[data-fab-matter]', standing: '[data-fab-front-session]', prompts: '[data-fab-prompt]',
  finds: '[data-fab-find]', questions: '[data-fab-question]', stage: '[data-fab-stage-bar], [data-fab-stage-away]', traffic: '[data-fab-floor-traffic-view] > *',
};
// THE LAUNCHER'S PARTS IN FILES OF THEIR OWN. This file is the launcher at rest.
// Every other part is a kit, which joins this component the first time something asks
// for it (window.viewParts in lib/vanilla-bundle.js says how, and what the table's
// `needs`, `doors` and `rests` are). Its markup is drawn where its seat stands
// (FAB_SEAT). A page that never opens the sidebar or the panel reads none of them.
//   opens  the doors that answer a reader's own tap. One whose file could not
//          be read says so over the launcher (doorNote), since nothing opened
//          to say it in. What each puts up is named, so that one still waiting
//          gives way to what the reader opened after it (_door): 'floor', the
//          panel; 'over', the launcher's own; '', nothing, and it never gives way.
// A kit may also answer five calls, with the launcher as `this`: joined(), its
// members are the launcher's now; left(), the launcher is going;
// subjectChanged({ repo, ref, path }), the launcher describes another view, each
// true when that part of the address moved; tokenChanged(), the saved token was
// set or cleared; and ticked(), a second of the panel's clock has passed. A kit
// already in the window when the launcher starts joins then.
// node/test/fab-kits.test.mjs holds the table to the files.
const FAB_KITS = {
  drawer: { path: 'kits/fab-drawer.js', ns: 'FabDrawer', needs: ['refs', 'guide'],
    doors: ['ensurePicker', 'loadAllowances'],
    rests: ['_typeLayers'] },
  newer: { path: 'kits/fab-newer.js', ns: 'FabNewer' },
  refs: { path: 'kits/fab-refs.js', ns: 'FabRefs', needs: ['inspect', 'newer'],
    doors: ['goNewer', 'goTarget'],
    rests: ['_scanForget'] },
  guide: { path: 'kits/fab-guide.js', ns: 'FabGuide', needs: ['inspect', 'refs', 'take'],
    doors: [
      'openRender', 'openAbout', 'loadVersion', 'loadGuide', 'loadPageLog',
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
  floor: { path: 'kits/fab-floor.js', ns: 'FabFloor',
    doors: ['_bottomChanged', '_floorDraw', '_floorWhenDrawn', 'floorAddress', 'floorKey'],
    rests: ['scrollConsole'] },
  notes: { path: 'kits/fab-notes.js', ns: 'FabNotes', needs: ['inspect'],
    doors: ['loadNoteItems', 'notesHeard', 'noteCopyAll'],
    rests: [
      'noteViewportFit', 'noteProxyInput', 'noteSync', '_noteReselect', '_noteRepend', '_annSync',
    ],
    opens: { openNotes: 'floor', noteSelection: 'floor', openAnnotate: 'floor' } },
  probe: { path: 'kits/fab-probe.js', ns: 'FabProbe', needs: ['token', 'floor'],
    doors: ['probeOff'],
    opens: { openProbe: 'floor' } },
  peek: { path: 'kits/fab-peek.js', ns: 'FabPeek', needs: ['take', 'floor'],
    opens: { openPeek: 'floor' } },
  ring: { path: 'kits/fab-ring.js', ns: 'FabRing',
    rests: [
      'closeRadial', '_radialRecede', '_radialReturn', '_ringDrag', '_ringSave',
    ],
    opens: { openRadial: 'over', startWalk: 'over' } },
  drop: { path: 'kits/fab-drop.js', ns: 'FabDrop', needs: ['ring'],
    doors: [
      '_askDropButtons', 'readDropDir', 'openDropWheel', 'deliverDrop',
      'dropCardDo', 'riseFloor', 'floorCaught',
    ],
    rests: ['_dropButtonsHeard', 'dropLeave', 'floorSink', 'floorRelease'],
    opens: { takeLinkDrop: '', receiveDrop: '' } },
  stage: { path: 'kits/fab-stage.js', ns: 'FabStage', needs: ['drop', 'links'],
    doors: ['stageOpenView'],
    opens: { showStaged: '' } },
  token: { path: 'kits/fab-token.js', ns: 'FabToken',
    opens: { openTokenCard: 'over' } },
  pad: { path: 'kits/fab-pad.js', ns: 'FabPad',
    rests: ['lowerPad'],
    opens: { raisePad: 'over' } },
  tuck: { path: 'kits/fab-tuck.js', ns: 'FabTuck',
    doors: ['hide', 'padUp', 'untuck', '_makeWay'] },
  dock: { path: 'kits/fab-dock.js', ns: 'FabDock',
    doors: ['_lookWatch'],
    rests: ['_endWalk', '_flipFrom', '_liftDocks'] },
  crash: { path: 'kits/fab-crash.js', ns: 'FabCrash',
    doors: ['_reportUnfinished'] },
  page: { path: 'kits/fab-page.js', ns: 'FabPage', needs: ['new', 'refs', 'links', 'inspect'],
    doors: ['loadFloorBranches'] },
  new: { path: 'kits/fab-new.js', ns: 'FabNew', needs: ['links', 'finds'],
    doors: ['loadPages', 'loadRecent', '_recentActivity'],
    rests: ['_floorAtApply'],
    opens: { pushTipToggle: 'over' } },
  search: { path: 'kits/fab-search.js', ns: 'FabSearch', needs: ['links', 'floor'],
    doors: ['floorSearchShown'],
    opens: { floorSearchOpen: 'floor', floorFilesOpen: 'floor' } },
  links: { path: 'kits/fab-links.js', ns: 'FabLinks' },
  finds: { path: 'kits/fab-finds.js', ns: 'FabFinds', needs: ['links'],
    rests: ['findTipShut'] },
};
// The kit that draws each floor panel tab that has one. FLOOR_PARTS has the rest,
// but for Traffic, Console and Peek, which kits/fab-floor.js gives a place.
const FLOOR_KIT = { branches: 'page', new: 'new', search: 'search', stage: 'stage', notes: 'notes', probe: 'probe' };
// Where a kit's markup goes: a marker its markup is drawn after, once (_seat).
// `when` is what it waits for besides the kit, a term ending in &&.
const FAB_SEAT = (name, when = '') => `<template data-fab-seat="${name}" x-effect="${when}_seat($el, partSeats.${name})"></template>`;
// `fn` once the next frame is painted, or at once in a page no one is looking at,
// which gets no frames.
const whenPainted = (fn) => { if (document.visibilityState === 'visible') requestAnimationFrame(() => setTimeout(fn)); else fn(); };
let HOUR = null;   // the clock's formatter
// The window's width and height, read as this file runs and again after a resize.
// Read while the page is being built, either has it all laid out on the spot.
let wide = window.innerWidth, high = window.innerHeight;
window.addEventListener?.('resize', () => { wide = high = 0; });
const windowWidth = () => wide ||= window.innerWidth;
// `fn` when the browser has nothing else to do, or a moment later where it
// cannot say (Safari has no requestIdleCallback).
const whenIdle = (fn) => { if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(fn); else setTimeout(fn, 200); };
// THE FLOOR TABS IN FILES OF THEIR OWN. A tab named here keeps its markup, state
// and methods in `file`, an Alpine component (`data`) that registers itself and
// sets window.__floorParts[key]. The first time its page is drawn (_floorDraw,
// kits/fab-floor.js) the file is loaded and the component mounted in the page's
// box by x-if, its `template` seated by x-html, which walks what it seats where an
// init() that sets innerHTML in an x-if clone is not. The component's methods run
// in the panel's scope, which Alpine merges in, and one that the panel's ring and
// spinner serve hands them a handle (floorPartHandle): `refresh(auto)` for a tap
// of the ring or the clock's tick, `busy()` for the spinner, and, on the Prompts
// tab's page, `note()` for what the switch's row says of the rows: their age while
// they are not known to be current, and why a read of them failed. `needs` names
// the kit (FAB_KITS) whose members the tab calls. A component reads as its tab
// comes into view on the track; `load` is that same read, which the page box calls
// when the tab shows in the dock.
const FLOOR_PARTS = {
  finds: { file: 'alpineComponents/floor-finds.js', data: 'floorFindsTab', needs: 'finds', load: 'loadFloorFinds' },
  threads: { file: 'alpineComponents/floor-threads.js', data: 'floorThreadsTab', needs: 'finds', load: 'loadFloorThreads' },
  matters: { file: 'alpineComponents/floor-matters.js', data: 'floorMattersTab', needs: 'finds', load: 'loadMatters' },
  questions: { file: 'alpineComponents/floor-questions.js', data: 'floorQuestionsTab', needs: 'finds', load: 'loadFloorQuestions' },
  prompts: { file: 'alpineComponents/floor-prompts.js', data: 'floorPromptsTab', needs: 'finds', load: 'loadFloorPrompts' },
  standing: { file: 'alpineComponents/floor-standing.js', data: 'floorStandingTab', needs: 'new', load: 'loadStanding' },
};
const FLOOR_TOOLS = [
  { key: 'console', label: 'Console', icon: 'ph-terminal-window', click: "openFloor('console')", extra: FLOOR_EXTRA.console, attrs: 'data-fab-bottom-console' },
  { key: 'probe',   label: 'Probe',   icon: 'ph-pulse',           click: 'openProbe()',          extra: '',                  attrs: 'data-fab-bottom-probe' },
  { key: 'notes',   label: 'Notes',   icon: 'ph-note-pencil',     click: 'openNotes()',          extra: FLOOR_EXTRA.notes,   attrs: FLOOR_EXTRA.notesAttrs },
  { key: 'peek',    label: 'Peek',    icon: 'ph-crosshair',       click: "peekHosted ? (bottom = 'peek') : openPeek()", extra: '', attrs: 'data-fab-bottom-peek' },
];
// THE STANDING FOOTER. Put away, the floor panel keeps its header in view along
// the foot of the window: a tap on its bare ground, or a drag up, opens the panel.
// ?footer=0 on the page's address hides it for that load (fabFooterOn).
// FOOTER_TOOLS are the panel footer's tools the put-away header carries at its
// right, in this order. The closed panel stands lifted by the header's height and
// the safe area, and the page is padded by as much (_footerPad), so no row sits
// under it.
const FOOTER_ON = true;
const FOOTER_TOOLS = ['console', 'notes'];
const FOOTER_LIFT = 'translate-y-[calc(100%-1.625rem-env(safe-area-inset-bottom))] pointer-coarse:translate-y-[calc(100%-1.875rem-env(safe-area-inset-bottom))]';
const FOOTER_CLEAR = 'bottom-[calc(1.625rem+env(safe-area-inset-bottom))] pointer-coarse:bottom-[calc(1.875rem+env(safe-area-inset-bottom))]';
// The put-away header's tools, as buttons in the header's colors. Put away, the
// header stands 4px taller than the open panel's (26px, 30px on a touch screen) and
// its text is a step larger: the header's :class and FOOTER_PILL carry the sizes.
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
  floorViews: FLOOR_SHOWN.map(({ key, label }) => ({ key, label })),
  homes: FLOOR_HOMES, homeOf: floorHomeOf, pageIdent: floorPageIdent,
  floorTools: FLOOR_TOOLS.map(({ key, label, icon }) => ({ key, label, icon })),
  kits: Object.values(FAB_KITS).map(k => k.path), seat: FAB_SEAT, footBtn: () => FOOT_BTN,
  floor: { parts: FLOOR_PARTS, kits: FLOOR_KIT, views: FLOOR_SHOWN, activity: ACTIVITY, lists: FLOOR_LISTS, tools: FLOOR_TOOLS }, whenPainted, whenIdle,
};
const FLOOR_BTN = "relative shrink-0 size-5 pointer-coarse:size-6 grid place-items-center rounded-full cursor-pointer text-blue-100 hover:bg-blue-50/15 hover:text-blue-50 disabled:opacity-40 disabled:cursor-default before:absolute before:-inset-px pointer-coarse:before:-inset-2.5 before:content-['']";
// A verb on the light footer: FLOOR_BTN's shape in the footer's colors.
const FOOT_BTN = "relative shrink-0 size-4 pointer-coarse:size-5 grid place-items-center rounded-full cursor-pointer text-base-content/60 hover:bg-base-content/10 hover:text-base-content disabled:opacity-40 disabled:cursor-default before:absolute before:-inset-0.5 pointer-coarse:before:-inset-3 before:content-['']";

// Registered at once when Alpine is already running (gh-boot loads this file after a
// page's own chain), and on alpine:init otherwise. A component registered late is
// fine: gh-boot mounts the launcher with initTree after the registration lands.
const registerFab = function() {
  Alpine.data('fab', function() {
    // `missed`, what moved under the open sidebar while some kits were still out. A
    // move made while it is closed owes them nothing: opening it reads the view it is
    // on. `turns`, the last opening asked for in each place (FAB_KITS, `opens`), and
    // `gone`, this launcher has been taken down.
    const turns = {};
    let missed = null, gone = false, noteT = 0;
    // Every listener and observer the launcher puts on the page goes with it (destroy).
    const off = new AbortController();
    const on = (target, type, fn, opts) => target.addEventListener(type, fn, { ...opts, signal: off.signal });
    const onSigns = (doc, attributeFilter, fn) => {
      if (gone) return;
      const o = new MutationObserver(fn);
      o.observe(doc.documentElement, { attributes: true, attributeFilter });
      off.signal.addEventListener('abort', () => o.disconnect());
    };
    const reads = new Map();   // the reads under way (_oneRead)
    const own = {
      description: 'Draggable floating button and view-mode indicator: its launcher marks a view rendered off the default branch or without a token, and opens a drawer whose tabs report what this page is, how it was delivered, and what it says, and take a note on it. The full account is docs/fab.md.',

      template: `
        <!-- THE TUCK'S MOTION (stow, below). While the launcher travels into the corner or
             back out of it, the wrapper keeps its own place and a transform carries the
             disc to the handle's spot at the handle's size; only once it has arrived does
             the wrapper move to the corner and the handle show. -->
        <div :style="wrapStyle"
             :class="(embedded ? '!z-[2147483100] ' : '')
                     + (padNudge ? 'transition-transform duration-200 ease-out motion-reduce:transition-none ' : '')
                     + (flipGo || dropGlide || dropShift ? 'transition-transform duration-300 ease-out motion-reduce:transition-none ' : '')
                     + (stow === 'out' ? 'transition-[transform,opacity] duration-200 ease-in opacity-0 motion-reduce:transition-none'
                     : stow === 'at' ? 'opacity-0'
                     : stow === 'back' ? 'transition-[transform,opacity] duration-300 ease-out motion-reduce:transition-none'
                     : (tuckNow ? '!bottom-0 !right-0' : ''))"
             data-dom-shot-ignore data-fab-wrap data-drop-reach="144"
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
          <!-- ABOVE WHAT IT CONTROLS, which is why the wrapper's z-index is a raw number.
               kits/annotate.js mounts its card at 2147482600, which on a phone covers the
               launcher's corner; and the swipe deck's takeover (z-70) shows a file the
               sidebar describes, so the way to the sidebar stays over it. -->
          <!-- Its icon and color are the always-on mode indicator: the neutral sidebar mark
               while the view is at the default branch, a warning-tinted disc when it is
               rendered off it (a toss or a ?use= lib pin at some other ref). A toss at main is
               main, so it reads neutral. -->
          <!-- A LIVE SELECTION LIGHTS THE LAUNCHER: the highlighter replaces the mark and the
               disc wears a ring in its own tint, and a tap then opens the composer on the
               passage. Nothing is drawn at the words, since on a phone the platform's own
               callout lands on them, and on a desktop most selections are made to copy. The
               tint stays the view's (warning off the default branch), mixed into the page's
               base colour rather than laid over it, so nothing on the page shows through. -->
          ${FAB_SEAT('ears')}
          <!-- LIT AS A DROP TARGET while a link drag is in flight: an info ring, the info
               glyph, and a larger disc once the pointer is over it. A drop here opens the
               reception card in the floor panel (receiveDrop): what the link is, what the app
               found for it, and the ears' choices again. -->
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
                 + (embedded ? ' !size-10 !rounded-xl !border-transparent !bg-transparent hover:!bg-base-200/80 !cursor-pointer' : '')">
            <!-- THE PRESS CUE: a ring that closes onto the disc while a press is held still,
                 landing as the long press fires and the ring of circles opens. Its delay and
                 duration sum to LONG_PRESS (750ms, held together by node/test/fab-radial.test.mjs),
                 and the delay keeps an ordinary tap from showing it at all. -->
            <span aria-hidden="true" data-fab-press-cue
                  class="pointer-events-none absolute -inset-1.5 rounded-[20px] border-2 border-primary ease-linear motion-reduce:transition-none"
                  :class="lpCue ? 'opacity-100 scale-100 transition-[opacity,transform] duration-[550ms] delay-[200ms]' : 'opacity-0 scale-[1.4] transition-opacity duration-100'"></span>
            <i class="text-2xl transition-colors"
               :class="[linkDrop ? 'ph ph-info' : padAim ? 'ph ph-arrows-out-cardinal' : selOffer ? 'ph ph-highlighter' : (offRef ? 'ph ph-disc' : 'ph ph-sidebar-simple'),
                        offRef ? 'text-[color-mix(in_oklab,var(--color-warning)_72%,var(--color-base-content))]'
                               : (open || selOffer || linkDrop ? 'text-primary' : 'text-primary/40 group-hover:text-primary/70')]"></i>
            <!-- NO TOKEN, said on the one control that is always on screen: the reads that need
                 one are the private ones, and a page can paint a long way before it makes one. A
                 badge in a corner of its own rather than a tint, since the launcher's colour says
                 the view is off the default branch. Inside the disc, so it travels with it. -->
            <button type="button" x-show="!hasToken &amp;&amp; !embedded" x-cloak data-fab-token-badge
                    @pointerdown.stop @pointerup.stop @click.stop="openTokenCard()"
                    class="absolute -top-1 -right-1 size-5 rounded-full bg-error text-error-content flex items-center justify-center shadow ring-2 ring-[var(--color-base-100)] before:absolute before:-inset-2 before:content-['']"
                    aria-label="No GitHub token in this browser: paste one"
                    data-title-tip="No GitHub token in this browser. Tap to paste one.">
              <i class="ph ph-key text-[11px]"></i>
            </button>
          </div>
          ${FAB_SEAT('tab')}
          ${FAB_SEAT('newer')}
          <!-- A WALKTHROUGH IS ON OFFER: the page in view declares one for look links
               (pageWalks). A tap starts the page's first, the ring's walkthrough circle
               offering each. Hidden while the launcher is in a walkthrough's dock, tucked, or
               wearing the arrow pad. -->
          <button type="button" x-show="pageWalks.length &amp;&amp; !embedded &amp;&amp; !tuckNow &amp;&amp; !padOn" x-cloak data-fab-walk-badge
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

        <!-- THE FLOOR PANEL: the FAB's second surface, a band along the foot of the window as
             the sidebar is a band along its right edge (its code and data attributes keep an
             older word, bottom). It holds what is read or written beside the page: the
             subjects (FLOOR_VIEWS), the console, and, once started, Peek's readings, the
             probe's and the note composer. It always spans the window's width, and its header
             is the handle that sets its height, kept in this browser. The launcher is drawn
             over it: no page makes room for the FAB. On a phone the panel and the sidebar take
             turns, since the sidebar is nearly the window's width; wider, an open sidebar ends
             at the panel's top edge.
             Above Peek's tap cover (2147482800, kits/peek.js), so its own controls take taps
             while Peek is on, and under the launcher. It slides by class inside a clipping
             layer rather than by x-show: a reopen during x-show's closing transition makes
             Alpine reject a promise it catches only a tick later, which kits/console.js would
             record in this panel as an error. -->
        ${FAB_SEAT('push')}
        <div class="fixed inset-0 z-[2147482850] overflow-hidden pointer-events-none" data-fab-bottom-viewport
             :style="noteViewport ? { top: noteViewport.top + 'px', height: noteViewport.height + 'px', bottom: 'auto' } : {}">
        ${FAB_SEAT('rise')}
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
          ${FAB_SEAT('face')}
          <!-- THE HEADER, a dark blue band in every theme, so the panel's edge reads at a
               glance. It is 22px tall and 26px on a touch screen, where its controls still take
               taps across 44px or more: a pill is 20px with a hit area 12px past it on each side,
               the views strip reaches 10px past the band so it does not clip those, a button is
               24px with 10px more all round, and the header sits above the panel's body (z-10).
               It is also the panel's handle: a vertical drag sets the height and a fling down
               puts the panel away, once the pointer has moved 6px more up or down than sideways
               (floorDragAt), so a tap stays a tap; sideways, the pills scroll. The grip at its
               top edge, drawn only under keyboard focus, takes the arrow keys. -->
          <!-- PUT AWAY, the header is the footer: the views' pills open the panel on their
               view, its bare ground and the caret open it where it was last, a drag up pulls it
               open, and FOOTER_TOOLS stand at its right in place of the open panel's verbs. While
               the launcher is tucked into the corner, the header ends short of the tab. -->
          <div data-fab-bottom-head @pointerenter="if ($event.pointerType !== 'touch') floorPrebuild()" @focusin="floorPrebuild()" @pointerdown="floorPress($event)" @click="floorTap($event)"
               class="relative z-10 shrink-0 flex items-stretch gap-1 pl-2 bg-blue-900 text-blue-50 select-none touch-pan-x cursor-ns-resize"
               :class="(!bottom &amp;&amp; footerOn ? 'h-6.5 pointer-coarse:h-7.5 text-sm ' : 'h-5.5 pointer-coarse:h-6.5 text-xs ') + (!bottom &amp;&amp; tuckNow ? 'pr-7' : 'pr-0.5')">
            <div role="separator" tabindex="0" aria-orientation="horizontal" aria-label="Height of the floor panel"
                 aria-valuemin="15" aria-valuemax="85" :aria-valuenow="Math.round(bottomPct)"
                 @keydown="floorKey($event)" data-fab-floor-grip
                 class="absolute left-1/2 -translate-x-1/2 top-[3px] h-[3px] w-9 rounded-full bg-blue-200 opacity-0 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-50"></div>
            <!-- THE PANEL'S CLOCK: local time to the minute, the ring that times the next read
                 (kits/fab-floor.js) and the age of the newest push (kits/fab-new.js). It ticks
                 once a second while the header shows (everyTick). -->
            <template x-if="clockOn">
              <span class="sr-only" aria-hidden="true" data-fab-clock-tick
                    x-init="everyTick($el, 1000, () => clockTick())"></span>
            </template>
            <span class="shrink-0 flex items-center gap-1.5 font-mono tabular-nums whitespace-nowrap text-blue-200" data-fab-panel-clock>
              <span x-text="clockTime" class="min-w-[8ch]" data-title-tip="Local time" data-fab-floor-time></span>
              <span class="flex min-w-3.5">${FAB_SEAT('floorRing')}</span>
              ${FAB_SEAT('pushAge')}
            </span>
            <!-- THE VIEWS, as named pills on one line that scrolls sideways
                 when they outgrow it; the strip's end fades, the cue that
                 more follow. The view showing scrolls into reach when another
                 surface opens it (_bottomChanged). -->
            <div class="flex-1 min-w-0 pointer-coarse:-my-2.5 pointer-coarse:py-2.5 flex items-stretch gap-0.5 overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden pr-5 [mask-image:linear-gradient(to_right,black_calc(100%-1.25rem),transparent)]"
                 role="tablist" aria-label="Floor panel views" data-fab-bottom-tabs>
              ${FLOOR_SHOWN.map(FLOOR_PILL).join('')}
            </div>
            <div class="shrink-0 flex items-center gap-0.5 pointer-coarse:gap-2">
              <!-- HOME ON MAIN, while this view runs off the default branch (offRef): the deployed
                   app at main, which changes the view and the ref at once. -->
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
          <!-- THE PANEL'S BODY, its pages and its footer of tools, is a file of its
               own (kits/fab-floor.js), read as the pointer reaches the header
               or the panel opens, and drawn then. -->
          <template x-if="bottom &amp;&amp; !partIn.floor"><div class="p-3 text-sm text-base-content/50" x-text="partErr.floor || 'Loading…'" data-fab-floor-wait></div></template>
          ${FAB_SEAT('floor', '(bottom || bottomBuilt || floorRise) &amp;&amp; ')}
        </div>
        </div>

        <!-- THE SIDEBAR, inside a layer that clips it to the window. Closed, it stands
             off-screen to the right, and a fixed element is not clipped by the body's
             overflow, so on a phone it would widen the layout viewport and draw the whole page
             small. Above the swipe deck's takeover (z-70), whose file it describes, and below
             the launcher. -->
        <div class="fixed inset-0 z-[75] overflow-hidden pointer-events-none" data-fab-viewport>
        <!-- On sm and wider, while the floor panel is up, the drawer ends
             at the panel's top edge (--fab-floor, the splitter's height),
             since the panel spans the window's width. -->
        <div class="absolute inset-y-0 right-0 flex flex-col transition-transform duration-300 ease-out pointer-events-none"
             :class="(open ? 'translate-x-0' : 'translate-x-full') + (bottom ? ' sm:bottom-[var(--fab-floor)]' : footerOn ? ' ${FOOTER_CLEAR}' : '')"
             :style="{ '--fab-floor': bottomPct + '%' }"
             style="width: 22rem; max-width: 92vw;">
          <!-- overscroll-contain on the sidebar as well as on each pane inside it: a scroll that
               reaches its end must not hand the rest to the document, which in a sheet-presented
               in-app browser is the gesture that dismisses the sheet. -->
          <!-- Built on the FIRST OPEN, not at mount: the launcher is on every
               page, the drawer on few of them, and its body is a file of its
               own (kits/fab-drawer.js), loaded then. -->
          <div x-show="opened &amp;&amp; !partIn.drawer" x-cloak data-fab-drawer-wait
               class="flex-1 min-h-0 bg-base-100 border-l border-base-300 shadow-2xl pointer-events-auto p-3 text-sm text-base-content/50" x-text="partErr.drawer || 'Loading…'"></div>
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
      // floorRise: the shut panel is up for a link drag (kits/fab-drop.js, "THE
      // FLOOR PANEL IS A DROP TARGET" says when). It is not `bottom`, so the
      // reader's saved state and tab stay as they were. _floorCaught: a link
      // was let go in the risen panel, which stays up for what it staged.
      floorRise: false,
      // THE LAUNCHER COMES TO THE DROP: while a link drag is in flight and no page zone
      // or field takes it, the launcher glides to the viewport's centre, so a drop does
      // not mean carrying the link to its corner. dropShift is the offset from its resting
      // place, read once at the drag's start and added to wrapStyle while dropCentred; x
      // and y never change. It returns when the drag ends or a zone takes it, unless the
      // pointer is already on the wheel. dropGlide holds the transition for the trip either
      // way.
      dropShift: null, dropGlide: false, _dropGlideT: 0,
      get dropCentred() { return !!this.dropShift && this.linkDrop && (!this.linkQuiet || this.linkOver); },
      _readDropShift() {
        this.dropShift = null;
        if (this.docked || this.drawerDocked || this.tuckNow || this.stow) return;
        const r = this._wrapRect();
        if (!r || !r.width) return;
        this.dropShift = { dx: window.innerWidth / 2 - (r.left + r.width / 2), dy: window.innerHeight / 2 - (r.top + r.height / 2) };
      },
      _glideDrop() {
        this.dropGlide = true;
        clearTimeout(this._dropGlideT);
        this._dropGlideT = setTimeout(() => { this.dropGlide = false; }, 320);
      },
      dropCard: null,
      // A LINK DRAGGED OVER A PAGE OUTSIDE THE APP, over this document or a
      // same-origin frame in it, loads the kit that hears it from then on
      // (kits/fab-drop.js, receptionWire). The drag's first moves carry the wait.
      _linkAwait(win) {
        try { on(win, 'dragenter', (e) => { if (Array.from(e.dataTransfer?.types || []).includes('text/uri-list')) this.openPart('drop'); }, { capture: true }); } catch (e) { /* cross-origin: its drags stay its own */ }
      },
      closeDropWheel() { this.linkOver = false; this.dropAim = ''; },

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
      // Whether a probe is on the watched view: a copy, taken as the ring opens and when
      // it changes, since `probeOn` reads another window's Probe, which Alpine cannot
      // track, so a label bound to it renders once and then lies.
      probeArmed: false,
      // `probeHeld` puts the pause key's state on its own glyph. `hasToken`
      // decides which verb the send button is, since it has to be known before
      // the tap: iOS spends the gesture on the first await, so a share offered
      // after a failed filing is refused.
      probeHeld: false,
      // The Snapshot row's note, handed to the kit as it is typed so the
      // reading previews it and a filed snapshot carries it.
      probeNote: '',
      // Whether this browser holds a GitHub token. True until init reads it, so a badge
      // never flashes on a page that has one.
      hasToken: true,
            // The branch a pinned toss named (toss-render stamps it on the subject);
      // '' for any other subject, which then asks GitHub for an open PR.
      subjectBranch: '',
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
      // How far the launcher's home stands above the window's foot: while the floor panel
      // is open, the panel's height, so the disc rests HOME px above its header and never
      // over a tab's rows; while it is closed, footerLift.
      get launchLift() {
        if (!this.bottom) return this.footerLift;
        return Math.round(this.winH * this.bottomPct / 100);
      },
      // The window's height, kept as it turns or is resized.
      winH: high || window.innerHeight || 0,
      // The --fab-bottom a page framed by this renderer sets for its own
      // launcher (toss-render.html, announceMark), '' for none: the disc rests
      // on it, and on the footer under it, while the floor panel is closed.
      subjectFoot: '',
      // Counts a page's changes to its own --fab-bottom, which the style below reads
      // again on each: the page says so with the window event 'web-tools:foot'.
      footTick: 0,
      peekHosted: false,
      // The tab the panel showed last, which the menu's Panel label reopens.
      bottomLast: '',
      // The Notes tab shows the composer, or the annotator's card once an
      // aim has docked it there (annDocked); the toolbar switches the two.
      notesView: 'compose',
      annDocked: false,
      // The New page's body, for a host outside this component: its seat, which
      // draws the list (PAGES_BODY, kits/fab-new.js) once the kit has joined.
      pagesBody: FAB_SEAT('new'),
                        // The panel header's clock: a timestamp a one-second tick moves while
      // the panel is up, which every clock reading below derives from.
      clockNow: Date.now(),
      clockOn: false,
      _clockFrom: 0,
      pushTip: null,
      recentLoading: false,
      recentAt: 0,
      recentOpened: '',
      // THE ADDRESSED FILTER on the New list, set by the app from
      // &floor.session= (app/index.html, readFloorParams): one claude.ai
      // session's work, open or landed, by its cloud id, or '' for everyone's.
      pagesSession: '',
      get consoleOpen() { return this.bottom === 'console'; },
      set consoleOpen(v) {
        if (v) this.openFloor('console');
        else if (this.bottom === 'console') this.bottom = this.peekHosted ? 'peek' : this.probeArmed ? 'probe' : '';
      },
      // Render leads and opens first; About's content sits under its guide.
      activeTab: 'render',
      // About shares one composer with page and selected-record notes.
      noteQuote: '', noteText: '', noteTarget: null, noteMsg: '', noteError: false, noteVote: '',
      noteScope: 'item', noteDraftKey: '', noteDrafts: {},
      noteViewport: null,
      noteItems: [], notesList: [], noteLoaded: false, noteLoading: false, noteSaving: false, noteEpoch: 0,

      TABS: FAB_SIDEBAR_TABS,

      // The sidebar's first content on the tab it opens on or is turned to.
      _timeTab() {
        window.__loadPlace?.('sidebar: ' + this.activeTab, () => this.$root.querySelector('[data-fab-pane="' + this.activeTab + '"]'));
      },
      setTab(key) {
        this.activeTab = key;
        this._timeTab();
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

      // The page's selection as this press found it, cloned: a live Range keeps the
      // page's own nodes alive and moves under a re-render, and all this needs is the
      // text. Null when nothing was selected.
      _selSnap: null,

      _grabSelection() {
        this._selSnap = null;
        try {
          const sel = this._subjectWin().getSelection();
          if (sel && sel.rangeCount && !sel.isCollapsed) {
            const frag = sel.getRangeAt(0).cloneContents();
            if ((frag.textContent || '').trim()) this._selSnap = frag;
          }
        } catch { /* a cross-origin or detached view has no selection to read */ }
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
      // Whether the subject lives in a frame (a toss) or in this document (a file deck
      // slide). What reaches into the subject keys on this rather than on `viaToss`.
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
      outMsg: '', outError: '',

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
        // The sidebar's body is built when `open` goes true, however it was opened, so its
        // file and the picker's are asked for off the same signal.
        this.$watch('open', (v) => {
          this.noteViewportFit();
          if (v) {
            this.openPart('drawer');
            this.ensurePicker();
            this._requestBridgeRegistration();
            this._syncDrawerSlot(true);
            if (typeof this.loadAllowances === 'function') this.loadAllowances();
            if (this.activeTab === 'render') this.openAbout();
            else {
              if (this.activeTab === 'inspect') this.openInspect();
              // The Notes pill counts this page's notes on any tab.
              if (!this.noteLoaded) this.loadNoteItems();
            }
          } else {
            this._clearDrawerSlot(true);
          }
        });
        this.$watch('partIn.drawer', (ok) => { if (ok && this.open) this._syncDrawerSlot(true); });
        this.$watch('bottom', (now, was) => { if (now) { this.floorRelease(); this.bottomLast = now; } this._bottomChanged(now, was); if (!now !== !was) this._liftDocks(!!now || this.footerOn); if (this.open) this._syncDrawerSlot(false); });
        // THE PANEL'S BODY IS BUILT WHEN THE READER REACHES FOR IT: on the first open, or
        // once the pointer or focus enters the footer strip (floorPrebuild), which gives a
        // tap a head start. Once built it stays, so its tabs keep their state and their
        // reads. At idle, where the standing footer shows, the launcher's classes are primed
        // for a page that compiles Tailwind in the browser; and the body's file is read,
        // not drawn, on a page that reads this one by address, where a tap would wait for
        // it. A pre-build holds both.
        whenIdle(() => {
          if (gone || !this.footerOn) return;
          this.$nextTick(() => { if (!gone) this._primeClasses(); });
          if (window.__ghFiles?.['lib/alpineComponents/fab.js']?.inlined === false) this.openPart('floor');
        });
        on(window, 'web-tools:foot', () => { this.footTick++; });
        on(window, 'resize', () => { this.winH = window.innerHeight || 0; if (this._padWas != null) this._footerPad(); if (this.open) this._syncDrawerSlot(false); });
        // A walkthrough's dock is kept clear of the panel by its kit, which does so as
        // it joins.
        on(window, 'look:start', () => { if (this.partIn.dock) this._liftDocks(true); else this.openPart('dock'); });
        on(window, 'wt:bridge-registration', () => this._syncBridgeUrl());
        onSigns(document, ['data-wt-bridge-registered-url'], () => this._syncBridgeUrl());
        this._requestBridgeRegistration();
        // A page rendered inside an iframe does not get its own fab either: the top window's
        // owns the viewport. Cross-origin top access throws; treat that as framed too. Opt
        // back in with data-allow-framed on the mount.
        let framed = false;
        try { framed = window.self !== window.top; } catch (e) { framed = true; }
        if (framed && !('allowFramed' in (this.$root.dataset || {}))) { this.hosted = true; return; }
        // The hard refresh, which the app's State view asks for too. And the title-tip kit,
        // for the legends in the sidebar's panes: it is delegated, so it reaches panes drawn
        // later. After the two guards above, so a fab that declines to mount asks for nothing.
        this._selfLoad('kits/title-tip.js', () => !!window.TitleTip);
        on(document, 'web-tools:hard-refresh', () => this.hardRefresh());
        on(window, 'mark-pad', (e) => { const up = !!e.detail?.shown; if (up || this.partIn.tuck) this.padUp(up); });
        // A LINK DRAG IN FLIGHT LIGHTS THE LAUNCHER AS A DROP TARGET. The app announces one
        // (kits/shell-intake.js, noteLinkDrag), over its own document and over any page it frames;
        // off the app the launcher announces for itself (receptionWire, kits/fab-drop.js).
        // `stay`: the drag is seen only over the launcher (a page framed without same-origin
        // hides the rest), so it lights where it stands rather than gliding out from under
        // the pointer.
        on(window, 'web-tools:link-drag', (e) => {
          const was = this.linkDrop, centred = this.dropCentred, aim = this.dropAim;
          if (e.detail?.active && !was) { this._radialRecede(); if (e.detail?.stay) this.dropShift = null; else this._readDropShift(); this._askDropButtons(); }
          this.linkDrop = !!e.detail?.active;
          this.linkQuiet = !!e.detail?.quiet;
          if (this.linkDrop && !was) this.readDropDir();
          if (!this.linkDrop) { this.closeDropWheel(); this.dropShift = null; this.floorOver = false; this.floorSink(120); }
          if (!this.linkDrop && was) this._radialReturn(!!aim);
          if (centred !== this.dropCentred) this._glideDrop();
        });
        on(window, 'message', (e) => this._dropButtonsHeard(e));
        this._linkAwait(window);
        document.querySelectorAll('iframe').forEach(f => this._linkAwait(f.contentWindow));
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
        on(document, 'visibilitychange', () => {
          if (document.visibilityState !== 'visible') return;
          if (!this._awaitingToken) return;
          this._awaitingToken = false;
          this.hasToken = this._readToken();
          if (!this.hasToken) this.openTokenCard();
        });
        on(window, 'web-tools:token-changed', () => {
          this.hasToken = this._readToken();
          this._kitsTell('tokenChanged');
        });
        // Ask for the sidebar from anywhere, including from inside a toss frame, which calls
        // up to this window. The swipe deck's header does: on a desktop the deck is a centred
        // panel and the launcher reads as belonging to the page behind it.
        on(window, 'web-tools:open-drawer', (e) => {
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
        });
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
        if (this.footerOn) this._footerRoom();
        window.mountTemplate(this, this.template, () => {
          if (!this.footerOn) return;
          this.$nextTick(() => { this._footerPad(); this.panelClock(true); });
        });
        // The one listener this component arms on the host document, and it
        // is armed on purpose: see _watchSelection.
        this._watchSelection(document);
        this.infer();
        this.shellRepo = this.repo; this.shellPath = this.path; this.shellRef = this.ref;
        // A top-level page that has not loaded the address kit gets it, and
        // the subject is named from its address once it lands (_topAddress).
        if (window.__tossTop && !window.RepoAddress && window.gh?.load) {
          this._selfLoad('kits/repo-address.js', () => !!window.RepoAddress).then(() => {
            const t = this._topAddress();
            if (t) { this.repo = this.shellRepo = t.repo; this.path = this.shellPath = t.path; }
          });
        }
        this.frameRef = this.ref || 'main';
        this._restoreDrawer();
        // Adopt the rendered subject when hosted inside toss-render: the
        // shell stamps window.__tossSubject per render and fires the event.
        // A trail the last page left is taken at once, before a tap here can
        // start one of its own, and reported once adoptSubject below has run,
        // so the report can say what this launcher was pointed at. A page the
        // reader leaves takes its trail with it: only one that died leaves one.
        let left = null;
        try { left = localStorage.getItem('fab:step'); } catch { }
        this._crumbDone();
        if (left) setTimeout(() => { if (!gone) this._reportUnfinished(left); }, 1200);
        on(window, 'pagehide', this._crumbDone);
        on(window, 'toss-subject', () => this.adoptSubject());
        // A FRAME THAT LOADS MAY CARRY THE SUBJECT, as the app's hosted view does: its
        // renderer announces in its own window. So each iframe's load, and each announcement
        // inside one, reads the layers again, and the launcher takes the ref's colour before
        // the sidebar is opened. `load` does not bubble, so it is caught on the way down.
        on(document, 'load', (e) => {
          const f = e.target;
          if (!f || f.tagName !== 'IFRAME') return;
          try {
            const w = f.contentWindow;
            this._linkAwait(w);
            if (w && !w.__fabLayerWatch) { w.__fabLayerWatch = true; w.addEventListener('toss-subject', () => this.refreshLayers()); }
          } catch (err) { /* cross-origin: the walk marks it sealed */ }
          this.refreshLayers();
        }, { capture: true });
        // Notes read or written elsewhere on the page are this page's too: the
        // Notes tool counts them.
        on(window, 'notes:changed', (e) => {
          if (e.detail?.repo === this.noteRegistry() && this.hasToken) this.notesHeard(e.detail.notes);
        });
        this.adoptSubject();
        this.refreshLayers();
        this._probeFromAddress();
        this._offMain();
        // The walkthrough badge reads the page's declaration now and again
        // once a framed page has had time to arrive.
        this.readPageWalks();
        setTimeout(() => this.readPageWalks(), 1500);
        // What the page logged, for the console tool's count and its plain list: from the
        // retention kit (kits/console.js), else from gh-api's raw __consoleLogs and its
        // event. The newest CONSOLE_CAP are kept, since a console read after a failure is
        // read from the bottom.
        const cap = () => {
          const over = this.consoleLogs.length - this.CONSOLE_CAP;
          if (over > 0) { this.consoleLogs.splice(0, over); this.consoleDropped += over; }
        };
        const heard = ({ level, msg, time }) => { this.consoleLogs.push({ level, msg, time }); cap(); this.scrollConsole(); };
        if (window.consoleKit) {
          this._offConsole = console.subscribe(e => {
            if (e.clear) { this.consoleLogs = []; this.consoleDropped = 0; } else heard(e);
          });
        } else {
          this.consoleLogs = [...(window.__consoleLogs || [])];
          cap();
          on(window, 'consolelog', (e) => heard(e.detail));
        }
        // The drawer body exists from the first open on (template x-if on
        // `opened`); what needs its DOM (the console panel's host) mounts then.
        this.$watch('open', v => { if (v) this.opened = true; });
        if (this.open) this.opened = true;
        // The page pill names the page in view from here on.
        this._pageIdentWatch();
        for (const key of Object.keys(FAB_KITS)) this.joinPart(key);   // those here already
      },

      destroy() {
        if (this.footerOn) this._footerPad(false);
        this._kitsTell('left');
        gone = true;
        this.joinPart = () => false;   // a kit still on its way joins nothing
        off.abort();
        this._offConsole?.();
        cancelAnimationFrame(this._drawerSlotRaf);
        clearTimeout(this._drawerSlotTimer);
        clearTimeout(this._pageIdentT);
        this.$root?.removeAttribute('data-web-tools-fab');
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
      // `u` is short for url.
      _TOSS_MODES: ['gh', 'gz', 'html', 'url', 'u'],

      // The routed subject, read from the address when the renderer did not stamp one: a
      // toss of a #data= file is that file, not the page that shows it. It only has to
      // tell a route key from one of toss-render's own, the list above.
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
        // In a readable toss the page a reader selects text on is the subject frame's, so
        // its document is watched as well. The frame's load is watched too, because the
        // renderer announces a subject as it starts the frame's load, and a launcher already
        // up reads the document being replaced.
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
        // `local` is the subject with no repo: a pasted payload the shell is showing through
        // a renderer. Without it the sidebar would name the renderer's page as the subject.
        if (s && (s.repo || s.local)) {
          this.viaToss = true;
          this.subjectLocal = !!s.local;
          this.subjectLabel = s.label || '';
          this.repo = s.repo || '';
          this.path = s.path || '';
          this.ref = s.ref || '';   // none is the default branch, whatever its name is read to be
          this.subjectBranch = s.branch || '';
          // A ROUTED subject is a file the renderer could not show as a page,
          // so an app is showing it instead: `route` is the door it came
          // through and `via` is the app. Everything the drawer says about
          // WHAT you are looking at follows the file above; the take grid,
          // which reaches into the frame's dom for real, follows `via`.
          this.subjectRoute = s.route || '';
          // The app showing it. A toss names it; a subject in this document (a file deck
          // slide, route 'deck') does not, and it is the page this fab is mounted on.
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

        // What a move throws away is what is keyed on what moved. A file deck announces on
        // every swipe and changes only the path, so only what is about the file reads again:
        // the guide, the version chip and the default branch belong to repo and ref.
        // No ref and the default branch by name are one ref.
        const named = (ref) => ref || this.defaultBranch || 'main';
        const refChanged = this.repo !== was.repo || named(this.ref) !== named(was.ref);
        const pathChanged = this.path !== was.path;
        if (this.repo !== was.repo) this._scanForget();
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
        if (refChanged) this._offMain();
        // What each part of the launcher keeps about the subject, it drops and
        // reads again itself (subjectChanged, in its kit).
        this._kitsTell('subjectChanged', { repo: this.repo !== was.repo, ref: refChanged, path: pathChanged });
      },

      // Off the default branch, what says how far the branch has moved is read
      // (kits/fab-newer.js): it needs a token.
      _offMain() { if (this.offRef && this.hasToken) this.openPart('newer'); },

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
        // THE ADDRESS WINS WHEREVER IT NAMES A FILE; a declaration fills in only where it
        // cannot. /web-tools/app/ names a directory, and the app declares
        // data-path="app/index.html". A declaration never overrides a file address, since it
        // goes stale where an address cannot.
        const namesAFile = /\.[^/]+$/.test(id.path || '');
        this.path = namesAFile ? id.path : (ds.path || id.path);
      },

      // The launcher is a drag handle, and `touch-none` is not enough to hold a drag
      // inside a sheet-presented in-app browser: the host dismisses on the web view's
      // SCROLL, and only a cancelled touch event stops one from reaching it
      // (docs/ios-sheet-drags.md). Alpine binds this non-passive, so preventDefault here
      // cancels. Cancelling touchstart also takes the click of a button and the activation
      // of an anchor, so every element the subtree activates is left alone (TAPPABLE);
      // node/test/fab-menu.test.mjs holds the two together by reading the template.
      holdTouch(e) {
        if (e.target && e.target.closest && e.target.closest(TAPPABLE)) return;
        e.preventDefault();
      },

      // A long press opens the ring, a short tap the sidebar. See the note at the timer in
      // onDown for the threshold.
      LONG_PRESS: 750,
      lpCue: false,
      lpFired: false,
      onDown(e) {
        // The page's selection is read before this press collapses it: the launcher is
        // outside every selection, so by the time the sidebar is open the passage is gone.
        // The offer's own reading (_watchSelection) is debounced and may have been dropped.
        this._grabSelection();
        // A press ends as a tap or as the long press, so the files either opens
        // are asked for while the gesture decides.
        if (!this._secondary(e)) this.openPart('drawer');
        this.openPart('ring');
        // A lit launcher holds a passage, and the debounced read clears the offer once this
        // press collapses the selection, often before the release. The pair is kept here so
        // the release can take what the reader lit the launcher with.
        this._tapSel = this.selOffer && this._selRange ? { range: this._selRange, doc: this._selDoc } : null;
        // A SECONDARY BUTTON IS NOT A TAP AND NOT A DRAG. It opens the ring
        // and nothing else, which the button number settles here rather than
        // leaving to onContextMenu's flag: see the note on _secondary.
        if (this._secondary(e)) return;
        // A press on the docked launcher readies it to be picked up where it stands, but it
        // stays in the dock until a drag actually starts (onMove): a tap, a long press or a
        // release a phone loses leaves it there.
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
        // A press held in place is the long press (the ring); a press that moves is the
        // drag. The timer is cancelled by either, so the two never both fire, and a fired
        // long press eats the pointerup so it is not also a tap. Once it has fired, travel up
        // or down sizes the ring instead of dragging the launcher (_ringDrag).
        // THE THRESHOLD IS A TAP'S CEILING: four ordinary taps on a reader's phone measured
        // 59, 563, 595 and 732 ms, and a lower one read three of them as holds. The press
        // cue, a ring that closes onto the disc from 200 ms on, makes the wait feel short.
        this.lpFired = false;
        this._clearLongPress();
        this.lpCue = true;
        this._lpTimer = setTimeout(() => {
          this._lpTimer = null;
          this.lpCue = false;
          if (this.dragged) return;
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

      // A secondary button, read off every event of the gesture, since the order is the
      // platform's: macOS and Linux raise the context menu on the press, Windows on the
      // release. A primary press and every touch or pen contact report 0, a right-click 2,
      // a middle-click 1, and pointercancel -1, which is why the test is `> 0`. Safari on
      // macOS reports 0 for a ctrl+click, and onContextMenu's flag spends that one.
      _secondary(e) { return !!e && typeof e.button === 'number' && e.button > 0; },

      // Right-click does what the long press does, and spends the gesture the same way:
      // the flag onUp reads stops the release from counting as a tap as well. A second one
      // puts the ring away; one that a touch platform raises from the same long press (or
      // within the ring's first 400ms) is that press, and leaves it up. The keyboard
      // reaches the ring the same way, by Shift+F10 or the context-menu key.
      onContextMenu() {
        const same = (this.down && this.lpFired) || (this.radial && Date.now() - this._radialAt < 400);
        this._clearLongPress();
        this.lpFired = true;
        if (same) return;
        if (this.radial) { this.closeRadial(); return; }
        this.longPress();
      },

      // Whose header circle (toggleHeader) shows or hides the page's header.
      longPress() {
        this.walkChoice = false;
        if (!this.radial) {
          window.__loadPlace?.('ring', () => this.$root.querySelector('[data-fab-radial]'), { rows: '[data-fab-radial-item]' });
          this.openRadial();
        }
        return true;
      },

      // THE WINDOW OF THE PAGE IN VIEW: the tossed page's, where this page may
      // read it, else this one. It asks the frame itself. `subjectReached` is
      // the sidebar's own answer, false until the sidebar has been opened once.
      _subjectWin() {
        try {
          const w = this.viaToss && window.__tossFrame?.contentWindow;
          if (w && w.document.body) return w;
        } catch (e) { /* cross-origin: this window is all there is */ }
        return window;
      },
      // The walkthroughs the page in view declares for look links, by name.
      pageWalks: [],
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

      // Warmed when the ring opens: reading the clipboard has to ride the tap's own user
      // activation, so the Paste circle cannot await a file before it reads.
      _warmPaste() {
        this._selfLoad('kits/io.js', () => !!window.io?.pasteItems);
        this._selfLoad('kits/stage-handoff.js', () => !!window.StageHandoff);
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
      // Read rather than remembered: two surfaces of one origin can save a token between
      // two paints of this component, and gh-auth announces each change.
      _readToken() { return !!this._savedToken(); },
      // The saved token itself, through gh-auth.js, which owns the read. The
      // FAB mounts after gh-boot's BOOT list, so ghAuth is there; the direct
      // read is the one fallback, for a host that loads the FAB without it.
      _savedToken() {
        try { return window.ghAuth ? window.ghAuth.resolve() : (localStorage.getItem('ghToken') || ''); } catch (e) { return ''; }
      },

      // Home, one fixed address, the deployed app at the default branch, which every page
      // can reach; a page that re-points the app (data-app-base) re-points it too. No
      // _handOffDrawer: the sidebar describes the view being left.
      get homeUrl() { return this.appBase; },
      goHome() { this._go(this.homeUrl); },
            // The handles the panel's tabs give (FLOOR_PARTS' comment), a kit's while the
      // panel is shut too.
      floorParts: {},
      floorPartHandle(key, h) { this.floorParts[key] = h; },
      // A reader's own tap on a door (FAB_KITS, `opens`): the kit's own method has the
      // name once it has joined.
      async _door(key, name, args) {
        const place = FAB_KITS[key].opens[name], turn = turns[place] = {}, at = this._doorAt(place);
        const ok = await this.openPart(key);
        if (!ok && !gone) this._say(this.partErr[key]);
        if (ok && (!place || turn === turns[place] && at === this._doorAt(place))) return this[name](...args);
      },
      // What the launcher says of a tap it could not answer, for four seconds.
      doorNote: '',
      _say(text) {
        this.doorNote = text;
        clearTimeout(noteT); noteT = setTimeout(() => { this.doorNote = ''; }, 4000);
      },
      // What a reader who has moved on since has changed.
      _doorAt(place) {
        return (place === 'floor' ? [this.bottom, this._narrow() && this.open] : [this.bottom, this.open, this.padOn]).join();
      },
      _seat(el, html) {
        if (html && !el._partDrawn) this._primeClasses(html);
        this.drawPart(el, html);
      },
      _kitsTell(name, ...args) {
        const here = Object.keys(own.partIn);
        for (const key of here) window[FAB_KITS[key].ns][name]?.apply(this, args);
        if (name === 'subjectChanged' && this.open && here.length < Object.keys(FAB_KITS).length)
          missed = Object.fromEntries(Object.entries(args[0]).map(([k, v]) => [k, v || !!missed?.[k]]));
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
      // The find an address names (&floor.find=), which the Finds list marks once it
      // holds it.
      _floorFind: '',
      // How many items the app has staged, which the Stage pill counts whether
      // or not the tab has been opened.
      get stagedCount() { const s = Alpine.store('browser')?.stage; return window.StageIntake && Array.isArray(s) ? s.length : 0; },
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
        const again = () => {
          cancelAnimationFrame(this._drawerSlotRaf);
        clearTimeout(this._drawerSlotTimer);
        clearTimeout(this._pageIdentT);
          this._pageIdentT = setTimeout(() => this._pageIdentRead(), 120);
        };
        for (const type of ['click', 'keyup']) on(document, type, again, { capture: true });
        // A hosted app moves inside its frame, where a tap or key never
        // reaches this document: its route writes and its mark arrive as the
        // renderer's announcements, and a typed fragment as hashchange.
        for (const type of ['popstate', 'hashchange', 'toss-subject-route', 'toss-subject-mark']) on(window, type, again);
        this.$watch('repo', again);
        this.$watch('path', again);
        // A view the app opens by itself, as the address's is once it is routed: read as
        // it changes, and once its tabs have had time to draw.
        this.$watch(() => window.__app?.view, () => { again(); setTimeout(() => this._pageIdentRead(), 1500); });
        this._pageIdentRead();
        setTimeout(() => this._pageIdentRead(), 1500);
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
      // THE LAUNCHER'S HOME, px in from the right and bottom edges, the wrapper's
      // right-[24px] and the default of its --fab-bottom. The ring reaches 77px from the
      // disc's centre, all of it into the page but the 13px by which the end circles meet
      // the disc's own edges; for a disc dragged against the top or left of the window it
      // slides (radialFit).
      HOME: 24,
      _slide(x, y) {
        this.padNudge = true;
        this.x = x; this.y = y;
        clearTimeout(this._slideT);
        this._slideT = setTimeout(() => { this.padNudge = false; }, 250);
      },

      // THE TAP, from a pointer or from the keyboard (Enter or Space on the focused disc),
      // opens the sidebar at once. Other meanings come first, in this order: with the arrow
      // pad up it takes the pad off; with a passage held it takes the passage; an open
      // sidebar or floor panel closes; an open ring or walkthrough choice is put away.
      tap(held) {
        const choice = this.walkChoice;
        this.walkChoice = false;
        if (this.padOn) { this.lowerPad(); return; }
        if (held && !this.open) { this.closeRadial(); if (!this.partIn.notes) this._noteFoothold(); this.noteSelection(held); return; }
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
        if (this.down && this.lpFired) return this._ringDrag(e);
        if (!this.down) return;
        if (this.drawerDocked) return;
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
        if (aim) this.openPart('tuck');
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
        const wasLong = this.lpFired;
        const aimed = this.tuckAim && e?.type !== 'pointercancel';
        const padAimed = this.padAim && e?.type !== 'pointercancel';
        this.tuckAim = false;
        this.padAim = false;
        this._clearLongPress();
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

      // THE TRAIL OF A TAP, kept in localStorage as the sidebar opens and cleared once it
      // is up, so a tab that dies on the way is reported by the next load (kits/fab-crash.js).
      // `soft` marks a write that only joins a trail that is open: a completion that lands
      // late would otherwise start one, which would then read as a tap that never finished.
      // The steps along the sidebar's build are opt-in (`?crumb=1` in the address, or the
      // `fab:crumb` key), since each is a synchronous write.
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
          // A trail more than ten seconds old is another tap's: well past any tap and well
          // short of a reader coming back to the page.
          if (trail && !(t - (trail.at || trail.start || 0) < 10000)) trail = null;
          if (!trail && soft) return;
          // Where the tap happened, stamped now: the page that files the report is the next
          // one opened, not the one that died.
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
        this._timeTab();
        if (this.bottom && this._narrow()) this.closeFloor();
        // What the sidebar reads on opening: the brief kit, whose scope the take grid states
        // ("2 own modules · 5 vendor"), the version, and on the Render tab, the default, its
        // guide, as clicking the tab would. Each marks its own completion on the trail, so
        // one that stops after it puts the death after that work rather than in the paint.
        const settles = (name, p) => { try { Promise.resolve(p)
          .then(() => this._crumbD(name + ':ok', true), () => this._crumbD(name + ':err', true)); } catch { } };
        this._crumb('ensureBrief');
        settles('ensureBrief', this.ensureBrief());
        this._crumb('loadVersion');
        settles('loadVersion', this.loadVersion());
        // The branch scan is the dropdown's and waits for it; see loadGuide.
        this._crumb('loadGuide');
        if (this.activeTab === 'render') settles('loadGuide', this.loadGuide());
        else this.loadPageLog();

        // Past here is the browser's work on the sidebar. Timers, since a page that does not
        // paint can starve requestAnimationFrame: t0 says the task after the open ran and
        // how many elements the document holds, t300 that the tab was alive then, and a
        // cleared key that it survived a second and a half.
        this._crumb('paint');
        setTimeout(() => this._crumb('t0:' + (() => { try { return document.querySelectorAll('*').length; } catch { return '?'; } })(), true), 0);
        setTimeout(() => this._crumb('t300', true), 300);
        setTimeout(() => this._crumbDone(), 1500);
      },

      // Cmd/Ctrl+Shift+R where the browser gives no gesture for it (Safari on iOS): clear
      // the Cache Storage API and reload through a one-shot token, so the page itself is
      // fetched again. location.replace keeps the token out of history; init() strips it
      // back out of the address on the fresh load.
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
          if (win.gh?.load) for (const k of ['kits/land.js', 'kits/look.js']) await win.gh.load(k, { retry: true });
        } catch (e) { window.__note?.(e, { where: 'alpineComponents/fab.js', why: 'The walkthrough has no look kit to run on' }); }
        return win.Look?.linkTo ? win.Look : null;
      },

      // TUCKED INTO THE CORNER (kits/fab-tuck.js): `tucked` for a page's mark
      // pad, `hidden` by the reader, who dragged it there. `deckOpen`, a deck is
      // up over the page.
      tucked: false,
      hidden: false,
      deckOpen: false,
      // A pad's tuck gives way to an open drawer, since the drawer covers
      // the pad and the launcher is how the drawer closes. The reader's own
      // Hide holds over it: the handle brings the launcher back, and a tap
      // on the launcher then closes the drawer.
      get tuckNow() { return !this.docked && (this.hidden || (this.tucked && !this.open)); },
      tuckDocs() {
        const out = [];
        for (const doc of new Set([document, window.__tossFrame?.contentDocument])) { try { if (doc && doc.documentElement) out.push(doc); } catch (err) { /* cross-origin */ } }
        return out;
      },
      // WHAT THE LAUNCHER MAKES WAY FOR says so on its document's root, the page's
      // own in a toss: an open deck, Peek's panel, a walkthrough. The kit that
      // answers is asked for the first time one does.
      watchDecks() {
        const signs = ['data-deck-open', 'data-peek-open', 'data-look-open'], read = () => this._makeWay();
        for (const doc of this.tuckDocs()) onSigns(doc, signs, read);
        // A later toss subject announces its slot to the host, whose initial
        // document observers cannot see a replaced child document.
        on(window, 'look:slot', read);
        if (this.tuckDocs().some(d => signs.some(a => d.documentElement.hasAttribute(a)))) read();
      },
      // How far up that has it stand, 0 for its own place, and the y it is drawn at.
      peekLift: 0,
      get yShown() {
        const lift = this.peekLift;
        return lift ? Math.min(this.y, this.HOME - lift) : this.y;
      },

      // The phase of its travel into the corner and back ('out', 'at', 'back';
      // _travel), which the wrapper's bindings read, and where that carries it:
      // STOWED moves the disc's centre (HOME 24px + 28px in from the right, the
      // FAB's bottom + 28px up) onto the handle's (13px in from each edge)
      // and scales 56px to 26px.
      stow: '',
      STOWED: 'translate(39px, calc(var(--fab-bottom, 24px) + 15px)) scale(0.46)',
      // Whether the reader asked for less motion.
      _still() { try { return !!window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (err) { return false; } },

      // DRAGGED INTO THE CORNER, where both of the drag's limits meet (onMove's clamp), the
      // launcher tucks. On arriving there it shrinks and dims (tuckAim), so the release is a
      // choice, and pulling it back out cancels. It comes back, on a tap of the handle, to
      // where the drag started.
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
      // IN A WALKTHROUGH'S DOCK (kits/fab-dock.js), the launcher stands in the slot
      // kits/look.js keeps between the dock's arrows (lookSlot, its viewport position), over
      // the look kit's layer, which would otherwise cover it. A tap opens the sidebar and a
      // long press the ring with an X that ends the walkthrough; a drag that takes it more
      // than 48px from the slot ends it and leaves the launcher where it was dropped.
      lookSlot: null,
      drawerSlot: null,
      _drawerSlotRaf: 0,
      _drawerSlotTimer: 0,
      dockDrag: false,
      flip: null,
      flipGo: false,
      _lookDoc: null,
      _lookDocWas: null,
      _lastDock: null,
      _lookRaf: 0,
      _preDock: null,
      get docked() { return !!this.lookSlot && !this.dockDrag; },
      get drawerDocked() { return !!this.open && !!this.drawerSlot && !this.docked && !this.dockDrag; },
      get embedded() { return this.docked || this.drawerDocked; },
      _glideFrom(old) {
        if (!old || this._still()) return;
        this.flip = null;
        this.flipGo = false;
        this.$nextTick(() => {
          const now = this._wrapRect();
          if (!now || (!now.width && !now.height)) return;
          const dx = old.left - now.left;
          const dy = old.top - now.top;
          if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
          this.flip = { dx, dy };
          requestAnimationFrame(() => requestAnimationFrame(() => {
            this.flipGo = true;
            this.flip = { dx: 0, dy: 0 };
            clearTimeout(this._drawerSlotTimer);
            this._drawerSlotTimer = setTimeout(() => { this.flipGo = false; this.flip = null; }, 320);
          }));
        });
      },
      _syncDrawerSlot(animate = false) {
        cancelAnimationFrame(this._drawerSlotRaf);
        if (!this.open || this.docked || this.dockDrag || this.tuckNow) return;
        const old = animate ? this._wrapRect() : null;
        const measure = (framesLeft) => {
          if (!this.open || this.docked || this.dockDrag || this.tuckNow) return;
          const slot = this.$root?.querySelector?.('[data-fab-drawer-slot]');
          const r = slot?.getBoundingClientRect?.();
          if (r && (r.width > 0 || r.height > 0)) {
            const next = { left: Math.round(r.left + r.width / 2 - 20), top: Math.round(r.top + r.height / 2 - 20) };
            const changed = !this.drawerSlot || this.drawerSlot.left !== next.left || this.drawerSlot.top !== next.top;
            if (changed) {
              const first = !this.drawerSlot;
              this.drawerSlot = next;
              if (first && animate && old) this._glideFrom(old);
            }
            if (framesLeft > 0) this._drawerSlotRaf = requestAnimationFrame(() => measure(framesLeft - 1));
          } else if (framesLeft > 0) {
            this._drawerSlotRaf = requestAnimationFrame(() => measure(framesLeft - 1));
          }
        };
        this.$nextTick(() => measure(animate ? 24 : 2));
      },
      _clearDrawerSlot(animate = false) {
        cancelAnimationFrame(this._drawerSlotRaf);
        if (!this.drawerSlot) return;
        const old = animate ? this._wrapRect() : null;
        this.drawerSlot = null;
        if (animate && old) this._glideFrom(old);
      },
      get menuLeft() {
        const cx = this.docked ? this.lookSlot.left + 28 : this.drawerDocked ? this.drawerSlot.left + 20 : windowWidth() - this.HOME - 28 + this.x;
        return cx < windowWidth() / 2;
      },
      get wrapStyle() {
        const f = this.flip;
        if (this.docked) {
          return `left:${this.lookSlot.left}px;top:${this.lookSlot.top}px;right:auto;bottom:auto;transform:`
            + (f ? `translate(${f.dx}px,${f.dy}px)` : 'none');
        }
        if (this.drawerDocked) {
          return `left:${this.drawerSlot.left}px;top:${this.drawerSlot.top}px;right:auto;bottom:auto;transform:`
            + (f ? `translate(${f.dx}px,${f.dy}px)` : 'none');
        }
        if (this.stow === 'out' || this.stow === 'at') return 'transform:' + this.STOWED;
        if (this.tuckNow) return 'transform:none';
        const c = this.dropCentred ? this.dropShift : null;
        // The page's own --fab-bottom is inherited, and a lift set here would hide it.
        const lift = this.launchLift, foot = this.footTick >= 0 && !this.bottom && (this.subjectFoot || (lift && getComputedStyle(document.body).getPropertyValue('--fab-bottom').trim()));
        return (foot ? `--fab-bottom:calc(${foot} + ${lift}px);` : lift ? `--fab-bottom:${this.HOME + lift}px;` : '') + `transform:translate(${this.x + (f ? f.dx : 0) + (c ? c.dx : 0)}px,${this.yShown + (f ? f.dy : 0) + (c ? c.dy : 0)}px)`;
      },
      // THE CLASS PRIMER. The in-browser Tailwind compiles a class the first time it meets
      // one in the document, and each compile restyles and lays out the whole page. So, at
      // idle, every class named in a :class binding of the launcher is set on one hidden
      // element, and the compile is paid there once. A page with a prebuilt stylesheet
      // (marked data-app-css) runs no compiler and needs no primer. A kit's markup adds its
      // own classes as it is drawn.
      _classesPrimed: false,
      _primeClasses(html = '') {
        if (html ? !this._classesPrimed : this._classesPrimed) return;
        this._classesPrimed = true;
        if (document.querySelector('[data-app-css]')) return;
        const tokens = new Set();
        for (const [, bound] of (html || [this.template, ...Object.values(this.partSeats)].join('')).matchAll(/\s(?:x-bind)?:class="([^"]*)"/g))
          for (const [, names] of bound.matchAll(/'([^']*)'/g)) for (const t of names.split(/\s+/)) if (t) tokens.add(t);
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
      _wrapRect() {
        try { return this.$root.querySelector('[data-fab-wrap]').getBoundingClientRect(); } catch (err) { return null; }
      },
      get errorCount() { return this.consoleLogs.filter(e => e.level === 'error').length; },

      // A count of bytes in words (kits/traffic.js), or the plain number on a page that
      // pulled fab.js without the boot chain.
      fmtB(n) { return window.Traffic ? window.Traffic.fmtBytes(n) : String(n == null ? '?' : n); },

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
      // its tools, on its footer. FLOOR_ALIAS takes the names a stored tab or an
      // older address may still give; the page pill's view keeps the key
      // `branches`.
      FLOOR_SUBJECTS: FLOOR_SHOWN.map(v => v.key),
      // Where the panel opens when nothing names a view: the page pill's page, first on the
      // strip. A remembered floor or ?floor=new still opens the view it names.
      FLOOR_HOME: 'branches',
      FLOOR_TOOLS: FLOOR_TOOLS.map(t => t.key),
      FLOOR_ALIAS: { front: 'new', comment: 'notes', recent: 'new', renders: 'new', calls: 'new', topics: ACTIVITY ? 'new' : 'threads', page: 'branches', files: 'search', ...(ACTIVITY ? { threads: 'new', activity: 'new' } : {}) },
      // The files that draw a tab, asked for together: the panel's body and the
      // tab's own.
      _floorFiles(tab) {
        tab = this.FLOOR_ALIAS[tab] || tab || this.FLOOR_HOME;
        if (tab === 'prompts') tab = this.floorList;
        const part = FLOOR_PARTS[tab], kit = part ? part.needs : FLOOR_KIT[tab];
        this.openPart('floor');
        if (kit) this.openPart(kit);
        if (part) this._selfLoad(part.file, () => !!window.__floorParts?.[tab]);
      },
      floorPrebuild() {
        if (this.bottomBuilt) return;
        this.bottomBuilt = true;
        this._floorFiles(this.bottomLast);
      },
      // A press asks for what the tap will show, a pill's page or the one shown last,
      // and draws a pill's page while the finger or button is still down. (A finger
      // enters the header and presses it at once, so its entering asks for nothing.)
      // A press that turns into a drag has only drawn it early. One made before the
      // panel's file is in is kept, so the drag it starts is taken up when the file
      // comes (floorDragAt).
      _floorHeld: null,
      floorPress(e) {
        if (!this.partIn.floor) {
          this._floorHeld = e;
          for (const type of ['pointerup', 'pointercancel']) on(window, type, () => { this._floorHeld = null; }, { capture: true, once: true });
        }
        const tab = e.target.closest?.('[data-fab-bottom-tabs] [data-floor-key]')?.dataset.floorKey;
        this.bottomBuilt = true;
        this._floorFiles(tab || this.bottomLast);
        if (tab && !this.floorDrawn?.[tab]) this._floorDraw(tab);
      },
      // A tap on the header's bare ground opens the panel, and on an open one puts
      // it away. The pills, the ring, the push age, the time and the other buttons
      // keep their own taps, the time of a closed panel aside, and the grip's keys
      // set the height.
      floorTap(e) {
        if (e.defaultPrevented || e.target.closest('button, a, [role="separator"]')) return;
        if (!this.bottom) { if (this.footerOn) this.openPanel(); return; }
        if (!e.target.closest('[data-fab-floor-time]')) this.closeFloor();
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
        this.bottomBuilt = true;
        const shown = tab === 'prompts' ? this.floorList : tab;
        if (FLOOR_ROWS[shown] && (tab !== this.bottom || tab === 'prompts')) {
          window.__loadPlace?.('floor: ' + shown, () => this.$root.querySelector('[data-fab-floor-page="' + tab + '"]'), { rows: FLOOR_ROWS[shown] });
        }
        this._floorFiles(tab);
        this.bottom = tab;
        if (this.open && this._narrow()) this.close();
      },
      // Sets the filter, and reports whether it moved. A move empties the
      // session's landed changes until the next read, so one session's rows
      // never show under another's strip.
      _pagesFilter(session) {
        const id = window.RecentRenders ? window.RecentRenders.sessionId(session)
          : ((/([A-Za-z0-9]{12,})\/?$/.exec(String(session || '').trim()) || [])[1] || '');
        if (id === this.pagesSession) return false;
        this.pagesSession = id;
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
      // How often the open source is read again while a subject shows, a fresh read
      // past the app's copy, counted down by the ring in the panel's header.
      RECENT_EVERY: 120000,
      get clockTime() { return (HOUR ||= new Intl.DateTimeFormat([], { hour: 'numeric', minute: '2-digit' })).format(this.clockNow); },
      clockTick() { this.clockNow = Date.now(); this._kitsTell('ticked'); },
      // A TICK THAT COSTS NOTHING BETWEEN TICKS: `fn` runs every `ms` while `el` stays in
      // the page. Each period is a Web Animation with no keyframes, renewed as it finishes,
      // so no timer outlives the element, a hidden tab pauses it, and the browser schedules
      // no frame until the period ends (an endless CSS animation restyles every frame).
      // jsdom has no Element.animate, so there it never ticks.
      everyTick(el, ms, fn) {
        if (typeof el?.animate !== 'function') return;
        const run = () => {
          const a = el.animate([], { duration: ms });
          a.onfinish = () => { if (!el.isConnected) return; fn(); run(); };
        };
        run();
      },
      panelClock(on) {
        if (on && !this.clockOn) { this._clockFrom = Date.now(); this.clockTick(); }
        this.clockOn = !!on;
      },
      // THE PAGE MAKES ROOM FOR THE FOOTER: the body's bottom padding grows
      // by the header's height and the safe area. Tailwind's border-box
      // sizing keeps a body sized to the window (h-dvh, h-screen) at that
      // size, so its last row ends above the footer; a body that grows with
      // its content gains that much scroll. The page's own padding is kept
      // under it, and given back when the footer goes (on false). A deck
      // (kits/swipe-deck.js) ends above the footer by the same measure, its
      // --deck-bottom, so its own previous, dots and next stay in reach. A
      // property on the root restyles the whole page, so init sets that one
      // before the page's first style, and nothing sets it again.
      _padWas: null,
      _footerRoom(on = this.footerOn) {
        const root = document.documentElement.style;
        if (on) root.setProperty('--deck-bottom', 'calc(' + this._footerBar() + 'px + env(safe-area-inset-bottom, 0px))');
        else root.removeProperty('--deck-bottom');
      },
      // The put-away header's height in px, by its class (h-6.5, h-7.5 on touch).
      _footerBar() { try { return window.matchMedia('(pointer: coarse)').matches ? 30 : 26; } catch (e) { return 26; } },
      _footerPad(on = this.footerOn) {
        const b = document.body;
        if (!b) return;
        if (!on) {
          if (this._padWas != null) b.style.paddingBottom = this._padWas;
          this._padWas = null; this.footerLift = 0; this._footerRoom(false);
          return;
        }
        if (this._padWas == null) {
          this._padWas = b.style.paddingBottom;
          let own = '0px';
          try { own = getComputedStyle(b).paddingBottom || own; } catch (e) {}
          b.style.paddingBottom = 'calc(' + own + ' + ' + this._footerBar() + 'px + env(safe-area-inset-bottom, 0px))';
        }
        const probe = document.createElement('div');
        probe.style.cssText = 'position:fixed;visibility:hidden;height:env(safe-area-inset-bottom,0px)';
        b.appendChild(probe);
        this.footerLift = this._footerBar() + (probe.offsetHeight || 0);
        probe.remove();
      },
      _floorAt: '',
      // THE PANEL'S HEIGHT, a share of the window's height (of the visible viewport while a
      // phone's keyboard is up). Lower on a wide screen, where the page above is the point.
      // A height the reader drags to is kept in this browser, one for each width class.
      BOTTOM_DEFAULT: { wide: 28, narrow: 38 },
      bottomPct: 38,
      _bottomKey() { return 'wt:fab-bottom-height:' + (this._narrow() ? 'narrow' : 'wide'); },
      _bottomRead() {
        let v = NaN;
        try { v = parseFloat(localStorage.getItem(this._bottomKey())); } catch (e) {}
        this.bottomPct = Number.isFinite(v) && v >= 15 && v <= 85 ? v : this.BOTTOM_DEFAULT[this._narrow() ? 'narrow' : 'wide'];
      },
      // The subject docked beside the one in view (kits/fab-floor.js), '' for none.
      floorDock: '',
      // What the dock shows, '' while it is out of sight: the docked subject,
      // or on the Prompts tab its list.
      get floorDocked() { return !this.FLOOR_SUBJECTS.includes(this.bottom) ? '' : this.floorDock === 'prompts' ? this.floorList : this.floorDock; },

      // A FILE OF THE LIBRARY, LOADED WHILE THE PAGE RUNS. `isReady` says whether
      // it is there, and the answer is what it says at the end: false where the
      // file did not come, which is noted (gh-boot.js, __note) and never thrown.
      // A fetch that hangs would leave the caller waiting for good, so each try
      // has a time limit and a second one asks anew.
      async _selfLoad(path, isReady, { tries = 2, timeoutMs = 8000 } = {}) {
        if (!window.gh?.load) return isReady();
        let last = null;
        for (let i = 0; i < tries && !isReady(); i++) {
          try {
            // `by` is given since an Alpine method cannot reach the `gh` handed
            // to this file. `retry`, or the loader answers a path that failed
            // with the same failure.
            let timer;
            await Promise.race([
              window.gh.load(path, { by: 'alpineComponents/fab.js', retry: true }),
              new Promise((_, rej) => { timer = setTimeout(() => rej(new Error('No answer in ' + timeoutMs / 1000 + ' s')), timeoutMs); })
            ]).finally(() => clearTimeout(timer));
          } catch (e) { last = e; }
        }
        if (last && !isReady()) window.__note?.(last, { where: 'alpineComponents/fab.js', why: path + ' did not load' });
        return isReady();
      },
      // The same for a kit the caller cannot do without: what it puts on
      // `window`, or an error that names the file.
      async _need(path, name) {
        if (!window[name] && !await this._selfLoad(path, () => !!window[name])) throw new Error(path + ' did not load');
        return window[name];
      },

      // ONE READ OF A KIND AT A TIME. A caller that asks for `key` while its
      // read is out gets that read's promise.
      _oneRead(key, make) {
        if (reads.has(key)) return reads.get(key);
        let over = false;
        const p = (async () => { try { return await make(); } finally { over = true; reads.delete(key); } })();
        if (!over) reads.set(key, p);
        return p;
      },

      // The ref this view runs off, if any (previewRef): the adopted subject's inside a
      // toss, else a ?use= lib pin. offRef is whether there is one, which the launcher's
      // colour keys on; viewingRef, the ref the page is rendered at.

      // The default branch is not a preview: a toss or a ?use= at it renders the code the
      // live page serves.
      _offDefault(ref) {
        if (!ref) return null;
        return ref === (this.defaultBranch || 'main') ? null : ref;
      },
      get previewRef() {
        // A toss adopts a subject ref; a ?use= page carries the ref in the real
        // query param. (window.__bundleRef is NOT a signal — a normal boot sets
        // it to the default branch, so it can't distinguish off-canonical.)
        if (this.viaToss) return this._offDefault(this.ref);
        // A top-level toss: the ref its address names, which is the page's
        // own; `use` is the Web Tools library's, which for another repo's page
        // is not the page's.
        const top = this._topAddress();
        if (top) return this._offDefault(top.ref);
        // ...but only if the page honored it: a page whose boot block does not read ?use= runs
        // the default branch whatever its address says (ignoredUse).
        if (this.ignoredUse) return null;
        try { const u = new URLSearchParams(location.search).get('use'); if (u) return this._offDefault(u); } catch (e) {}
        return null;
      },

      // The ref the loader is actually pinned to, as opposed to the one the address asks
      // for. Inside a toss it is the frame's, since this window's gh is the host's.
      get loaderRef() {
        if (this.viaToss) return (this.frameLib && this.frameLib.got) || this.ref || 'main';
        return (window.gh && window.gh.ref) || this.ref || 'main';
      },

      // The version asked for where the loader booted another, else ''. Outside a toss the
      // ask is ?use= and the answer this window's gh; inside one, both come from the framed
      // page (_libOf).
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

      // ── The layer stack ────────────────────────────────────────────────
      // A page reaches the screen through a stack of frames: a toss puts the renderer over
      // the page, the app view puts the app over both. Every pane of the sidebar answers
      // about one of them, and the strip says which.
      // DERIVED BY WALKING, not by remembering an announcement, which would outlive its
      // frame. Each window contributes one layer. A frame with an address of its own names
      // itself (the inference infer() runs for this document); one with none is the rendered
      // subject, mounted from a blob: URL, so its parent's __tossSubject is its name. Both
      // descend, which is what makes a toss of a toss come out as four rows.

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
        if (!count) return null;
        try {
          void w.frames[0].location.href;         // throws for cross-origin
          return { win: w.frames[0], sealed: false };
        } catch (e) { return { win: null, sealed: true }; }
      },

      // WHAT A LAYER RAN, BESIDE WHAT IT WAS ASKED FOR. The row's ref is the version asked
      // for, and a page whose boot ignored it still wears it. `got` is what its own loader
      // booted (window.gh.ref there); `want`, the Web Tools ref the renderer handed it
      // (window.__lib), else the rule the renderer applies: a web-tools page runs its own
      // ref, any other page main. A routed toss is judged by its viewer page. Null when the
      // layer booted no loader. A renderer framed as a page boots main whatever it is
      // handed, so main is what it should run.
      _libOf(win, repo, ref, path) {
        let got = '', want = '';
        try { got = (win.gh && typeof win.gh.ref === 'string') ? win.gh.ref : ''; } catch (e) { return null; }
        if (!got) return null;
        if (/(^|\/)toss-render\.html$/.test(path || '')) return { got, want: 'main' };
        try { want = win.__lib || ''; } catch (e) {}
        if (!want) want = repo === this.HUB ? (ref || 'main') : 'main';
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
              out.push({ repo: s.repo || '', path: s.path || '', ref: s.ref || '',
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
            out.push({ repo: s.repo || '', path: s.path || '', ref: s.ref || '',
                       local: !!s.local, label: s.label || '', route: s.route || '',
                       via: s.via || null, named: false,
                       lib: this._libOf(kid.win, (s.via && s.via.repo) || s.repo || '', (s.via && s.via.ref) || s.ref || 'main',
                                        (s.via && s.via.path) || s.path || '') });
          }
          w = kid.win;
        }
        // A subject announced by this document with no frame of its own (a file deck slide,
        // the stage's reader), which the walk cannot find. Compared with every row, since a
        // toss's subject is already one: the last for a plain toss, a middle one for a nested
        // toss.
        let own = null;
        try { own = this._resolveSubject((root || window).__tossSubject); } catch (e) {}
        if (own && (own.repo || own.local)) {
          const same = out.some(L => !L.sealed && L.repo === (own.repo || '')
                                     && (L.path || '') === (own.path || ''));
          if (!same) {
            out.push({ repo: own.repo || '', path: own.path || '', ref: own.ref || '',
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
        this.ref = L.ref || '';
        this.subjectLocal = !!L.local;
        this.subjectLabel = L.label || '';
        this.subjectRoute = L.route || '';
        this.subjectVia = L.via || null;
        // viaToss means "the drawer is describing something other than the
        // document it is mounted on", which is exactly a non-zero index.
        this.viaToss = i > 0;
      },
      // TOP MODE (toss-render's ?top) writes the page in as this tab's document, so the
      // tab's address is the renderer's. The renderer stamps window.__tossTop on such a
      // page, whose own address rides the query as gh=owner/repo@ref:path beside its own
      // parameters; the renderer's shim hides gh from URLSearchParams, so it is read raw,
      // which also gives the branch of a pinned ref and where in the query to change it.
      // Only gh= is read: a routed key (data=) names a file an app shows, which the sidebar
      // here does not model.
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

      // Leave for a URL, in place. A launcher opted into a frame (data-allow-framed) leaves
      // by the outermost page: a toss forbids writing its address and gives __tossLeave
      // instead, as the app shell's _leaveFrame reads it.
      _go(url) {
        if (!url) return;
        // Setting location.href to the address already showing is a no-op, and
        // silently: no navigation, no hashchange, no reload. Picking the file
        // you are already looking at is a reasonable thing to do (you came back
        // to it), so make it mean "render this again" rather than nothing.
        if (url === location.href) { location.reload(); return; }
        try {
          if (window.top && window.top !== window.self) {
            if (typeof window.top.__tossLeave === 'function') window.top.__tossLeave(url); else window.top.location.href = url;
            return;
          }
        } catch (e) { /* cross-origin top: fall through */ }
        location.href = url;
      },

      // owner/repo@ref:path, the address grammar every target carries, read
      // by lib/kits/repo-address.js, which owns it.
      _addrParts(addr) {
        return window.RepoAddress.parse(addr);
      },

      // kits/guide-render.js, for a page that pulled fab.js alone; the pre-build carries it.
      _needGuideKit() {
        return window.GuideRender ? Promise.resolve(true)
             : this._selfLoad('kits/guide-render.js', () => !!window.GuideRender);
      },
      _needMarked() { return window.GuideRender.needMarked(); },

      // A toss is a real navigation, so the sidebar's open state is handed forward through
      // sessionStorage (same tab, cleared with it) and it opens again on the next boot.
      _DRAWER_KEY: '__fabDrawer',

      _handOffDrawer() {
        if (!this.open) return;
        try {
          sessionStorage.setItem(this._DRAWER_KEY, JSON.stringify({
            tab: this.activeTab, console: this.consoleOpen, t: Date.now(),
          }));
        } catch (e) {}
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
        // What a tap on the button reads, which only toggle() asked for.
        this.$nextTick(() => {
          this.detect(); this.loadVersion();
          if (this.activeTab === 'render') return this.loadGuide();
          this.loadPageLog();
          if (this.activeTab === 'data') this.openData();
        });
      },

      // The file a take operates on, and the ref it is read at: the renderer's document.
      // Only a routed subject makes these differ from what the sidebar is titled with, and
      // then every take label uses them.
      get takePath() { return (this.subjectVia && this.subjectVia.path) || this.path; },
      get takeRef() { return (this.subjectVia ? this.subjectVia.ref : this.ref) || 'main'; },

      // ?probe=on or ?probe=1 on the page's address, or on a toss's subject, opens the Probe
      // tab. Other values are other pages' own parameters. Once per load, after the subject
      // frame has had a moment to arrive.
      _probeAddressDone: false,
      _probeFromAddress() {
        if (this._probeAddressDone || this.hosted) return;
        const asks = (w) => { try { const v = new URLSearchParams(w.location.search).get('probe'); return v === 'on' || v === '1'; } catch (e) { return false; } };
        const go = () => {
          if (this._probeAddressDone) return true;
          const w = this._subjectWin();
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
      // A live selection lights the launcher (see the template), and the tap that would
      // open the sidebar takes the passage instead. The listener is one handler, debounced,
      // that reads the selection and sets a string; the notes kit loads when the offer is
      // taken.
      // WHAT IT DECLINES TO OFFER: a collapsed selection (a caret), one inside this
      // component or inside the annotator's own UI, and one in a field the reader is typing
      // in. Nor anything on a page whose root declares `data-fab-no-sel-offer`: that page
      // notes a selection itself (pages/dictate.html), and a second note would file the same
      // words into another place.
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
      // This library's own repository and its site.
      HUB: 'mehrlander/web-tools', SITE: 'https://mehrlander.github.io/web-tools/',
    };
    for (const [key, { opens = {} }] of Object.entries(FAB_KITS)) for (const name of Object.keys(opens))
      own[name] ??= function (...args) { return this._door(key, name, args); };
    return window.viewParts(own, 'alpineComponents/fab.js', FAB_KITS, null, {
      load: (path, here) => own._selfLoad(path, here),
      failed: () => 'This part of the launcher could not be loaded on this page.',
      joined(key) {
        const kit = window[FAB_KITS[key].ns], self = window.Alpine.reactive(own);
        kit.joined?.call(self);
        if (missed) kit.subjectChanged?.call(self, missed);
      },
    });
  });
};
if (window.Alpine && window.Alpine.data) {
  registerFab();
  // A page's own mount that Alpine reached before this file was in holds nothing yet.
  // It starts a moment after the empty one ends: started at once, Alpine would copy the
  // launcher's members onto the empty one's object, which no kit would join.
  for (const el of document.querySelectorAll('[x-data^="fab"]')) if (el._x_dataStack && !el.hasAttribute('data-web-tools-fab')) { Alpine.destroyTree(el); queueMicrotask(() => Alpine.initTree(el)); }
} else document.addEventListener('alpine:init', registerFab);
