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
// ears (Go and Open) while a link drag is in flight in the app
// (inquiries/drop-reception-ty6mwn.md in web-tools-private,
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
// The marks some pills carry after their names. The New pill carries only
// its count of waiting headlines, no New-badge review chip (the owner,
// 2026-12-08): a "New" chip on the New pill read as "New New".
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
  { key: 'prompts',   label: 'Prompts',   icon: 'ph-chat-teardrop-text', again: 'the prompts', timed: true },
  { key: 'finds',     label: 'Finds',     icon: 'ph-binoculars',         again: 'the finds', timed: true },
  { key: 'questions', label: 'Questions', icon: 'ph-seal-question',      again: 'the questions', timed: true },
];
// `again` is what the header's ring reads anew on that tab, and `timed` marks a
// tab the clock reads too, every RECENT_EVERY; the rest wait to be asked.
const FLOOR_VIEWS = [
  { key: 'branches', label: 'Page',     again: 'the branches', attrs: ':data-title-tip="pageIdent.tip" data-fab-bottom-branches', face: FLOOR_PAGE_FACE },
  { key: 'new',      label: 'New',      again: 'the pull requests', timed: true, attrs: 'data-fab-bottom-new' },
  { key: 'search',   label: 'Files',    again: 'the folder', attrs: 'data-fab-bottom-search data-fab-bottom-files' },
  { key: 'threads',  label: 'Threads',  again: 'the threads', attrs: 'data-fab-bottom-threads' },
  { key: 'matters',  label: 'Matters',  again: 'the matters', attrs: 'data-fab-bottom-matters' },
  { key: 'standing', label: 'Standing', again: 'the session index', timed: true, attrs: 'data-fab-bottom-standing' },
  { key: 'prompts',  label: 'Prompts',  attrs: 'data-fab-bottom-prompts' },
  { key: 'stage',    label: 'Stage',    again: 'the staged repo files', extra: FLOOR_EXTRA.stage, attrs: 'data-fab-bottom-stage' },
  { key: 'traffic',  label: 'Traffic',  again: 'the activity cache', attrs: 'data-fab-bottom-traffic' },
];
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
  floor: { path: 'kits/fab-floor.js', ns: 'FabFloor',
    doors: ['_bottomChanged', '_floorDraw', '_floorWhenDrawn', 'floorAddress', 'floorKey'],
    rests: ['scrollConsole'] },
  notes: { path: 'kits/fab-notes.js', ns: 'FabNotes', needs: ['inspect', 'floor'],
    doors: [
      'loadNoteItems', 'noteSelection', 'openAnnotate', 'notesHeard', 'noteCopyAll',
    ],
    rests: [
      'noteViewportFit', 'noteProxyInput', 'noteSync', '_noteReselect', '_noteRepend', '_annSync',
    ],
    opens: { openNotes: 'floor', noteSelection: 'floor', openAnnotate: 'floor' } },
  probe: { path: 'kits/fab-probe.js', ns: 'FabProbe', needs: ['token', 'floor'],
    doors: ['openProbe', 'probeOff'],
    opens: { openProbe: 'floor' } },
  peek: { path: 'kits/fab-peek.js', ns: 'FabPeek', needs: ['take', 'floor'],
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
      'loadPages', 'loadRecent', '_recentActivity', 'pushTipToggle',
    ],
    rests: ['_floorAtApply'],
    opens: { pushTipToggle: 'over' } },
  search: { path: 'kits/fab-search.js', ns: 'FabSearch', needs: ['links', 'floor'],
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
let HOUR = null;   // the clock's formatter
// The window's width, read as this file runs and again after a resize. Read while
// the page is being built, innerWidth has it all laid out on the spot.
let wide = window.innerWidth;
window.addEventListener?.('resize', () => { wide = 0; });
const windowWidth = () => wide ||= window.innerWidth;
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
// the track (PART_PAGE, kits/fab-floor.js) and, the first time that page is drawn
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
// which the page box calls when the tab shows in the dock.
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
  floor: { parts: FLOOR_PARTS, kits: FLOOR_KIT, views: FLOOR_VIEWS, lists: FLOOR_LISTS, tools: FLOOR_TOOLS }, whenPainted, whenIdle,
};
const FLOOR_BTN = "relative shrink-0 size-5 pointer-coarse:size-6 grid place-items-center rounded-full cursor-pointer text-blue-100 hover:bg-blue-50/15 hover:text-blue-50 disabled:opacity-40 disabled:cursor-default before:absolute before:-inset-px pointer-coarse:before:-inset-2.5 before:content-['']";
// A verb on the light footer: FLOOR_BTN's shape in the footer's colors.
const FOOT_BTN = "relative shrink-0 size-4 pointer-coarse:size-5 grid place-items-center rounded-full cursor-pointer text-base-content/60 hover:bg-base-content/10 hover:text-base-content disabled:opacity-40 disabled:cursor-default before:absolute before:-inset-0.5 pointer-coarse:before:-inset-3 before:content-['']";

// Registered at once when Alpine is already running (gh-boot loads this file
// after a page's own chain since 2026-09-02, so Alpine may have started), and
// on alpine:init otherwise. A component registered late is fine: gh-boot
// mounts the launcher with initTree after the registration lands.
const registerFab = function() {
  Alpine.data('fab', function() {
    // The kits that have joined this launcher, those told so, the loads under
    // way, and what moved under the open sidebar while some were still out
    // (FAB_KITS). A move made while it is closed owes them nothing: opening it
    // reads the view it is on. `turns`, the last opening asked for in each place
    // (FAB_KITS, `opens`), and `gone`, this launcher has been taken down.
    const joined = new Set(), told = new Set(), asks = new Map(), turns = {};
    let missed = null, gone = false, noteT = 0;
    // Every listener the launcher puts on the page goes with it (destroy).
    const off = new AbortController();
    const on = (target, type, fn, opts) => target.addEventListener(type, fn, { ...opts, signal: off.signal });
    const reads = new Map(), scans = new Map();   // the reads under way (_oneRead) and those kept (_scanRead)
    const own = {
      ...kitStubs(),
      description: 'Draggable floating button and view-mode indicator: its launcher marks a view rendered off the default branch or without a token, and opens a drawer whose tabs report what this page is, how it was delivered, and what it says, and take a note on it. The full account is docs/fab.md.',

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

               Not at the words, since on a phone the platform's own callout
               lands on them, and on a desktop most selections are made to copy.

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
               takes the arrow keys. The time leads, then the ring, then the
               views as named pills on one line, then the verbs of the view
               showing and the close. -->
          <!-- PUT AWAY, the header is the footer (FOOTER_ON): the views'
               pills open the panel on their view, its bare ground and the
               caret open it where it was last, a drag up pulls it open, and
               FOOTER_TOOLS stand at its right in place of the open panel's
               verbs. While the launcher is tucked into the corner, the header
               ends short of the tab. -->
          <div data-fab-bottom-head @pointerenter="floorPrebuild()" @focusin="floorPrebuild()" @pointerdown="floorPress($event)" @click="floorTap($event)"
               class="relative z-10 shrink-0 flex items-stretch gap-1 pl-2 bg-blue-900 text-blue-50 select-none touch-pan-x cursor-ns-resize"
               :class="(!bottom &amp;&amp; footerOn ? 'h-6.5 pointer-coarse:h-7.5 text-sm ' : 'h-5.5 pointer-coarse:h-6.5 text-xs ') + (!bottom &amp;&amp; tuckNow ? 'pr-7' : 'pr-0.5')">
            <div role="separator" tabindex="0" aria-orientation="horizontal" aria-label="Height of the floor panel"
                 aria-valuemin="15" aria-valuemax="85" :aria-valuenow="Math.round(bottomPct)"
                 @keydown="floorKey($event)" data-fab-floor-grip
                 class="absolute left-1/2 -translate-x-1/2 top-[3px] h-[3px] w-9 rounded-full bg-blue-200 opacity-0 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-50"></div>
            <!-- THE PANEL'S CLOCK: local time to the minute, and how long ago
                 the newest change in the activity cache was pushed, once it has
                 been read, to the second while that is under five minutes. A
                 ring beside the time drains toward the cache's next read
                 (RECENT_EVERY), and a tap on it reads the tab again. All of it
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
              <span class="flex min-w-3.5">${FAB_SEAT('floorRing')}</span>
              ${FAB_SEAT('pushAge')}
            </span>
            <!-- THE VIEWS, as named pills on one line that scrolls sideways
                 when they outgrow it; the strip's end fades, the cue that
                 more follow. The view showing scrolls into reach when another
                 surface opens it (_bottomChanged). -->
            <div class="flex-1 min-w-0 pointer-coarse:-my-2.5 pointer-coarse:py-2.5 flex items-stretch gap-0.5 overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden pr-5 [mask-image:linear-gradient(to_right,black_calc(100%-1.25rem),transparent)]"
                 role="tablist" aria-label="Floor panel views" data-fab-bottom-tabs>
              ${FLOOR_VIEWS.map(FLOOR_PILL).join('')}
            </div>
            <div class="shrink-0 flex items-center gap-0.5 pointer-coarse:gap-2">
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
          <!-- THE PANEL'S BODY, its pages and its footer of tools, is a file of its
               own (kits/fab-floor.js), read as the pointer reaches the header
               or the panel opens, and drawn then. -->
          <template x-if="bottom &amp;&amp; !kitIn.floor"><div class="p-3 text-sm text-base-content/50" x-text="kitError.floor || 'Loading…'" data-fab-floor-wait></div></template>
          ${FAB_SEAT('floor', '(bottom || bottomBuilt || floorRise) &amp;&amp; ')}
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
        this._kitLoad('floor');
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
        this._selfLoad('kits/link-route.js', () => !!window.LinkRoute);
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
      // `probeHeld` puts the pause key's state on its own glyph. `hasToken`
      // decides which verb the send button is, since it has to be known before
      // the tap: iOS spends the gesture on the first await, so a share offered
      // after a failed filing is refused.
      probeHeld: false,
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
        return Math.round(this.winH * this.bottomPct / 100);
      },
      // The window's height, kept as it turns or is resized.
      winH: window.innerHeight || 0,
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
        this.$watch('bottom', (now, was) => { if (now) { this.floorRelease(); this.bottomLast = now; } this._bottomChanged(now, was); if (!now !== !was) this._liftDocks(!!now || this.footerOn); });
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
        whenIdle(() => { if (!gone && this.footerOn) this.$nextTick(() => this._primeClasses()); });
        if (this.bottom) this._liftDocks(true);
        on(window, 'resize', () => { this.winH = window.innerHeight || 0; if (this._padWas != null) this._footerPad(); });
        on(window, 'look:start', () => { if (this.bottom || this.footerOn) this._liftDocks(true); });
        on(window, 'wt:bridge-registration', () => this._syncBridgeUrl());
        const bridge = new MutationObserver(() => this._syncBridgeUrl());
        bridge.observe(document.documentElement, { attributes: true, attributeFilter: ['data-wt-bridge-registered-url'] });
        off.signal.addEventListener('abort', () => bridge.disconnect());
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
        if (window.gh?.load) this._selfLoad('kits/title-tip.js', () => !!window.TitleTip);
        on(document, 'web-tools:hard-refresh', () => this.hardRefresh());
        on(window, 'mark-pad', (e) => this.padUp(!!(e.detail && e.detail.shown)));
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
        // Ask for the drawer from anywhere, including from inside a toss frame
        // (same-origin under #gh=, so the frame calls up to this window). The
        // swipe deck's header uses it: on a phone the deck is the whole screen
        // and the launcher is right there, but on a desktop the deck is a
        // centred panel and the fab reads as belonging to the page behind it,
        // so the deck offers its own way in rather than leaving the connection
        // to be guessed. Same announcement idiom as the hard refresh above.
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
          this.$nextTick(() => { this._footerPad(); this.panelClock(true); this._liftDocks(true); });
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
        if (left) setTimeout(() => this._reportUnfinished(left), 1200);
        on(window, 'pagehide', this._crumbDone);
        on(window, 'toss-subject', () => this.adoptSubject());
        // A FRAME THAT LOADS MAY CARRY THE SUBJECT, as the app's hosted view
        // does: its renderer announces in its own window, and the launcher
        // would learn the app's ref only when the sidebar opened and read the
        // layers (owner, 2026-12-07: blue at first paint on a budget-drs
        // branch, yellow after a double tap). So each iframe's load, and each
        // announcement inside one, reads the layers again. `load` does not
        // bubble, so it is caught on the way down.
        on(document, 'load', (e) => {
          const f = e.target;
          if (!f || f.tagName !== 'IFRAME') return;
          try {
            const w = f.contentWindow;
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
        // The newer-on-branch check, here for a page that adopted no subject
        // (a ?use= pin), and again whenever the tab comes back into view,
        // which is when a reader expects a reload to show new work. No polling.
        this.checkNewer();
        this.checkLine();
        // The walkthrough badge reads the page's declaration now and again
        // once a framed page has had time to arrive.
        this.readPageWalks();
        setTimeout(() => this.readPageWalks(), 1500);
        on(document, 'visibilitychange', () => { if (document.visibilityState === 'visible') this.checkNewer(true); });
        // Console counts (header badges) + fallback list. Prefer the
        // retention kit (kits/console.js); fall back to gh-api's raw
        // __consoleLogs + 'consolelog' event. The rich panel, mounted
        // below, is the primary renderer once it's available.
        // CAPPED, because nothing else was. The array grew for the life of the
        // page, and the take already slices it to 300, so anything past that
        // was being kept only to be walked by the fallback list above and then
        // thrown away. The oldest go first: a console read after a failure is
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
        // The kits that joined as the component was made (FAB_KITS).
        this._kitsTold();
      },

      destroy() {
        if (this.footerOn) this._footerPad(false);
        this._kitsTell('left');
        gone = true;
        cancelAnimationFrame(this._floorLiftRaf);
        off.abort();
        this._offConsole?.();
        clearTimeout(this._pageIdentT);
        this.$root?.removeAttribute('data-web-tools-fab');
        this.receptionUnwire();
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

      // WHICH BUTTON, WHICH IS THE ONLY ORDER-FREE READING OF A RIGHT-CLICK.
      //
      // The first fix for "right-click also opens the drawer" (2026-09-08) was
      // onContextMenu's `lpFired = true` alone, on the stated premise that a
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
        const same = (this.down && this.lpFired) || (this.radial && Date.now() - this._radialAt < 400);
        this._clearLongPress();
        this.lpFired = true;
        if (same) return;
        if (this.radial) { this.closeRadial(); return; }
        this.longPress();
      },

      // THE LONG PRESS OPENS THE RING (2026-12-18), whose header circle
      // (toggleHeader) shows or hides the page's header.
      longPress() {
        this.walkChoice = false;
        if (!this.radial) this.openRadial();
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
        if (!window.io?.pasteItems) this._selfLoad('kits/io.js', () => !!window.io?.pasteItems);
        if (!window.StageHandoff) this._selfLoad('kits/stage-handoff.js', () => !!window.StageHandoff);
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
            // The handles the panel's tabs give (FLOOR_PARTS' comment), a kit's while the
      // panel is shut too.
      floorParts: {},
      floorPartHandle(key, h) { this.floorParts[key] = h; },
      // THE KITS (FAB_KITS): which have joined, which could not load, and the
      // markup each brought, by seat.
      kitIn: {}, kitError: {}, kitSeats: {},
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
            this._say(this.kitError[key]);
          }
          if (!ok || place && (turn !== turns[place] || at !== this._doorAt(place))) return undefined;
          return this[name](...args);
        });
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
        if (this.down && this.lpFired) return this._ringDrag(e);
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
        setTimeout(() => this._crumb('t0:' + (() => { try { return document.querySelectorAll('*').length; } catch { return '?'; } })(), true), 0);
        setTimeout(() => this._crumb('t300', true), 300);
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
          if (win.gh?.load) for (const k of ['kits/land.js', 'kits/look.js']) await win.gh.load(k, { retry: true });
        } catch (e) { window.__note?.(e, { where: 'alpineComponents/fab.js', why: 'The walkthrough has no look kit to run on' }); }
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
        on(window, 'look:slot', read);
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
      // Whether the reader asked for less motion.
      _still() { try { return !!window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (err) { return false; } },
      _travel(was, now) {
        if (was === now) return;
        const n = ++this._stowN;
        if (this._still() || typeof requestAnimationFrame !== 'function') { this.stow = ''; return; }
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
        const cx = this.docked ? this.lookSlot.left + 28 : windowWidth() - this.HOME - 28 + this.x;
        return cx < windowWidth() / 2;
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

      // ── Traffic ─────────────────────────────────────────────────────────
      // lib/kits/traffic.js carries the arithmetic and every honesty rule; these are
      // the thin delegates the template binds to. They degrade to a plain
      // number rather than throwing when the module is not present, which is
      // the case for a page that pulled fab.js alone without the boot chain.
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
      FLOOR_SUBJECTS: FLOOR_VIEWS.map(v => v.key),
      // Where the panel opens when nothing names a view: the page pill's
      // page, first on the strip, with New second (the owner, 2026-12-15:
      // "Yes we should land it"). A remembered floor or ?floor=new still opens
      // the view it names.
      FLOOR_HOME: 'branches',
      FLOOR_TOOLS: FLOOR_TOOLS.map(t => t.key),
      FLOOR_ALIAS: { front: 'new', comment: 'notes', recent: 'new', renders: 'new', calls: 'new', topics: 'threads', page: 'branches', files: 'search' },
      // The files that draw a tab, asked for together: the panel's body and the
      // tab's own.
      _floorFiles(tab) {
        tab = this.FLOOR_ALIAS[tab] || tab || this.FLOOR_HOME;
        if (tab === 'prompts') tab = this.floorList;
        const part = FLOOR_PARTS[tab], kit = part ? part.needs : FLOOR_KIT[tab];
        this._kitLoad('floor');
        if (kit) this._kitLoad(kit);
        if (part) this._selfLoad(part.file, () => !!window.__floorParts?.[tab]);
      },
      floorPrebuild() {
        if (this.bottomBuilt) return;
        this.bottomBuilt = true;
        this._floorFiles(this.bottomLast);
      },
      // A press on a pill draws its page while the finger or button is still
      // down, before the tap that shows it. A press that turns into a drag has
      // only drawn it early. One made before the panel's file is in is kept, so the
      // drag it starts is taken up when the file comes (floorDragAt).
      _floorHeld: null,
      floorPress(e) {
        if (!this.kitIn.floor) {
          this._floorHeld = e;
          for (const type of ['pointerup', 'pointercancel']) on(window, type, () => { this._floorHeld = null; }, { capture: true, once: true });
        }
        const tab = e.target.closest?.('[data-fab-bottom-tabs] [data-floor-key]')?.dataset.floorKey;
        if (!tab || this.floorDrawn?.[tab]) return;
        this.bottomBuilt = true;
        this._floorDraw(tab);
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

      // WHAT THE PAGE IN VIEW WAS SCANNED FOR, kept a minute (gh-api.js, once), so
      // a reader who swipes a deck of files there and back asks once for each.
      // For what GraphQL answers and for lists worth parsing once; the client
      // keeps a plain read a minute by itself.
      _scanRead(key, make) { return window.GH.once(scans, key, make, { ttl: 60000 }); },
      _scanForget() { scans.clear(); },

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
        if (!count) return null;
        try {
          void w.frames[0].location.href;         // throws for cross-origin
          return { win: w.frames[0], sealed: false };
        } catch (e) { return { win: null, sealed: true }; }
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
          await window.GH.job('Launcher: newer versions', fresh ? 'timer' : 'arrival', async () => {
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
          });
        } catch (e) {
          // The count last read stays: a failed recheck says nothing of the branch.
          window.__note?.(e, { where: 'alpineComponents/fab.js', why: 'Newer versions of ' + repo + ' are not counted' });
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
        return window.plural(n, 'newer version');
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
          const gh = new window.GH({ repo, token: this._savedToken() }), { enc } = window.RepoAddress.github;
          const c = await window.GH.job('Launcher: where the branch stands', 'arrival', () => gh.req('compare/' + enc(base) + '...' + enc(ref), { quiet: true }));
          if (this._lineKey === key) this.line = { ahead: (c && c.ahead_by) || 0, behind: (c && c.behind_by) || 0 };
        } catch (e) { window.__note?.(e, { where: 'alpineComponents/fab.js', why: 'How far ' + ref + ' has moved from ' + base + ' is not shown' }); }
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
      // Leave for a URL. A launcher opted into a frame (data-allow-framed)
      // leaves by the outermost page: a toss forbids writing its address and
      // gives __tossLeave instead, as the app shell's _leaveFrame reads it.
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

      // The guide renderer lives in kits/guide-render.js, not here. It was this
      // drawer's alone until 2026-08-06; pages/branch.html renders the same
      // body under the same rules, and the estate's branch takeover renders
      // that page full-viewport, so a second copy would have been three
      // surfaces disagreeing about what a guide link means. These two are the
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
      get probeOn() {
        try { const w = this._subjectWin(); return !!(w && w.Probe && w.Probe.on); }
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
      // This library's own repository and its site.
      HUB: 'mehrlander/web-tools', SITE: 'https://mehrlander.github.io/web-tools/',
    };
    const here = Object.keys(FAB_KITS).filter(key => kitsOf(key).every(kitHere));
    here.forEach(key => joined.add(key));
    kitsLay(own, here, null);
    return own;
  });
};
if (window.Alpine && window.Alpine.data) registerFab();
else document.addEventListener('alpine:init', registerFab);
