document.addEventListener('alpine:init', function() {
  // The shared builders and file names (kits/map-ui.js).
  const {
    REGISTRY_GLYPH, useRef, SET_MANIFEST, DOCS_MANIFEST, AGENTS_MANIFEST, TOOLS_MANIFEST, SKILLS_MANIFEST,
    COMPONENTS_MANIFEST, esc, selRef, PROPS_VOCAB, mapPillStrip, mapStick, PROPS_MANIFEST, PROPS_DECLS,
    MAP_PANE, TAB_LEDES, readConfigsCache,
  } = window.MapUi;
  // The address as it arrived. The shell checks ?tab= against its own route
  // list and rewrites the address before this component mounts, and under
  // ?use= that list is main's, so a subview a branch adds falls back to Reach
  // there. Read here, at alpine:init, the address still names it; init() lets
  // it win when this component draws the tab, so a branch preview opens on
  // the tab the branch adds. On main the two lists agree and this is inert.
  // It holds until the reader opens another tab (leaveTab), so a Map mounted
  // again (reread) opens on the tab it showed.
  let arrivedTab = (() => {
    try { const q = new URLSearchParams(location.search); return q.get('view') === 'map' ? q.get('tab') : null; }
    catch { return null; }
  })();
  // The Map's strip as data: its top-level tabs, each tab's subviews in strip
  // order, and the addresses a subview draws inside itself. Held here rather than in the component so window.MapTabs can name
  // a Map tab for a view outside the Map (a program's views, alpineComponents/
  // program.js) whether or not the Map has mounted.
  const MAP_STRIP = {
    // The top-level tabs as data, and the strip is generated from them.
    // A tab's key is its first subview's, so a tab lands on that reading.
    // Each address keeps a description: all of them together in Overview, the
    // Map's front door, and each one in its own Sources and methods. The
    // sentences live in docs/map-tabs.csv, one row per address, fetched once
    // at mount; map-tabs.test.mjs holds the row set to these keys in both
    // directions and the sentences to the description's shape, so a tab
    // still cannot ship without one.
    TABS: [
      { k: 'connections', n: 'Connections', i: 'ph-graph' },
      { k: 'structure', n: 'Overview', i: 'ph-map-trifold', m: 'overview' },
      // Estate: the estate around the app. Its key is `reach`, the address of
      // Routes, its first subview.
      { k: 'reach', n: 'Estate', i: 'ph-globe-hemisphere-west' },
      { k: 'research', n: 'Research', i: 'ph-magnifying-glass' },
      { k: 'harness', n: 'Harness', i: 'ph-wrench' },
      { k: 'model', n: 'Browser', i: 'ph-browser', m: 'browser' },
      { k: 'data', n: 'Data', i: 'ph-database' },
      { k: 'watch', n: 'Watch', i: 'ph-eye' },
    ],
    SUBVIEWS: {
      connections: [
        { k: 'connections', n: 'Graph', i: 'ph-graph' },
        { k: 'links', n: 'Links', i: 'ph-link' },
        { k: 'coverage', n: 'Coverage', i: 'ph-chart-bar' },
      ],
      // Overview: the Web Tools app itself. Structure charts the app (its
      // views, their tabs and the FAB); Contents lists every address;
      // Purpose is the mission and goals behind them; Icons is where the
      // estate has settled on a symbol, and for what. Structure leads, so
      // the tab and a signed-out ?view=map land on it; Contents has the key
      // `overview`, which published links use.
      structure: [
        { k: 'structure', n: 'Structure', i: 'ph-layout' },
        { k: 'overview', n: 'Contents', i: 'ph-list-dashes' },
        { k: 'aims', n: 'Purpose', i: 'ph-target' },
        { k: 'icons', n: 'Icons', i: 'ph-shapes' },
      ],
      // Estate (the tab keyed `reach`): the repositories and places around
      // the app. It lands on the routes diagram, which draws the whole estate
      // from public data.
      reach: [
        { k: 'reach', n: 'Routes', i: 'ph-share-network' },
        { k: 'programs', n: 'Programs', i: 'ph-columns', directory: true },
        // Repos: the Repos grid (alpineComponents/repos-view.js), every
        // estate repository's card beside the selected one's folders, with
        // Unfiled and Hidden tabs and the Add form, where a repository joins,
        // leaves or is regrouped. ?view=repos and ?tab=repos open it too.
        { k: 'estate', n: 'Repos', i: 'ph-cards' },
        { k: 'projects', n: 'Projects', i: 'ph-folders' },
        { k: 'personas', n: 'Personas', i: 'ph-users-three', directory: true },
        { k: 'outposts', n: 'Outposts', i: 'ph-flag-pennant', m: 'outposts' },
      ],
      research: [
        { k: 'research', n: 'Probes', i: 'ph-magnifying-glass' },
        { k: 'exploration', n: 'Exploration', i: 'ph-compass' },
      ],
      // Harness: the software that runs a model as an assistant, as
      // docs/environment/README.md defines it.
      harness: [
        { k: 'harness', n: 'Automation', i: 'ph-wrench' },
        { k: 'tools', n: 'Tools', i: 'ph-hammer' },
        // Lenovo: the owner's laptop, where the Background program's unattended
        // work runs; the Gemini jobs diagram and where the rest is kept
        // (alpineComponents/lenovo-map.js).
        { k: 'lenovo', n: 'Lenovo', i: 'ph-laptop' },
        // Checkouts: the repository checkouts on the Lenovo, so beside it.
        { k: 'checkouts', n: 'Checkouts', i: 'ph-git-branch' },
        // Records: the session-record crosswalk, each unified field beside
        // the path each program keeps it under (alpineComponents/records-map.js).
        { k: 'records', n: 'Records', i: 'ph-columns' },
        { k: 'set', n: 'Writers', i: 'ph-flow-arrow' },
        { k: 'tests', n: 'Tests', i: 'ph-flask' },
        { k: 'distribution', n: 'Distribution', i: 'ph-package' },
        { k: 'agents', n: 'Agents', i: 'ph-robot' },
        { k: 'peeves', n: 'Peeves', i: 'ph-cat' },
        { k: 'context', n: 'Context', i: 'ph-circles-three' },
        { k: 'lifetimes', n: 'Lifetimes', i: 'ph-hourglass-medium' },
      ],
      // Browser: what the apps put on screen and the code that draws it. The
      // model first, every concept and how they relate; then the two concepts
      // under their own names, the units (one card per view, tab or page) and
      // the patterns their main regions take; then the lenses over both.
      model: [
        { k: 'model', n: 'Model', i: 'ph-intersect-three' },
        { k: 'units', n: 'Pages', i: 'ph-squares-four' },
        { k: 'forms', n: 'Forms', i: 'ph-identification-card' },
        { k: 'patterns', n: 'Patterns', i: 'ph-shapes' },
        { k: 'diagrams', n: 'Diagrams', i: 'ph-chart-pie-slice' },
        { k: 'dimensions', n: 'Dimensions', i: 'ph-sliders-horizontal' },
        { k: 'views', n: 'Views', i: 'ph-signpost' },
        { k: 'kits', n: 'Kits', i: 'ph-toolbox' },
        { k: 'components', n: 'Components', i: 'ph-puzzle-piece' },
        // Code: the browser code as families in layer bands, drawn by its own
        // component (alpineComponents/code-map.js) from a generated payload.
        { k: 'code', n: 'Code', i: 'ph-tree-structure' },
        { k: 'showing', n: 'Showing', i: 'ph-paper-plane-tilt' },
        { k: 'fab', n: 'FAB', i: 'ph-sidebar-simple' },
        // Anatomy: each floor panel tab's parts, fields and the sources they
        // bind to (alpineComponents/floor-anatomy.js, inquiry ui-anatomy-25hs9f).
        { k: 'anatomy', n: 'Anatomy', i: 'ph-layout' },
      ],
      // Data: every table the estate declares, each column in the
      // primitive it holds (docs/column-primitives.md). Registries, the
      // same list narrowed to the hub's registries, is drawn inside it.
      // Attributes is what .gitattributes gives each file, by pattern.
      data: [
        { k: 'data', n: 'Tables', i: 'ph-table' },
        { k: 'relations', n: 'Relations', i: 'ph-tree-view' },
        { k: 'attributes', n: 'Attributes', i: 'ph-tag' },
        // Standards: the agreed forms, for documents, records, tables and texts.
        { k: 'standards', n: 'Standards', i: 'ph-ruler' },
        // Processes: how sessions, bills and fiscal notes are processed, step by
        // step (alpineComponents/diagram-map.js, `session-flow`).
        { k: 'processes', n: 'Processes', i: 'ph-path' },
      ],
      // Watch: what to keep an eye on, from the private registry: the paths
      // that start code on a machine, what the public repo holds, and where
      // email addresses sit.
      watch: [
        { k: 'watch', n: 'Ways in', i: 'ph-door-open' },
        { k: 'concerns', n: 'Concerns', i: 'ph-tree-structure' },
        { k: 'public', n: 'Public', i: 'ph-globe-simple' },
        { k: 'names', n: 'Emails', i: 'ph-at' },
      ],
    },
    // Addresses a subview draws inside itself rather than as a stop of its
    // own on the strip: Automation's trigger row opens Events and
    // Scheduled, and the strip marks Automation while either is open;
    // Tables' Registries chip opens Registries.
    WITHIN: [
      { k: 'events', n: 'Events', i: 'ph-lightning', host: 'harness' },
      { k: 'scheduled', n: 'Scheduled', i: 'ph-clock-clockwise', host: 'harness' },
      { k: 'registries', n: 'Registries', i: REGISTRY_GLYPH, host: 'data' },
    ],
    // The sections the Context view draws with this component, map({ host:
    // 'docs' }), in its row's order. The view's key is docs in the code and
    // context in its address; the shell's DOCS_SECTIONS lists the same keys,
    // so an old ?view=map&tab= link still finds a section.
    DOCS: [
      { k: 'skills', n: 'Skills', i: 'ph-sparkle' },
      { k: 'growth', n: 'Growth', i: 'ph-chart-scatter' },
      { k: 'policy', n: 'Policy', i: 'ph-tree-structure' },
      { k: 'themes', n: 'Themes', i: 'ph-graph' },
      { k: 'glossary', n: 'Glossary', i: 'ph-book-open-text' },
      { k: 'comments', n: 'Comments', i: 'ph-chat-centered-text' },
      { k: 'classes', n: 'Classes', i: 'ph-tree-view' },
    ],
  };
  // Two entries in Estate open the shell's existing directories. Only the
  // subviews drawn here belong in the Map's route, model and sources tables.
  const estateNavigation = MAP_STRIP.SUBVIEWS.reach;
  const directoryTab = k => estateNavigation.some(v => v.directory && v.k === k);
  MAP_STRIP.SUBVIEWS.reach = estateNavigation.filter(v => !v.directory);
  const DOCS_KEYS = MAP_STRIP.DOCS.map(d => d.k);
  // Each address's tab, where the address is not the tab's own: { links: 'connections', ... }.
  MAP_STRIP.SUBVIEW_PARENT = Object.fromEntries(Object.entries(MAP_STRIP.SUBVIEWS)
    .flatMap(([tab, views]) => views.flatMap(v => [v, ...MAP_STRIP.WITHIN.filter(w => w.host === v.k)]).filter(v => v.k !== tab).map(v => [v.k, tab])));
  // docs/showing-mechanisms.csv names its markers in words; these are the
  // emoji CONVERSATION.md gives the same links, and x is no marker. Above the
  // component, since a program's Showing tile draws them too (kits/program-plots.js).
  const ICON_WORDS = { diamond: '🔷', disc: '🥏', box: '📦', x: '' };
  // window.MapTabs.find(key): a Map address's own entry, { k, n, i }, the
  // subview's where a tab shares its key with the subview it lands on;
  // window.MapTabs.glyphs, the marker words above.
  window.MapTabs = {
    find(k){ return [...Object.values(MAP_STRIP.SUBVIEWS).flat(), ...MAP_STRIP.WITHIN, ...MAP_STRIP.DOCS, ...MAP_STRIP.TABS].find(t => t.k === k) || null; },
    glyphs: ICON_WORDS,
  };
  // THE TABS IN FILES OF THEIR OWN (inquiry large-files-split-pdi6ly). A part
  // is one tab, or a few that share data. Its markup, state, reads and sources
  // are in `file`, an Alpine component (`data`) that registers itself and sets
  // window.__mapParts[key]. The first time one of its `tabs` is shown, openPart
  // mounts the component in the part's seat (partSeat), where Alpine resolves a
  // name in the component first and in the Map second, and the seat gives the
  // component to partOpened. The app's bundle (dist/app.js) carries the files
  // and loads none; openPart does. What every part is given is under "What the
  // Map gives a tab" below: hubGh, readOnce, strip and the tip members.
  // A member a part sets with `this.name =` is declared in its object, or
  // Alpine writes it on the app, where another Map finds it (map-names.test.mjs).
  // The part answers through two members: tabReads(tab), what a tab loads, and
  // tabSources({ add, config, sessions, rows }), what its Sources panel lists. It may
  // answer five more: tabAbout(), the { notes, sections, selection } it adds to
  // the drawer's About tab; tabLeft(), the reader opened another tab;
  // declarationsChanged(), the estate's declarations are to be read again;
  // tokenReads(), what it reads only with a token, asked again when one lands;
  // and addressed(keys), an address opened a tab it has already drawn (a link,
  // Back or Forward), with the address keys it named (the shell's mapAsked).
  // node/test/map-parts.test.mjs holds every tab to a part.
  const MAP_PARTS = {
    tests: { file: 'alpineComponents/map-tests.js', data: 'mapTests', tabs: ['tests'] },
    aims: { file: 'alpineComponents/map-aims.js', data: 'mapAims', tabs: ['aims'] },
    registries: { file: 'alpineComponents/map-registries.js', data: 'mapRegistries', tabs: ['data', 'registries'] },
    attributes: { file: 'alpineComponents/map-attributes.js', data: 'mapAttributes', tabs: ['attributes'] },
    standards: { file: 'alpineComponents/map-standards.js', data: 'mapStandards', tabs: ['standards'] },
    relations: { file: 'alpineComponents/map-relations.js', data: 'mapRelations', tabs: ['relations'] },
    components: { file: 'alpineComponents/map-components.js', data: 'mapComponents', tabs: ['components'] },
    kits: { file: 'alpineComponents/map-kits.js', data: 'mapKits', tabs: ['kits'] },
    growth: { file: 'alpineComponents/map-growth.js', data: 'mapGrowth', tabs: ['growth'] },
    themes: { file: 'alpineComponents/map-themes.js', data: 'mapThemes', tabs: ['themes'] },
    comments: { file: 'alpineComponents/map-comments.js', data: 'mapComments', tabs: ['comments'] },
    glossary: { file: 'alpineComponents/map-glossary.js', data: 'mapGlossary', tabs: ['glossary'] },
    classes: { file: 'alpineComponents/map-classes.js', data: 'mapClasses', tabs: ['classes'] },
    reach: { file: 'alpineComponents/map-reach.js', data: 'mapReach', tabs: ['reach', 'outposts', 'distribution'] },
    harness: { file: 'alpineComponents/map-harness.js', data: 'mapHarness', tabs: ['harness', 'events', 'scheduled'] },
    skills: { file: 'alpineComponents/map-skills.js', data: 'mapSkills', tabs: ['skills', 'agents'] },
    tools: { file: 'alpineComponents/map-tools.js', data: 'mapTools', tabs: ['tools'] },
    set: { file: 'alpineComponents/map-set.js', data: 'mapSet', tabs: ['set'] },
    watch: { file: 'alpineComponents/map-watch.js', data: 'mapWatch', tabs: ['watch', 'concerns', 'public', 'names'] },
    context: { file: 'alpineComponents/map-context.js', data: 'mapContext', tabs: ['context'] },
    lifetimes: { file: 'alpineComponents/map-lifetimes.js', data: 'mapLifetimes', tabs: ['lifetimes'] },
    icons: { file: 'alpineComponents/map-icons.js', data: 'mapIcons', tabs: ['icons'] },
    overview: { file: 'alpineComponents/map-overview.js', data: 'mapOverview', tabs: ['structure', 'overview', 'diagrams'] },
    units: { file: 'alpineComponents/map-units.js', data: 'mapUnits', tabs: ['units', 'dimensions', 'patterns', 'forms'] },
    model: { file: 'alpineComponents/map-model.js', data: 'mapModel', tabs: ['model'] },
    projects: { file: 'alpineComponents/map-projects.js', data: 'mapProjects', tabs: ['projects', 'research', 'exploration', 'checkouts'] },
    policy: { file: 'alpineComponents/map-policy.js', data: 'mapPolicy', tabs: ['policy'] },
    peeves: { file: 'alpineComponents/map-peeves.js', data: 'mapPeeves', tabs: ['peeves'] },
    views: { file: 'alpineComponents/map-views.js', data: 'mapViews', tabs: ['views'] },
    showing: { file: 'alpineComponents/map-showing.js', data: 'mapShowing', tabs: ['showing', 'fab'] },
  };
  const PART_OF = Object.fromEntries(Object.entries(MAP_PARTS).flatMap(([k, p]) => p.tabs.map(t => [t, k])));
  const partSeat = key => `
          <template x-if="partSeated.${key}"><div class="contents" x-data="${MAP_PARTS[key].data}" x-init="partOpened('${key}', $data)" data-map-part="${key}"><div class="contents" x-html="template"></div></div></template>`;
  // One object of several, getters kept as getters: the frame's members, with
  // the document reader's (kits/map-deck.js) and the coded page units'
  // (kits/map-patterns.js), so every part reaches all three through `this`.
  const mix = (map, ...more) => {
    for (const m of more) Object.defineProperties(map, Object.getOwnPropertyDescriptors(m));
    return map;
  };
  // Estate's comparison and persona list have their own scroll panes and
  // addresses. Share the two rows of navigation without starting any Map reads.
  function navigation() {
    return {
      // The strip, the tabs and their subviews as data (MAP_STRIP, above the
      // component, where window.MapTabs names a tab for views outside it).
      TABS: MAP_STRIP.TABS,
      SUBVIEWS: MAP_STRIP.SUBVIEWS,
      SUBVIEW_PARENT: MAP_STRIP.SUBVIEW_PARENT,
      WITHIN: MAP_STRIP.WITHIN,
      DOCS: MAP_STRIP.DOCS,
      get subviewKey(){ return this.WITHIN.find(w => w.k === this.mapTab)?.host || this.mapTab; },
      get displayTab(){ return directoryTab(this.mapTab) ? 'reach' : this.SUBVIEW_PARENT[this.mapTab] || this.mapTab; },
      get subviews(){ return this.displayTab === 'reach' ? estateNavigation : this.SUBVIEWS[this.displayTab] || []; },
      // A strip of tabs or chips scrolls sideways, so the one an address picks
      // can sit past its edge. Scroll the strip alone; the page stays put.
      revealTab(el){
        const strip = el?.closest('.scroll-strip') || el?.parentElement;
        if (!strip) return; // A subview strip can unmount before its nextTick runs.
        const a = el.getBoundingClientRect(), b = strip.getBoundingClientRect();
        // A tab drawn before its view is shown has no place yet, so it is
        // revealed once the strip has a width.
        if (!b.width && window.ResizeObserver) return void new ResizeObserver((_, shown) => {
          if (!strip.clientWidth) return;
          shown.disconnect();
          if ((el.getAttribute('aria-selected') ?? el.getAttribute('aria-pressed')) === 'true') this.revealTab(el);
        }).observe(strip);
        if (a.left < b.left) strip.scrollLeft += a.left - b.left - 8;
        else if (a.right > b.right) strip.scrollLeft += a.right - b.right + 8;
      },
      markStyle(src){ return src ? { '--mark': 'url("' + src + '")' } : {}; },
      // A Map mark the hub draws for a tab group or an outpost, in
      // docs/favicons/map/, painted the same way.
      mapMark(key){ return window.__app?.hubMarkSrc?.('docs/favicons/map/' + key + '.svg') || ''; },
    };
  }
  const mapStickNav = mapStick + ' max-lg:top-0 max-lg:z-30 max-lg:pt-2 max-lg:-mt-2';
  const navTemplate = `
      <!-- data-slot names the unit slot an element fills (data/ui-units/
           codebook.md, "Slots"): this strip is the Tabs of every Map tab,
           the sub-strip the Second-level switch of a tab that has one, and
           the toolbar its controls and Sources action. -->
      <!-- Both tab levels stay on one line at every width. Opening an
           address reveals its selected tab within the scrolling strip. -->
      <div x-show="!host" class="${mapStickNav}" data-map-sticky="nav">
      <div class="${mapPillStrip} items-center gap-0.5 rounded-lg bg-base-200/60 p-0.5 mb-2 w-fit" role="tablist" data-slot="frame:tabs">
        <!-- A tab opens the route it names, its first subview's. -->
        <template x-for="t in TABS" :key="t.k">
          <button role="tab" @click="setTab(t.k)"
                  :aria-selected="displayTab === t.k"
                  x-effect="displayTab === t.k && $nextTick(() => revealTab($el))"
                  class="shrink-0 whitespace-nowrap flex items-center gap-1.5 px-3 py-1.5 rounded-md text-base font-medium transition-colors"
                  :class="displayTab === t.k ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'">
            <span x-show="mapMark(t.m || t.k)" class="max-sm:hidden inline-block size-[1.125rem] shrink-0 bg-current [mask:var(--mark)_center/contain_no-repeat]"
                  :style="markStyle(mapMark(t.m || t.k))" aria-hidden="true"></span>
            <i aria-hidden="true" x-show="!mapMark(t.m || t.k)" class="ph text-lg max-sm:hidden" :class="t.i"></i><span x-text="t.n"></span></button>
        </template>
      </div>
      <template x-if="subviews.length > 1">
        <div class="${mapPillStrip} items-center gap-0.5 rounded-lg bg-base-200/40 p-0.5 mb-2 w-fit"
             role="tablist" :aria-label="displayTab + ' views'" data-slot="frame:subtabs">
          <template x-for="s in subviews" :key="s.k">
            <button role="tab" @click="setTab(s.k)" :aria-selected="subviewKey === s.k"
                    x-effect="subviewKey === s.k && $nextTick(() => revealTab($el))"
                    class="shrink-0 whitespace-nowrap flex items-center gap-1.5 px-2.5 py-1 rounded-md text-sm font-medium transition-colors"
                    :class="subviewKey === s.k ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/50 hover:text-base-content'">
              <span x-show="s.m && mapMark(s.m)" class="inline-block size-4 shrink-0 bg-current [mask:var(--mark)_center/contain_no-repeat]"
                    :style="markStyle(s.m && mapMark(s.m))" aria-hidden="true"></span>
              <i aria-hidden="true" x-show="!(s.m && mapMark(s.m))" class="ph text-base" :class="s.i"></i><span x-text="s.n"></span></button>
          </template>
        </div>
      </template>
      </div>`;

  // The Map view: the estate's coordination layer made inspectable. It is the
  // operational face of the constellation doctrine (home's
  // created/2026-06-27-constellation-architecture.md, kernel at the hub's
  // docs/CONSTELLATION.md), in top-level tabs, each a strip of subviews;
  // MAP_STRIP is the list.
  //
  // What belongs here is what no single repository owns. Skills and Growth draw
  // a row per repository and still belong, since each is assembled from what
  // the repositories declare in their own manifests, or from what the hourly
  // crawl derives into the private registry (the file and document indexes). A
  // view reads another repository's own tree only for the repository a reader
  // picks. A fact about one repository goes on that repository's card
  // (alpineComponents/estate.js).
  // The hub's own halves are public (the hub repo is public); the federated
  // ones read the private registry's crawl and are token-gated.
  //
  // map() is the Map view; map({ host: 'docs' }) is the same component in the
  // Context view, pinned to the sections in MAP_STRIP.DOCS: no strip (the
  // Context view draws its own row), its section read from the shell's
  // docsTab, and any other tab it is asked for opened in the Map.
  Alpine.data('map', function(opts = {}) {
    if (opts.directory) return mix({
      host: '', mapTab: opts.directory, template: navTemplate,
      init(){ window.mountTemplate(this); },
      setTab(tab){ if (tab !== this.mapTab) window.__app.goMap(tab); },
    }, navigation());
    // The parts (MAP_PARTS): each one's component once it has answered, the asks
    // under way, and the call that settles each.
    const parts = new Map(), opening = new Map(), seated = new Map();
    const REREAD = opts.host ? 'Re-read this section' : 'Re-read this tab';
    // What the members under "What the Map gives a tab" keep: the reads under
    // way, each pick's count and answers, the tabs whose reads ran as a job, and
    // what a strip and a tip hold beside their tab's own members.
    const reading = new Map(), runs = new Map(), picks = new Map(), opened = new Set(), strips = new Map(), early = new Map(), fits = new Map(), tips = new Map(), decks = new Map();
    // The list's indent by depth and its dot by the node's tone, as whole
    // class names so Tailwind generates them.
    const FIG_INDENT = ['pl-1', 'pl-5', 'pl-9', 'pl-13', 'pl-17', 'pl-21'];
    const FIG_DOT = { neutral: 'bg-base-content/30', root: 'bg-neutral', primary: 'bg-primary', secondary: 'bg-secondary', accent: 'bg-accent', info: 'bg-info',
                      ghost: 'border border-dashed border-base-content/50', unit: 'bg-violet-500', coll: 'bg-blue-500', chrome: 'bg-amber-500' };

    return mix({
      description: 'Map view: the coordination layer made inspectable, in top-level tabs whose subviews each read a committed registry or payload. What each tab shows is one row per address in docs/map-tabs.csv: its gloss and narrative describe the selected view in the app drawer\'s About tab.',

      template: `
        <div class="w-full" data-map-layout>
          ${navTemplate}
          <!-- What the open tab goes without, where the tab has no line of its own for it. -->
          <p x-show="tabLeftOut" class="mb-2 text-base text-error break-words" role="status" data-map-left-out x-text="tabLeftOut"></p>
          <section x-show="mapTab==='connections' || mapTab==='links' || mapTab==='coverage'">
            <template x-if="['connections','links','coverage'].includes(mapTab)">
              <div x-data="connectionsMap()" data-at="connections"></div>
            </template>
          </section>

          <!-- ── Estate: the Repos grid ──────────────────────────────────────
               Its own component (lib/alpineComponents/repos-view.js), which
               reads the estate component through Alpine.store('estate'); the
               shell mounts the estate when this subview opens (mapArrive).
               Mounted on the first visit and kept, since a remount would
               re-read the account's repository list for the cards. -->
          <section x-show="mapTab==='estate'" x-effect="mapTab === 'estate' && (estateGridSeen = true)" data-map-estate data-at="map-estate">
            <template x-if="estateGridSeen">
              <div x-data="reposView()"></div>
            </template>
          </section>

          <!-- ── Lenovo: the laptop's unattended work ──
               lib/alpineComponents/lenovo-map.js draws the Lenovo jobs, the
               gemini diagram web-tools-private's .web-tools.json declares
               under diagrams (lib/alpineComponents/diagram-map.js; &job= is
               the picked box), and lists where the rest is kept. -->
          <section x-show="mapTab==='lenovo'" data-map-lenovo data-at="map-lenovo">
            <template x-if="mapTab==='lenovo'"><div x-data="lenovoMap()"></div></template>
          </section>

          <!-- ── Anatomy: the floor panel tabs' parts, fields and bindings ──
               lib/alpineComponents/floor-anatomy.js draws docs/floor-anatomy.csv,
               derived from the entry beside each tab's code: every tab beside the
               sources it reads, or one tab's parts and fields (&floortab=). -->
          <section x-show="mapTab==='anatomy'" data-map-anatomy data-at="map-anatomy">
            <template x-if="mapTab==='anatomy'"><div x-data="floorAnatomy()"></div></template>
          </section>
          <!-- ── Records: the session-record crosswalk ──
               lib/alpineComponents/records-map.js reads web-tools-private's
               sessions/unified/crosswalk.csv with a token, once per page load:
               a coverage strip per program, a column per program, and the
               picked field (&field=) in the aside. -->
          <section x-show="mapTab==='records'" data-map-records data-at="map-records">
            <template x-if="mapTab==='records'"><div x-data="recordsMap()"></div></template>
          </section>
          <!-- ── Processes: sessions, bills and fiscal notes, step by step ──
               lib/alpineComponents/diagram-map.js draws the session-flow
               diagram declared beside Lenovo's: a series of steps per process,
               and for sessions the lanes, a card a lane (&lane=). -->
          <section x-show="mapTab==='processes'" data-map-processes data-at="map-processes">
            <template x-if="mapTab==='processes'"><div class="pt-1 min-w-0" x-data="diagramMap('session-flow')"></div></template>
          </section>

          <!-- ── Code: the browser code as families ─────────────────────────
               lib/alpineComponents/code-map.js draws data/code-map/web-tools.json
               (node/build/code-map.mjs, refreshed at commit): a band per
               layer, a tile per family, a tapped family's edges and files. -->
          <section x-show="mapTab==='code'" data-map-code data-at="map-code">
            <template x-if="mapTab==='code'"><div x-data="codeMap()" x-init="window.__app?.goCode?.()"></div></template>
          </section>

          <!-- The tip a diagram's mark opens where the mark carries no words
               of its own (the compact tile trees, the Scheduled day): the
               thing's name, a line or two on it, and one control that goes
               to it. A panel-tip, closed by kits/panel-tip.js. -->
          <div x-ref="nodeTip" x-show="nodeTip" x-cloak role="dialog" :aria-label="nodeTip?.title || 'Detail'" data-map-node-tip
               class="fixed z-[60] rounded-xl border border-base-300 bg-base-100 shadow-lg px-4 py-3 text-sm leading-6 max-h-[min(70vh,26rem)] overflow-y-auto"
               :style="nodeTip ? 'left:' + nodeTip.x + 'px;top:' + nodeTip.y + 'px;width:' + nodeTip.w + 'px' : ''">
            <template x-if="nodeTip">
              <div class="flex flex-col gap-1.5">
                <p class="flex items-center gap-1.5 text-base font-semibold min-w-0">
                  <img x-show="nodeTip.img" :src="nodeTip.img" alt="" class="size-4 shrink-0">
                  <i x-show="!nodeTip.img && nodeTip.icon" class="ph shrink-0" :class="nodeTip.icon"></i>
                  <span class="break-words min-w-0" x-text="nodeTip.title"></span></p>
                <template x-for="(l, i) in nodeTip.lines" :key="i"><p :class="i ? 'text-base-content/60' : ''" x-text="l"></p></template>
                <template x-for="p in nodeTip.near || []" :key="p.title"><button type="button" data-node-near class="flex flex-wrap items-center gap-x-3 min-h-9 border-t border-base-200 text-left cursor-pointer hover:text-primary" @click="p.run()"><span x-text="p.title"></span><span class="ml-auto text-base-content/60" x-text="p.words"></span></button></template>
                <button x-show="nodeTip.go" type="button" class="btn btn-sm btn-primary btn-soft self-start mt-1" @click="nodeTipGo()" x-text="nodeTip.go"></button>
                <button x-show="nodeTip.more" type="button" class="btn btn-sm btn-ghost self-start" @click="nodeTipGo('runMore')"><span x-text="nodeTip.more"></span><i class="ph ph-arrow-down" aria-hidden="true"></i></button>
              </div>
            </template>
          </div>

          <p x-show="partWait" class="py-6 text-sm text-base-content/50" role="status" data-map-part-wait><span x-text="partWait"></span>
            <button x-show="partBroken" type="button" class="btn btn-sm" @click="loadTab(mapTab, 'tap')">Retry</button></p>
${Object.keys(MAP_PARTS).map(partSeat).join('')}
        </div>
      `,
      authed: false,
      // The open tab, rendered from here and OWNED by the shell (its `mapTab`,
      // stamped as ?tab=). This copy is seeded from the shell at mount so a deep
      // link opens on the tab it names, and re-seeded by the watch in init() so
      // back and forward walk the tabs.
      mapTab: opts.host === 'docs' ? (DOCS_KEYS.includes(window.__app?.docsTab) ? window.__app.docsTab : DOCS_KEYS[0])
        : window.__app?.mapTab || 'overview',
      // The view this copy is mounted in, when it is not the Map: 'docs'.
      host: opts.host || '',
      // Estate › Repos's grid, mounted on its first visit and kept.
      estateGridSeen: false,
      manifest: null,
      harnessRoles: {},
      agentRoles: {},
      setLoading: false,
      setErr: '',
      routes: null,
      propsReg: null,
      propsLoading: false,
      propsErr: '',
      drawsTab(k){ return this.TABS.some(t => t.k === k) || Object.values(this.SUBVIEWS).some(list => list.some(v => v.k === k))
        || this.WITHIN.some(w => w.k === k) || DOCS_KEYS.includes(k); },
      _overviewTop: null, // the pane's scroll when the Overview was left (markMapScroll)
      // ── The Map as a tree of its tabs (kits/diagram.js, tiles) ─────────────
      // Two diagrams over one tree, read from the strip's own declaration
      // (MAP_STRIP) and never listed here: a group per top-level tab, a tile
      // per address under it, in strip order, each tile opening its tab.
      // Contents opens with the tree as it is (overviewTreeHtml,
      // map-contents-tree). Diagrams opens with the same tree and the Docs
      // view's sections, each tile toned by how its tab meets a diagram
      // (diagramsTreeHtml, map-diagrams-tree): its `opener` in
      // docs/map-tabs.csv names one, or docs/figures.csv registers one at its
      // address without it coming first, or neither. Phone behaviour is the
      // kit's: under 80rem of pane the groups wrap as lines of tiles.
      mapKit: false,
      async loadMapKit(){
        if (!window.Diagram?.tiles) await window.gh?.load?.('kits/diagram.js').catch(e => this.noteOf(e, 'The Map\'s diagrams are left out'));
        this.mapKit = !!window.Diagram?.tiles;
      },
      // ── The node tip (kits/panel-tip.js) ───────────────────────────────────
      // One panel for every diagram whose marks carry no words: a tap on a
      // mark opens it beside the mark, a second tap, a press outside or
      // Escape closes it, and its one control runs `run`.
      nodeTip: null, _nodeTipWired: false,
      async showNodeTip(el, body){
        if (!window.PanelTip) await window.gh?.load?.('kits/panel-tip.js').catch(e => this.noteOf(e, 'A tapped mark opens no panel'));
        if (!window.PanelTip || !this.$refs.nodeTip) return body.run?.();
        if (!this._nodeTipWired) {
          this._nodeTipWired = true;
          window.PanelTip.wire(this.$refs.nodeTip, { onClose: () => { this.nodeTip = null; }, except: ['[data-node]'], stale: 'geometry' });
        }
        if (this.nodeTip?.key === body.key) return void (this.nodeTip = null);
        const at = t => { const p = window.PanelTip.place(el, t, { width: 288, maxHeight: Math.min(innerHeight * 0.7, 416), align: 'center', gutter: 8, gap: 6 });
          return { w: p.width, x: p.left, y: p.top }; };
        this.nodeTip = { ...body, ...at(null) };
        this.$nextTick(() => { const t = this.$refs.nodeTip; if (t && this.nodeTip && el.isConnected) Object.assign(this.nodeTip, at(t)); });
      },
      // Mark the diagram's marks that share the key of the one at `at`, or none.
      // treeOpener calls it for a tap and a hover; a hover yields to an open tip,
      // or to data-lit-held, which a tab with a panel of its own sets while it is open.
      litMark(box, at){
        const key = at?.closest?.('[data-node]')?.getAttribute('data-node');
        box.querySelectorAll('[data-node]').forEach(n => n.toggleAttribute('data-lit', key != null && n.getAttribute('data-node') === key));
      },
      litHover(box, at){ if (!this.nodeTip && !box.hasAttribute('data-lit-held')) this.litMark(box, at); },
      nodeTipGo(which = 'run'){ const run = this.nodeTip?.[which]; this.nodeTip = null; run?.(); },
      mapTreeTap(e){
        const k = window.Diagram?.keyAt(e);
        if (k) this.setTab(k);
      },
      // Scroll the pane to a row or card of the open tab.
      openerReveal(sel){
        const el = this.$root.querySelector(sel);
        el?.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
      },
      // Bring what a tap changed into view, only when its head is out of view:
      // above the pinned navigation, or low enough that little of it shows.
      // `find` runs once the change is drawn. What fits in half the window
      // moves only as far as it must, so the row tapped stays in view with it.
      tapReveal(find){
        const root = this.$root;   // read now: the control tapped may be gone by then, and with it the way to the root
        this.$nextTick(() => requestAnimationFrame(() => {
          const el = find(root);
          if (!el) return;
          // The pane alone is scrolled: scrollIntoView moves the app's frame too
          // where the pane has no further to go.
          const pane = el.closest(MAP_PANE), nav = pane?.querySelector('[data-map-sticky="nav"]');
          if (!pane) return;
          const box = el.getBoundingClientRect(), view = pane.getBoundingClientRect();
          const edge = this.mapPinned(nav) ? nav.getBoundingClientRect().bottom : view.top;
          if (box.top >= edge - 1 && box.top <= innerHeight * 0.8) return;
          const nearest = box.top > edge && box.height < innerHeight / 2;
          pane.scrollBy?.({ top: nearest ? box.bottom + 12 - view.bottom : box.top - edge - 8, behavior: 'smooth' });
        }));
      },
      iconSvgs: {}, // path -> { src, mask, desc }
      // The hub's marks named, those not read yet, set together so that what
      // draws them is drawn once.
      async loadIconSvgs(paths){
        const gh = this.hubGh(), wanted = [...new Set(paths)].filter(p => !this.iconSvgs[p]);
        if (!wanted.length) return;
        const { got } = await this.readEach(wanted, async p => [p, (await gh.get(p)).text], { what: 'mark' });
        this.iconSvgs = { ...this.iconSvgs, ...Object.fromEntries(got.map(([p, text]) => [p, { src: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(text),
          mask: /currentColor/.test(text), desc: (text.match(/<desc>([^<]*)<\/desc>/) || [])[1] || '' }])) };
      },
      ICON_WORDS,
      FIG_INDENT,
      FIG_DOT,
      // A declaring passage as Markdown for a seeded peek: a CSV row as the
      // file writes it, under its header, rather than as labelled cells (the
      // snag uniform-key-value-card); a manifest entry as JSON; a code
      // literal as code.
      // `key` is a row's first value, or the row's values in order when the
      // first does not identify it: vocabularies.csv is keyed by three
      // columns, so its leading cells are taken until one line matches.
      iconRowAt(text, key){
        const lines = String(text).split('\n'), vals = Array.isArray(key) ? key : [key];
        for (let k = 1; k <= vals.length; k++) {
          const pre = vals.slice(0, k).join(','), hits = [];
          lines.forEach((l, i) => { if (i && (l.startsWith(pre + ',') || (k === 1 && l.startsWith('"' + pre + '",')))) hits.push(i); });
          if (hits.length === 1 || (hits.length && k === vals.length)) {
            const i = hits[0];
            return { line: i + 1, key: vals.slice(0, k).join('+'), passage: '```csv\n' + lines[0] + '\n' + lines[i] + '\n```' };
          }
          if (!hits.length) break;
        }
        return { line: 0, key: vals[0], passage: '' };
      },
      get mapSourceTitle(){ return [...this.subviews, ...this.WITHIN].find(t => t.k === this.mapTab)?.n || 'Map'; },
      // What the app drawer's About tab shows for the address in view
      // (kits/fab-inspect.js, pageAbout, which reads this live): the tab's sentence with
      // its linked phrases, the files it reads, the notes and legends the tab
      // carries, and the longer account.
      get about(){
        const said = this.askPart('tabAbout') || {};
        return {
          title: this.mapSourceTitle,
          subject: { about: this.hub() + ':' + TAB_LEDES + '#' + this.mapTab, label: this.mapSourceTitle },
          selection: said.selection || null,
          lede: this.ledeParts.map(p => p.to
            ? { t: p.t, tip: this.refTip(p.to) || p.to, run: () => this.openRef(p.to) } : { t: p.t }),
          sources: this.mapSources.map(s => ({ ...s,
            href: window.RepoAddress?.github.blob(s.repo, s.ref, s.path) || '',
            open: () => this.openMapSource(s) })),
          notes: [...(said.notes || []), this.leftOutText('')].filter(Boolean), sections: said.sections || [],
          links: [],
          record: { label: 'View description record', run: () => this.openLedeRow() },
        };
      },
      get mapSources(){
        const rows = [];
        const add = (path, role = 'Data', note = '', repo = this.hub(), ref = repo === this.hub() ? useRef() : 'main') => {
          if (!path) return;
          const addr = repo + '@' + ref + ':' + path;
          if (!rows.some(r => r.addr === addr)) rows.push({ path, role, note, repo, ref, addr });
        };
        const config = (includeHub = true) => {
          if (includeHub) add('.web-tools.json', 'Declarations');
          add(window.RepoConfigCache?.CACHE_PATH || 'state/configs.json', 'Estate declarations', 'Private crawl cache', this.registry());
        };
        const sessions = () => add(window.RepoSessionsCache?.CACHE_PATH || 'state/sessions.json', 'Usage', 'Private session observations', this.registry());
        this.askPart('tabSources', { add, config, sessions, rows });
        switch (this.mapTab) {
          case 'lenovo':
            add('.web-tools.json', 'Declaration', 'Its `diagrams` field; requires a token', this.registry(), 'main');
            add('programs/background/gemini-jobs.csv', 'Jobs', 'Requires a token', this.registry(), 'main');
            add('programs/background/gemini-edges.csv', 'Edges', 'Requires a token', this.registry(), 'main');
            add('programs/background/README.md', 'Reference', 'The Background program', this.registry(), 'main');
            add('lib/kits/figure-lanes.js', 'Kit'); add('lib/alpineComponents/diagram-map.js', 'Component'); add('lib/alpineComponents/lenovo-map.js', 'Component'); break;
          case 'processes':
            add('.web-tools.json', 'Declaration', 'Its `diagrams` field; requires a token', this.registry(), 'main');
            add('programs/background/session-diagrams.json', 'Drawings', 'Written by session-diagrams.mjs beside it; requires a token', this.registry(), 'main');
            add('programs/background/process/bills.json', 'Drawings', 'Written by process-diagrams.mjs from budget-drs:session/bill-process.json; requires a token', this.registry(), 'main');
            add('programs/background/process/fiscal-notes.json', 'Drawings', 'Written by process-diagrams.mjs from fn-data:process/note-process.json; requires a token', this.registry(), 'main');
            add('programs/background/session-flow.csv', 'Lanes', 'Requires a token', this.registry(), 'main');
            add('programs/background/session-flow-edges.csv', 'Edges', 'Requires a token', this.registry(), 'main');
            add('programs/background/README.md', 'Reference', 'The Background program', this.registry(), 'main');
            add('lib/kits/diagram-series.js', 'Kit'); add('lib/kits/figure-lanes.js', 'Kit'); add('lib/alpineComponents/diagram-map.js', 'Component'); break;
          case 'connections': case 'links': case 'coverage':
            add('state/connected-web/explore.json', 'Index', 'Requires a token', this.registry(), 'main');
            add('python/connected-web.py', 'Builder'); break;
          case 'records':
            add('sessions/unified/crosswalk.csv', 'Crosswalk', 'Requires a token', this.registry(), 'main');
            add('sessions/unified/README.md', 'Reference', 'The unified session record, session/1', this.registry(), 'main');
            add('lib/kits/crosswalk.js', 'Marks'); add('lib/alpineComponents/records-map.js', 'Component'); break;
          case 'anatomy':
            add('docs/floor-anatomy.csv'); add('lib/alpineComponents/floor-anatomy.js', 'Component'); add('lib/alpineComponents/fab.js', 'Declaration', 'The Traffic tab\'s parts, fields and bindings; each other tab\'s are beside its own code (kits/fab-*.js, floor-*.js)'); add('lib/kits/diagram.js', 'Kit'); break;
          case 'code':
            add('data/code-map/web-tools.json', 'Families and edges'); add('node/build/code-map.mjs', 'Builder');
            add('lib/alpineComponents/code-map.js', 'Component'); add('docs/code-layers.md', 'Reference'); break;
        }
        return rows;
      },
      openMapSource(row){
        return this.openFileDeck([{ path: row.addr, t: row.path }], 0, {
          icon: 'ph-stack', key: 'map-source:' + row.addr, context: row.role,
          label: f => ({ title: row.path, subtitle: row.repo + ' · ' + row.ref })
        });
      },

      // One row per address, so no fallback: the Automation subview IS the
      // harness address and its row carries the Harness sentence.
      tabLedes: null,
      refInfo: {},
      // The lede as runs of text, each phrase its row's `refs` names carrying the
      // path it points at. The sentence stays plain prose in the CSV; the links
      // are data beside it, so the lede's own tests read an unmarked sentence.
      get ledeParts(){
        const row = this.tabLedes?.[this.mapTab];
        if (!row) return [];
        const g = row.gloss || '';
        const refs = window.Csv.list(row.refs || '')
          .map(p => { const i = p.indexOf('='); return { ph: p.slice(0, i), to: p.slice(i + 1) }; })
          .map(r => ({ ...r, at: g.indexOf(r.ph) })).filter(r => r.at >= 0)
          .sort((a, b) => a.at - b.at);
        const parts = [];
        let pos = 0;
        for (const r of refs) {
          if (r.at < pos) continue;
          if (r.at > pos) parts.push({ t: g.slice(pos, r.at) });
          parts.push({ t: r.ph, to: r.to });
          pos = r.at + r.ph.length;
        }
        if (pos < g.length) parts.push({ t: g.slice(pos) });
        return parts;
      },
      // What a linked phrase points at, said by the file's own owner rather than
      // by the lede: a registry's gloss from docs/registries.csv, else a doc's
      // subject from docs/docs.csv. A folder or an unlisted file shows its path.
      refTip(to){ return this.refInfo[to] || ''; },
      async openRef(to){
        const shell = window.__app;
        if (!shell) return;
        await shell.ensureBrowser(this.hub(), useRef());
        if (to.endsWith('/')) shell.openFolder(to.slice(0, -1)); else shell.openFile(to);
      },
      async loadTabLedes(){
        const rows = async path => window.Csv.rows((await this.hubGh().get(path)).text);
        try { this.tabLedes = Object.fromEntries((await rows(TAB_LEDES)).map(r => [r.tab, r])); }
        catch (e) { this.tabLedes = {}; this.noteOf(e, 'The tabs\' descriptions are left out of About', ''); }
        try {
          const [reg, docs] = await Promise.all([rows(PROPS_MANIFEST), rows(DOCS_MANIFEST)]);
          const info = {};
          for (const d of docs) if (d.subject) info[d.path] = d.subject;
          for (const r of reg) if (r.gloss) info[r.path] = r.gloss;
          this.refInfo = info;
        } catch (e) { this.noteOf(e, 'A linked phrase in About shows its path as its tip', ''); }
      },
      // The lede's source, opened at its own row: the Files view with the whole
      // table drawn and this address's row scrolled into view and marked, so the
      // sentence is read among the others.
      async openLedeRow(){
        const shell = window.__app;
        if (!shell) return;
        await shell.ensureBrowser(this.hub(), useRef());
        shell.openFile(TAB_LEDES, { col: 'tab', row: this.mapTab });
      },

      init(){
        window.mountTemplate(this, this.template, () => {
          this.initMapSticky();
        });
        // The kit watches for elements written later, so it may arrive after a
        // tab has drawn.
        if (!window.TitleTip) window.gh?.load?.('kits/title-tip.js').catch(e => this.noteOf(e, 'The Map\'s legends show no tips'));
        this.load();
        this.declareReread();
        window.GH.job(this.jobView() + ': tab ledes', 'arrival', () => this.loadTabLedes());
        if (!this.host && arrivedTab && arrivedTab !== this.mapTab && this.drawsTab(arrivedTab) && !DOCS_KEYS.includes(arrivedTab)) this.mapTab = arrivedTab;
        // A deep-linked tab has to fetch its own manifest: load() covers the
        // set, and non-default sections were fetched by the click handler that
        // no longer runs when the URL picked the tab instead.
        this.loadTab(this.mapTab);
        // Both say the config cache a loader shared may be out of date: the
        // reader changed, or the shell has just rewritten the file.
        this.$watch(() => window.__app && window.__app._authState, (s) => {
          this.eachPart(part => part.readerChanged?.());
          if (s === 'auth') this.load();
          this.rereadDeclarations();
        });
        this._dataRefresh = () => this.rereadDeclarations();
        document.addEventListener('web-tools:configs-refreshed', this._dataRefresh);
        this._stripFit = () => { for (const [root, floor] of fits) this.paneFit(root, floor); };
        window.addEventListener('resize', this._stripFit);
        // Back and forward: the shell rewrites its mapTab from the URL, and the
        // render follows. One-way, since setTab already pushed the other way.
        // In the Context view the shell's docsTab is the address instead.
        this.$watch(() => this.host === 'docs' ? window.__app?.docsTab : window.__app?.mapTab, (t) => {
          this.declareReread();
          if (this.host && !DOCS_KEYS.includes(t)) return;
          if (t && t !== this.mapTab) { this.leaveTab(); const fromOverview = this.markMapScroll(); this.mapTab = t; this.loadTab(t); this.resetMapScroll(fromOverview); }
        });
        // An address opened this tab again, or another whose part is already on
        // the page: the part goes to what it names. A part that mounts now reads
        // the address itself. After the tick, so mapTab has followed too.
        this.$watch(() => window.__app?.mapAsked, asked => this.$nextTick(() => this.askPart('addressed', asked || {})));
      },

      _dataRefresh: null, _stripFit: null, _fitSeen: null, _fitFrame: 0, _mapStickyCleanup: null,
      destroy(){
        this._mapStickyCleanup?.();
        document.removeEventListener('web-tools:configs-refreshed', this._dataRefresh);
        window.removeEventListener('resize', this._stripFit);
        this._fitSeen?.disconnect();
        cancelAnimationFrame(this._fitFrame);
        for (const s of strips.values()) s.destroy();
        for (const t of tips.values()) t.wire?.detach();
        window.ViewDeclarations?.forget(this.host || 'map', REREAD);
        this._workRun++;
      },
      // The re-read for Ctrl or Cmd+R and the FAB's Refresh section
      // (kits/view-declarations.js): the component mounted again on the same
      // tab and address, with every GitHub read of the next few seconds a fresh
      // one, since a tab keeps what it has read. The Context view declares a
      // re-read of its document list, so a section's is declared only while a
      // section is open.
      declareReread(){
        const V = window.ViewDeclarations, id = this.host || 'map';
        if (this.host && !DOCS_KEYS.includes(window.__app?.docsTab)) return V?.forget(id, REREAD);
        V?.declare(id, { refresh: [{ label: REREAD, kind: 're-read', default: true, remounts: true, run: () => this.reread() }] });
      },
      reread(){
        const el = this.$root;
        window.GH?.freshFor?.(8000);
        Alpine.destroyTree(el);
        // Alpine would start what the old page left here before init() replaces it.
        el.replaceChildren();
        Alpine.initTree(el);
      },

      // Measure the pinned navigation so the group heading holds just below
      // it, without adding a nested scroller. A wrapping strip or a late
      // subview row can change its height. It counts only while it is pinned,
      // so a desktop pane measures zero.
      initMapSticky(){
        this._mapStickyCleanup?.();
        const root = this.$el.querySelector('[data-map-layout]');
        const pane = this.$el.closest(MAP_PANE);
        if (!root || !window.ResizeObserver) return;
        let frame = 0;
        const observed = new Set();
        const set = (name, px) => { if (root.style.getPropertyValue(name) !== px + 'px') root.style.setProperty(name, px + 'px'); };
        const measure = () => {
          frame = 0;
          const nodes = [...root.querySelectorAll('[data-map-sticky]')];
          for (const el of observed) if (!nodes.includes(el)) { resize.unobserve(el); observed.delete(el); }
          for (const el of nodes) if (!observed.has(el)) { resize.observe(el); observed.add(el); }
          const nav = nodes.find(n => n.dataset.mapSticky === 'nav' && n.getClientRects().length);
          const total = this.mapPinned(nav) ? Math.ceil(nav.getBoundingClientRect().height) : 0;
          set('--map-stack-h', total);
          const groups = nodes.filter(n => n.dataset.mapSticky === 'group' && n.getClientRects().length);
          const groupH = Math.max(0, ...groups.map(n => n.getBoundingClientRect().height));
          // A jump lands below the stack and the group heading held under it.
          if (pane) pane.style.scrollPaddingTop = total ? Math.ceil(total + groupH + 8) + 'px' : '';
        };
        const schedule = () => { if (!frame) frame = requestAnimationFrame(measure); };
        const resize = new ResizeObserver(schedule);
        const changes = new MutationObserver(schedule);
        changes.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['style'] });
        window.addEventListener('resize', schedule);
        schedule();
        this._mapStickyCleanup = () => {
          cancelAnimationFrame(frame);
          resize.disconnect(); changes.disconnect();
          window.removeEventListener('resize', schedule);
          if (pane) pane.style.scrollPaddingTop = '';
        };
      },
      // Pinned below lg only (mapStick's max-lg: classes). The measure and the
      // scroll reset both ask this, so neither restates the breakpoint.
      mapPinned(el){ return !!el && getComputedStyle(el).position === 'sticky'; },

      // A new list opens at its top where the stack is pinned, since the stack
      // would otherwise hide where it begins. Desktop keeps its scroll, with
      // one exception each way for the Overview: an address opened from it
      // starts at its top at every width, since its row was tapped however far
      // down the list the reader had got, and a return to it lands where the
      // reader left it (html-style rule 5: a detail view that replaces a long
      // list saves and restores the list's scroll).
      markMapScroll(){
        const pane = this.$el.closest(MAP_PANE);
        if (this.mapTab !== 'overview' || !pane) return false;
        this._overviewTop = pane.scrollTop;
        return true;
      },
      resetMapScroll(fromOverview = false){
        this.$nextTick(() => {
          const pane = this.$el.closest(MAP_PANE);
          if (!pane) return;
          if (this.mapTab === 'overview' && this._overviewTop != null) pane.scrollTop = this._overviewTop;
          else if (fromOverview || this.mapPinned(pane.querySelector('[data-map-sticky="nav"]'))) pane.scrollTop = 0;
        });
      },

      // A tab tap: render it, fetch what it needs, and stamp the URL.
      setTab(tab){
        if (tab === this.mapTab) return;
        if (directoryTab(tab)) return window.__app.goMap(tab);
        // The documents inventory is the Context view's Documents list, and
        // MAP_STRIP.DOCS its sections; from inside it, any other tab is the Map's.
        if (tab === 'docs') return window.__app?.goDocs?.('documents');
        // The Code tab is the Code view's alias.
        if (tab === 'code') return window.__app?.goCode?.();
        if (DOCS_KEYS.includes(tab) && this.host !== 'docs') return window.__app?.goDocs?.(tab);
        if (this.host === 'docs' && !DOCS_KEYS.includes(tab)) return window.__app?.goMap?.(tab);
        this.leaveTab();
        const fromOverview = this.markMapScroll();
        this.mapTab = tab;
        this.loadTab(tab, 'tap');
        this.resetMapScroll(fromOverview);
        if (this.host === 'docs') window.__app?.goDocs?.(tab);
        else window.__app?.goMapTab?.(tab);
      },
      // Each tab's reads, on its first opening and on the next one after a
      // failure, as a job. A tab that holds its data reads nothing, so it may be
      // called on every arrival, whatever route brought the reader.
      loadTab(tab, cause = 'arrival'){
        if (opened.has(tab)) return this.tabLoads(tab);
        opened.add(tab);
        if (this.leftOut[tab]) this.leftOut = { ...this.leftOut, [tab]: [] };
        return window.GH.job(this.jobView() + ': ' + tab + ' tab', cause, () => this.tabLoads(tab));
      },
      // ── The parts (MAP_PARTS) ────────────────────────────────────────────
      // partSeated asks for a part's component, partMounted says it has
      // answered, and partFailed holds why a file did not load.
      partSeated: {}, partMounted: {}, partFailed: {},
      // The part's component, loaded and mounted on the first ask and kept. An
      // ask after a file failed to load tries it again.
      openPart(key){
        if (!opening.has(key)) opening.set(key, (async () => {
          this.partFailed[key] = '';
          if (!window.__mapParts?.[key]) await window.gh.load(MAP_PARTS[key].file, { retry: true });
          const mounted = new Promise(done => seated.set(key, done));
          this.partSeated[key] = true;
          return mounted;
        })().catch(e => { opening.delete(key); this.partFailed[key] = window.GH.why(e); throw e; }));
        return opening.get(key);
      },
      // The part's seat calls this once its component is up.
      partOpened(key, part){
        parts.set(key, part);
        this.partMounted[key] = true;
        seated.get(key)?.({ part });
      },
      eachPart(fn){ for (const part of parts.values()) fn(part); },
      // The open tab's part asked for one of its answers, once it is mounted.
      askPart(name, ...args){
        const key = PART_OF[this.mapTab];
        return key && this.partMounted[key] ? parts.get(key)[name]?.(...args) : undefined;
      },
      // Leaving a tab closes what floats over it.
      leaveTab(){
        arrivedTab = null;
        this.eachPart(part => part.tabLeft?.());
      },
      // The estate's declarations may be out of date: the reader changed, or
      // the shell has just rewritten the file they are cached in.
      rereadDeclarations(){
        this.refreshWorkDeclarations();
        this.eachPart(part => part.declarationsChanged?.());
      },
      // What the pane says while the open tab's part is not there yet.
      get partWait(){
        const key = PART_OF[this.mapTab];
        if (!key || this.partMounted[key]) return '';
        return this.partFailed[key] ? 'This tab could not be loaded: ' + this.partFailed[key] : 'Loading…';
      },
      get partBroken(){ return !!this.partWait && !!this.partFailed[PART_OF[this.mapTab]]; },
      // What a tab reads, as one promise, so the job loadTab runs it in
      // awaits every read and claims its calls. A tab the frame draws mounts a
      // component of its own, which does its own reading.
      async tabLoads(tab){
        const key = PART_OF[tab];
        // partFailed holds the reason, which partWait shows.
        const up = key && await this.openPart(key).catch(() => void opened.delete(tab));
        return up?.part.tabReads(tab);
      },

      // ── What the Map gives a tab ─────────────────────────────────────────
      // A part calls these through `this`, so each reads and writes the part's
      // own members.
      //
      // GitHub, at the hub and the version the page reads its data at.
      hubGh(){ return new window.GH({ token: window.TOKEN, repo: this.hub(), ref: useRef() }); },
      // A caught failure, kept where the Traffic page lists them and said on the
      // tab: `why` says what the page goes without. Under the tab '' it is the
      // Map's own, which About says, and Overview. `member` is as saidOrLeftOut has
      // it, and a read that can be asked again names one.
      noteOf(e, why, tab = this.mapTab, member = ''){
        window.__note?.(e, { where: 'Map: ' + this.mapTab, why });
        if (member) this.saidOrLeftOut(member, tab, why, window.GH.why(e));
        else this.goesWithout(tab, why, window.GH.why(e));
      },
      leftOut: {},
      goesWithout(tab, why, error, member = ''){
        const had = this.leftOut[tab] || [];
        if (!had.some(x => x.why === why)) this.leftOut = { ...this.leftOut, [tab]: [...had, { why, error, member }] };
      },
      // The read behind a member is asked again, so what it left out is no longer so.
      asksAgain(member){
        for (const [tab, left] of Object.entries(this.leftOut))
          if (left.some(x => x.member === member)) this.leftOut = { ...this.leftOut, [tab]: left.filter(x => x.member !== member) };
      },
      leftOutText(tab){
        const left = this.leftOut[tab] || [], more = left.length - 3;
        return left.length ? left.slice(0, 3).map(x => x.why).join('; ') + (more > 0 ? '; and ' + more + ' more' : '') + ': ' + [...new Set(left.map(x => x.error))].join('; ') : '';
      },
      get tabLeftOut(){ return [this.leftOutText(this.mapTab), this.mapTab === 'overview' && this.leftOutText('')].filter(Boolean).join(' '); },
      // A failure a member holds: said above the tab unless the tab shows that
      // member itself.
      saidOrLeftOut(member, tab, why, error){
        this.$nextTick(() => {
          const shown = member && [...document.querySelectorAll('[data-pane="map"] [x-text*="' + member + '"], [data-map-part] [x-text*="' + member + '"]')].some(p => !p.parentElement.closest('[style*="display: none"]'));
          if (!tab || !shown) this.goesWithout(tab, why, error, member);
        });
      },
      // Several reads a tab can draw without: GH.readEach, each failure said.
      // `member` is one that names them, for a tab that shows it.
      async readEach(ids, read, { what = 'file', id = String, member = '' } = {}){
        const tab = this.mapTab, r = await window.GH.readEach(ids, read, { where: 'Map: ' + tab, what, id });
        for (const u of r.unread) this.saidOrLeftOut(member, tab, 'The ' + what + ' ' + u.id + ' is left out', u.error);
        return r;
      },
      // One read, kept in the member `into`. It does nothing once the member is
      // filled, and joins a read under way. `<stem>Loading` and `<stem>Err` are
      // the two members the tab draws; a failure is shown and noted, and the
      // next opening of the tab reads again, as a job.
      //   readOnce('kitsReg', 'kits', 'Kits registry', async gh => rows)
      readOnce(into, stem, what, read, tab = this.mapTab){
        if (this[into]) return Promise.resolve();
        if (reading.has(into)) return reading.get(into).done;
        const own = {}, now = () => reading.get(into) === own;
        reading.set(into, own);
        return own.done = (async () => {
          this[stem + 'Loading'] = true;
          this[stem + 'Err'] = '';
          this.asksAgain(stem + 'Err');
          try {
            const got = await read(this.hubGh(), now);
            if (now()) this[into] = got;
          } catch (e) {
            if (now()) this[stem + 'Err'] = what + ' load failed: ' + window.GH.why(e);
            opened.delete(this.mapTab);
            window.__note?.(e, { where: 'Map: ' + this.mapTab, why: what + ' did not load' });
            this.saidOrLeftOut(stem + 'Err', tab, what + ' did not load', window.GH.why(e));
          } finally { if (now()) { this[stem + 'Loading'] = false; reading.delete(into); } }
        })();
      },
      // Committed files of the hub, read at once and handed to the peek: their
      // text, or the rows of each as a CSV.
      hubTexts(paths, gh = this.hubGh()){
        return Promise.all(paths.map(async p => { const { text } = await gh.get(p); window.SourcePeek?.seed(this.peek(p), text); return text; }));
      },
      async hubRows(...paths){ return (await this.hubTexts(paths)).map(window.Csv.rows); },
      // Forget what readOnce kept, and drop an answer still on its way.
      readAgain(into, stem){ reading.delete(into); this[stem + 'Loading'] = false; this[into] = null; },
      // Public rows describe supported roles. Only an authorized reader can
      // replace a role by key or add a deployment-specific row. Never seed
      // these answers in the public source cache or pass a token to hubGh.
      deploymentSource(add, path){
        if (this.hasToken()) add('data/design/' + path.split('/').pop(), 'Deployment', 'Private registry', this.registry(), window.MapUi.ctxPrivRef());
      },
      async deploymentRows(tables, fallback){
        if (!this.hasToken()) return tables.map(([, , rows]) => rows);
        const gh = new window.GH({ token: window.TOKEN, repo: this.registry(), ref: window.MapUi.ctxPrivRef() });
        // A partial join can make a writer appear to have a different
        // credential or destination. Fall back as a group if any read fails.
        try {
          return await Promise.all(tables.map(async ([path, key, rows]) => {
            const file = 'data/design/' + path.split('/').pop();
            const { text } = await gh.get(file);
            const overlay = window.Csv.rows(text);
            if (!overlay.length) throw new Error('Empty deployment table ' + file);
            const ids = new Set();
            const merged = new Map(rows.map(row => [row[key], row]));
            for (const row of overlay) {
              if (!row[key] || ids.has(row[key])) throw new Error('Missing or repeated key in ' + file);
              ids.add(row[key]);
              merged.set(row[key], row);
            }
            return [...merged.values()];
          }));
        } catch (e) {
          fallback?.();
          this.noteOf(e, 'Private deployment unavailable. Showing public definitions only.');
          return tables.map(([, , rows]) => rows);
        }
      },
      // The same for a subject the reader picks: `key` names it, the member
      // carries it as `_key`, and each subject read is kept while the page is
      // open. The newest pick wins: an answer for an earlier one is dropped.
      async readPick(into, stem, what, key, read){
        const run = (runs.get(into) || 0) + 1, now = () => runs.get(into) === run, tab = this.mapTab;
        runs.set(into, run);
        this[stem + 'Err'] = '';
        this.asksAgain(stem + 'Err');
        this[stem + 'Loading'] = this[into]?._key !== key;
        if (!this[stem + 'Loading']) return;
        try {
          const got = await window.GH.once(picks, into + ' ' + key, async () => Object.assign(await read(), { _key: key }));
          if (now()) this[into] = got;
        } catch (e) {
          const why = what + ' did not load';
          if (!now()) return void window.__note?.(e, { where: 'Map: ' + tab, why });
          this[stem + 'Err'] = what + ' load failed: ' + window.GH.why(e);
          this.noteOf(e, why, tab, stem + 'Err');
        } finally { if (now()) this[stem + 'Loading'] = false; }
      },
      // What a tap reads, as a job named for it.
      tapJob(what, read){ return window.GH.job(this.jobView() + ': ' + what, 'tap', read); },
      // The repositories whose .web-tools.json gives a path under `key`, the
      // hub first, from the crawl of every manifest; none without a token.
      async reposDeclaring(key){
        const cache = await readConfigsCache(this.registry(), window.TOKEN);
        return Object.entries(cache?.repos || {}).filter(([, e]) => typeof e?.config?.[key] === 'string' && e.config[key].trim())
          .map(([repo, e]) => ({ repo, short: repo.split('/').pop(), path: e.config[key].trim() }))
          .sort((a, b) => (b.repo === this.hub()) - (a.repo === this.hub()) || a.short.localeCompare(b.short));
      },
      // The same for a list of names, as [{ repo, short, rows }]: `listOf`
      // takes it from a repository's entry, a name alone standing for { name }.
      // The hub's own are left out, since its registry lists them.
      async estateDeclares(listOf, row){
        const cache = await readConfigsCache(this.registry(), window.TOKEN);
        return Object.entries(cache?.repos || {}).filter(([repo, e]) => repo !== this.hub() && Array.isArray(listOf(e))).map(([repo, e]) => ({
          repo, short: repo.split('/').pop(),
          rows: listOf(e).map(x => typeof x === 'string' ? { name: x } : x).filter(x => x?.name).map(x => row({ ...x, name: String(x.name) }, repo))
            .sort((a, b) => a.name.localeCompare(b.name)),
        })).filter(g => g.rows.length).sort((a, b) => a.short.localeCompare(b.short));
      },
      // A list beside a strip of cards, one a row (kits/linked-swiper.js), and
      // the same cards full screen. The strip's root holds an element with
      // data-part="list", whose rows carry data-row, and one with
      // data-part="detail". The root's x-effect calls this each time the rows
      // may have changed; the first call builds the strip, and it takes the
      // height the pane has left (paneFit), now and as the window changes.
      //   sel              the member that holds the picked row's id
      //   rows(), id(row)  the rows in list order; a row's id, row.id without it
      //   name(row)        { code, title } for the head row
      //   card(row, el, full)   the card's HTML, or el filled; `full` in the deck
      //   drawn(el, full)  after a card is drawn; decked(), after the deck opens or closes
      //   picked(id, via)  after a pick, for the address
      //   deck             { title, icon } for the cards full screen, or a function
      //                    that opens them its own way; none, and there is no door
      //   later            true while the rows are up and their order is still to come:
      //                    a tap is kept and nothing is built
      //   noun, splitter, listMax, head, floor   as kits/linked-swiper.js has them;
      //                    `splitter` is dragSplitter, `floor` the least height
      //   upTo             for a long list, the member that holds how many rows are
      //                    drawn: the tab sets the number to start with and draws
      //                    rows().slice(0, it), so rows() keeps every count, key and
      //                    card. The strip adds as many again once the list is
      //                    scrolled to within its own height of the last one drawn,
      //                    draws as far as a row that is picked, and starts over
      //                    when rows() gives another list. A browser that cannot
      //                    say what is in view gets every row.
      async strip(root, o){
        const id = o.id || (r => r.id), rows = o.rows, find = x => rows().find(r => id(r) === x), at = x => rows().findIndex(r => id(r) === x);
        if (!root || !rows().length) return;
        // The rows are up before the kits that hear a tap on them, so one made meanwhile waits here.
        if (!strips.has(root) && !early.has(root)) {
          early.set(root, '');
          root.addEventListener('click', e => {
            const row = !strips.has(root) && !e.target.closest('a, button') && e.target.closest('[data-part="list"] [data-row]');
            if (row) early.set(root, row.dataset.row);
          });
        }
        if (o.later) return;
        await new Promise(requestAnimationFrame);
        if (!root.getClientRects().length || !rows().length) return;
        if (!find(this[o.sel])) this[o.sel] = id(rows()[0]);
        this.fitOnResize(root, o.floor || 320);
        const detail = root.querySelector('[data-part="detail"]');
        try {
          if (!window.linkedSwiper) for (const k of ['kits/swipe-deck.js', 'kits/drag-splitter.js', 'kits/linked-swiper.js']) await window.gh.load(k);
        } catch (e) {
          detail.textContent = 'The cards could not be drawn: ' + window.GH.why(e);
          return this.noteOf(e, 'A list\'s cards are left out');
        }
        const had = strips.get(root), list = root.querySelector('[data-part="list"]');
        const step = had ? had.step : window.IntersectionObserver ? this[o.upTo] : Infinity;
        // Draws row i and the one after it, which an arrow key goes to next.
        const reach = i => {
          if (!o.upTo || i + 1 < this[o.upTo]) return null;
          this[o.upTo] = i + step;
          return this.$nextTick();
        };
        if (o.upTo && had?.rows !== rows()) this[o.upTo] = step;
        const far = reach(at(this[o.sel])), mark = () => window.linkedSwiper.mark(list, 'row', this[o.sel]);
        if (had) { had.rows = rows(); await far; had.mount(); had.watch?.(); return had; }
        let deck = null;
        const draw = (r, el, full) => { const html = o.card(r, el, full); if (typeof html === 'string') el.innerHTML = html; };
        const open = typeof o.deck === 'function' ? o.deck : () => {
          const list = rows();
          deck = window.swipeDeck.open({ ...o.deck, count: list.length, start: Math.max(0, at(this[o.sel])),
            index: i => ({ title: o.name(list[i]).title }),
            render: (i, el) => { draw(list[i], el, true); o.drawn?.(el, true); },
            onSlide: i => swiper.pick(id(list[i]), 'deck'), onClose: () => { deck = null; o.decked?.(); } });
          o.decked?.();
        };
        const swiper = window.linkedSwiper.attach({
          root, detail, list, key: 'row',
          noun: o.noun, dragSplitter: o.splitter, listMax: o.listMax, head: o.head,
          ids: () => rows().map(id), sel: () => this[o.sel],
          name: x => find(x) ? o.name(find(x)) : {},
          body: (x, el) => { if (find(x)) draw(find(x), el, false); }, drawn: el => o.drawn?.(el, false),
          onPick: (x, via) => {
            this[o.sel] = x;
            reach(at(x))?.then(mark);
            o.picked?.(x, via);
            if (deck && via !== 'deck') deck.deck.go(at(x), 'instant');
          },
          deck: o.deck && open,
        });
        swiper.closeDeck = () => deck?.close();
        far?.then(mark);
        Object.assign(swiper, { rows: rows(), step });
        if (o.upTo && window.IntersectionObserver) {
          const end = list.appendChild(document.createElement('div'));
          const near = new IntersectionObserver(seen => {
            if (seen.at(-1).isIntersecting && this[o.upTo] < rows().length) reach(this[o.upTo]).then(swiper.watch);
          }, { root: list, rootMargin: '100% 0px' });
          // Afresh after each step, since an end that is still near is not reported again.
          swiper.watch = () => { near.disconnect(); near.observe(end); };
          swiper.watch();
        }
        strips.set(root, swiper);
        if (rows().some(r => String(id(r)) === early.get(root))) swiper.pick(early.get(root), 'list');
        return swiper;
      },
      stripAt(root){ return strips.get(root) || null; },
      // A deck of a tab's own (kits/swipe-deck.js), one at a time under a
      // `name`: opening one closes the one before it, and onClose runs only
      // for the deck still open. A file is read in openFileDeck instead.
      async openDeck(name, o){
        try { if (!window.swipeDeck) await window.gh.load('kits/swipe-deck.js', { retry: true }); }
        catch (e) {
          Alpine.store('toast')?.('warning', 'The cards did not open: ' + window.GH.why(e), 'alert-error', 4000);
          return this.noteOf(e, 'The full screen cards did not open');
        }
        // Taken down in place, since close() goes Back in the history, which
        // would arrive after the new deck and close that one.
        const before = decks.get(name);
        decks.delete(name);
        before?.drop();
        const own = window.swipeDeck.open({ ...o, replace: !!before, onClose: () => { if (decks.get(name) === own) { decks.delete(name); o.onClose?.(); } } });
        decks.set(name, own);
        return own;
      },
      deckAt(name){ return decks.get(name) || null; },
      // One panel of a tab, placed and closed by kits/panel-tip.js. The part
      // keeps two members, `<name>`, what the open panel shows and null while it
      // is shut, and `<name>Position`, its style; and it says the rest in TIPS:
      //   TIPS: { iconTip: { ref, tabs, except, label, width, cap, align, same, closed } }
      //     ref        the panel's x-ref           tabs   the tabs it may open on
      //     except     the selector of what opens it, never a press outside
      //     width, cap(vh)   the panel's width, and its greatest height
      //     same(open, state)   does the open panel show this already
      //     opened(part, tip), closed(part, tip)   after it opens, or shuts
      // MapUi.tipOn writes the trigger's attributes and MapUi.tipPanel the
      // panel's. The pointer opens a panel after 140 ms and closes it 220 ms
      // after it leaves; a press pins it, with `pinned` in the member, and then
      // only a press outside, Escape, a scroll or a second press closes it.
      TIPS: {},
      tipState(name){ if (!tips.has(name)) tips.set(name, { run: 0, timer: 0, wire: null, anchor: null, returning: false }); return tips.get(name); },
      async tipShow(name, state, anchor, pinned = true){
        const s = this.tipState(name), t = this.TIPS[name], run = ++s.run;
        clearTimeout(s.timer);
        if (!window.PanelTip) await window.gh?.load?.('kits/panel-tip.js').catch(e => this.noteOf(e, 'A panel opens where it stands in the page'));
        const panel = this.$refs[t.ref];
        if (run !== s.run || !panel || !anchor?.isConnected || !t.tabs.includes(this.mapTab)) return;
        s.wire ||= window.PanelTip?.wire(panel, { onClose: () => this.tipClose(name), except: [t.except], label: t.label,
          stale: () => this[name]?.pinned ? 'geometry' : true });
        s.anchor = anchor;
        const vh = document.documentElement.clientHeight;
        const place = el => { this[name + 'Position'] = window.PanelTip?.place(anchor, el, { width: t.width, maxHeight: Math.min(vh - 24, t.cap(vh)),
          align: t.align?.(state), gutter: 12, edge: 12, gap: 6 }).style || ''; };
        // Named before it shows, so a scroll elsewhere as it opens leaves it open.
        place(panel);
        this[name] = { ...state, pinned };
        t.opened?.(this, this[name]);
        this.$nextTick(() => {
          if (run !== s.run || !this[name]) return;
          panel.scrollTop = 0;
          place(panel);
          // Focus once the panel stands where it will stay.
          if (pinned) requestAnimationFrame(() => panel.focus({ preventScroll: true }));
        });
      },
      tipToggle(name, state, anchor){
        const open = this[name];
        return open?.pinned && this.TIPS[name].same(open, state) ? this.tipClose(name, true) : this.tipShow(name, state, anchor);
      },
      tipHover(name, state, anchor, focus = false){
        const s = this.tipState(name);
        if (s.returning || this[name]?.pinned) return;
        if (!focus && !matchMedia('(hover: hover) and (pointer: fine)').matches) return;
        clearTimeout(s.timer);
        s.timer = setTimeout(() => this.tipShow(name, state, anchor, false), 140);
      },
      tipAnchor(name){ return this.tipState(name).anchor; },
      tipStay(name){ clearTimeout(this.tipState(name).timer); },
      tipLeave(name){
        const s = this.tipState(name);
        clearTimeout(s.timer);
        // A hover whose kit is still loading opens nothing.
        if (!this[name]) s.run++;
        else if (!this[name].pinned) s.timer = setTimeout(() => this.tipClose(name), 220);
      },
      tipClose(name, focus = false){
        const s = this.tipState(name), tip = this[name];
        clearTimeout(s.timer);
        s.run++;
        if (!tip) return;
        this[name] = null;
        this.TIPS[name].closed?.(this, tip);
        if (!focus || !s.anchor?.isConnected) return;
        s.returning = true;
        s.anchor.focus({ preventScroll: true });
        s.returning = false;
      },

      hub(){ return window.PortableAlign?.HUB || 'mehrlander/web-tools'; },
      // Registry reads pin ref 'main': it is live shared state written on main.
      registry(){ return window.__app?.REGISTRY_REPO || 'mehrlander/web-tools-private'; },
      // A repository's short name, as several tables write it, with its owner.
      wholeRepo(name){ return name.includes('/') ? name : this.hub().split('/')[0] + '/' + name; },
      hasToken(){ return !!window.__app?.hasToken?.(); },
      // A hub link follows the ref the manifests were READ at, for the same
      // reason loadManifest does: under ?use= a jump-over pinned to main opens a
      // different file than the one on screen.
      hubUrl(path){ return window.RepoAddress.github.blob(this.hub(), useRef(), path); },
      // The peek address for a hub file, and for a route's renderer in whatever
      // repo it lives (lib/kits/source-peek.js reads it off data-peek). Exact files
      // only: a `dir` item and every repo-level link stay peekless, which is
      // what keeps the glyph's two meanings apart.
      peek(path){ return path ? (window.SourcePeek?.addr(this.hub(), useRef(), path) || null) : null; },

      load(cause = 'arrival'){
        return window.GH.job(this.jobView() + ': manifests', cause, () => this.loads());
      },
      // The view a job is named for: this component draws the Map and, as
      // host 'docs', the Context view's sections.
      jobView(){ return this.host === 'docs' ? 'Context' : 'Map'; },
      // What the view reads on arrival and when a token lands, as one promise,
      // so the job load runs it in claims every call.
      loads(){
        this.authed = this.hasToken();
        const P = [];
        if (!this.manifest) P.push(this.loadManifest());
        // A Skills or Context tab opened before the token landed renders its
        // registry, and picks its usage column up here.
        if (this.skillsReg) P.push(this.loadDocReads());
        // What a part reads only once a token is there: auth resolves after boot.
        this.eachPart(part => P.push(part.tokenReads?.()));
        return Promise.all(P);
      },

      // ── The set ──────────────────────────────────────────────────────────
      // docs/portable.csv says which files travel and how a consumer takes
      // each one, and leaves a file's description to the registry that owns
      // it. The harness and agent registries give the roles joined in setRole.
      loadManifest(){
        return this.readOnce('manifest', 'set', 'Manifest', async gh => {
          const roles = async (path, keep = () => true) => {
            try { return Object.fromEntries(window.Csv.rows((await gh.get(path)).text).filter(keep).map(r => [r.path, r.role])); }
            catch (e) { this.noteOf(e, 'The roles from ' + path + ' are left out', ''); return {}; }
          };
          const [set, harness, agents] = await Promise.all([gh.get(SET_MANIFEST), roles(TOOLS_MANIFEST), roles(AGENTS_MANIFEST, a => a.kind === 'definition')]);
          // A peek at the file shows these bytes, rather than reading them again.
          window.SourcePeek?.seed(this.peek(SET_MANIFEST), set.text);
          this.harnessRoles = harness;
          this.agentRoles = agents;
          return { items: window.Csv.rows(set.text) };
        }, '');
      },
      // A row's own role where it has one, the owning registry's where it does
      // not. Blank on both means neither gives one, or a read that was noted.
      setRole(it){ return it.role || this.harnessRoles?.[it.path] || this.agentRoles?.[it.path] || ''; },
      async openHubFile(path){
        if (!window.__app || !path) return;
        const source = this.deckSource(path);
        await window.__app.ensureBrowser(source.repo, source.ref);
        await window.__app.openFile(source.path);
      },
      agoOf(iso){ return window.GH?.ago?.(iso) || ''; },
      // The FAB tab's groups: the part of the FAB a signal changes, and the
      // signals fab.js does not draw yet, last.
      FAB_PARTS: [{ k: 'tint', n: 'Colour' }, { k: 'glyph', n: 'Glyph' }, { k: 'badge', n: 'Badge' }, { k: 'planned', n: 'Planned' }],
      // The mark is kits/land.js's, as in every view that lands a reader on a
      // passage; the caller gives the element.
      markLead(el){
        window.Land?.clear(el.closest('[data-deck-content]'));
        if (!window.Land) return el.scrollIntoView({ block: 'center' });
        window.Land.mark(el);
      },

      // The slide's box, once its three async steps have finished. Polled
      // rather than awaited directly, because the deck decides when it calls
      // render() and the first call can land after open() returns.
      async slideBox(path, ms = 4000, token = this._deckToken){
        for (let waited = 0; waited <= ms; waited += 50) {
          const ready = this._slideReady?.get(path);
          if (ready?.token === token) return ready.promise;
          await new Promise(r => setTimeout(r, 50));
        }
        return null;
      },

      // Projects and research use the declarations the repository already owns.
      // The hub is read at the selected revision; the cache never replaces it.
      workSources: null,
      workLoading: false,
      workError: '',
      _workRun: 0, _workRead: null,
      _workAuthed: false,
      // A sign-in or a refreshed config cache drops what was read, and a load
      // that anything had asked for reads again, whichever tab asked (the Icons
      // tab reads these too): a load in flight lands nothing once the run moves.
      refreshWorkDeclarations(){
        const asked = this.workLoading || !!this.workSources;
        this._workRun++;
        this.workSources = null;
        this.workLoading = false;
        this.workError = '';
        if (asked) return this.loadWorkDeclarations();
      },
      async loadWorkDeclarations(force = false){
        const authed = this.hasToken();
        if (!force && this._workAuthed === authed && (this.workLoading || (this.workSources && !this.workError))) return this._workRead;
        const run = ++this._workRun;
        this._workAuthed = authed;
        return this._workRead = this.readDeclarations(run, authed, force);
      },
      async readDeclarations(run, authed, force){
        const tab = this.mapTab;
        this.workLoading = true;
        this.workError = '';
        this.asksAgain('workError');
        try {
          if (!window.WorkDeclarations) await window.gh.load('kits/work-declarations.js');
          const { sources, errors } = await window.WorkDeclarations.readSources({ hub: this.hub(), hubRef: useRef(),
            registry: this.registry(), token: window.TOKEN, authed, force, selRef });
          if (run !== this._workRun) return;
          this.workSources = sources;
          this.workError = errors.join(' ');
          if (errors.length) this.saidOrLeftOut('workError', tab, 'Some declarations are left out', this.workError);
        } catch (e) {
          if (run === this._workRun) this.workError = 'The declarations were not read: ' + window.GH.why(e);
          this.noteOf(e, 'The estate\'s declarations are left out', tab, 'workError');
        } finally { if (run === this._workRun) this.workLoading = false; }
      },
      workPath(path){ return window.WorkDeclarations.workPath(path); },
      workProjects(s){ return window.WorkDeclarations.projects(s); },
      // The declaring repositories the Map lists: every source but those the
      // registry's hidden list names. The shell resolves that list for the
      // sidebar, so a hide applies here when it applies there.
      get shownWorkSources(){
        const hidden = window.__app?.estateHidden || [];
        return (this.workSources || []).filter(s => !hidden.includes(s.repo));
      },
      get researchAccounts(){ return window.WorkDeclarations?.research(this.shownWorkSources) || []; },
      // A repository's drawn mark, which the shell reads from the hub
      // (repoMarkSrc), painted as a mask in the text colour; '' draws the glyph.
      repoMark(repo){ return window.__app?.repoMarkSrc?.(repo) || ''; },
      // A page of the hub opened as an app view of this app, so the launcher's
      // layer strip and takes reach it: a kit's demo, a skill's.
      hubAppHref(path, label){
        const p = new URLSearchParams({ view: 'app', appRepo: this.hub(), appPath: path, appLabel: label });
        if (useRef() !== 'main') p.set('appRef', useRef());
        return '?' + p;
      },
      openProgram(p, tab){ window.__app?.goProgram?.(p.name, tab); },
      // From the app's own address when this page is the app; from APP_HOME
      // when it is shown inside another page, such as a toss, whose address
      // would otherwise take the app's query and open nothing.
      workAppUrl(item, view, tab = ''){
        const here = /\/app\/(index\.html)?$/.test(window.location.pathname);
        const u = new URL(here ? window.location.href : (window.__app?.APP_HOME || 'https://mehrlander.github.io/web-tools/app/'));
        u.hash = ''; u.search = '';
        u.searchParams.set('repo', item.repo); u.searchParams.set('ref', item.ref || 'main');
        u.searchParams.set('view', view);
        if (view === 'project') u.searchParams.set('project', item.path);
        if (tab) u.searchParams.set('tab', tab);
        if (useRef() !== 'main') u.searchParams.set('use', useRef());
        return u.href;
      },
      // ── Registries ────────────────────────────────────────────────────────
      // The declaration table: each registry, its properties and the values a
      // property may hold.
      loadPropsReg(){
        return this.readOnce('propsReg', 'props', 'Registries', async () => {
          const [reg, prop, vocab] = await this.hubRows(PROPS_MANIFEST, PROPS_DECLS, PROPS_VOCAB);
          if (!reg.length) throw new Error('no registries table');
          return Object.freeze({ vocab, properties: prop.map(p => ({ ...p, values: p.values ? window.Csv.list(p.values) : null })),
            registries: reg.map(r => ({ ...r, file: r.path, renders_in: window.Csv.list(r.renders_in) })) });   // a row asks it a value at a time
        });
      },
      // paneFit now, and as the window, the pane or anything in it changes
      // size while the Map is up: a notice that arrives over the strip takes
      // its height from the strip. In the next frame, since a height set while
      // sizes are being reported would be reported again in the same one.
      fitOnResize(root, floor){
        fits.set(root, floor);
        this.paneFit(root, floor);
        if (!window.ResizeObserver) return;
        this._fitSeen ||= new ResizeObserver(() => { cancelAnimationFrame(this._fitFrame); this._fitFrame = requestAnimationFrame(this._stripFit); });
        const pane = root.closest(MAP_PANE);
        for (let el = root.parentElement; pane && el; el = el === pane ? null : el.parentElement) this._fitSeen.observe(el);
      },
      // A value's label, gloss or icon in docs/vocabularies.csv, or its whole
      // row; a value with no row is its own label.
      vocabOf(registry, property, value, field){
        const row = (this.propsReg?.vocab || []).find(x => x.registry === registry && x.property === property && x.value === value) || null;
        return field ? row?.[field] || (field === 'label' ? value : '') : row;
      },
      // An element takes what the Map pane shows below its top, less what
      // sits after it, so the pane does not scroll; `floor` is the least it
      // takes, below which the pane scrolls instead. Every list-and-detail
      // strip and the Growth tab's body use it. The pane's content ends in
      // padding, for a tab that scrolls. A fitted element that is last in its
      // tab runs over that padding, by a negative margin, to the pane's end.
      paneFit(root, floor){
        const pane = root.closest(MAP_PANE);
        if (!pane || !root.getClientRects().length) return;
        const top = root.getBoundingClientRect().top - pane.getBoundingClientRect().top + pane.scrollTop;
        root.style.marginBottom = '';
        // Below the strip sit the paddings and margins of the boxes it is in,
        // and anything shown after it; the strip leaves room for them.
        let below = 0, after = 0, end = 0;
        for (let el = root; el && el !== pane; el = el.parentElement) {
          const cs = getComputedStyle(el);
          below += parseFloat(cs.marginBottom) || 0;
          if (el !== root) below += (end = parseFloat(cs.paddingBottom) || 0) + (parseFloat(cs.borderBottomWidth) || 0);
          for (let n = el.nextElementSibling; n; n = n.nextElementSibling) if (n.getClientRects().length) after += n.getBoundingClientRect().height;
        }
        if (after) end = 0;
        const height = Math.max(floor, Math.floor(pane.clientHeight - top - below - after + end));
        root.style.height = height + 'px';
        // Classes can keep an element at its own length on a phone: that one scrolls.
        if (end && root.offsetHeight <= height + 1) root.style.marginBottom = -end + 'px';
      },

      // ── Readership ────────────────────────────────────────────────────────
      // What recorded sessions had in context at their start and which skills
      // they invoked, from the private registry's sessions cache
      // (state/sessions.json). Context and Skills join it to their rows. The
      // registry of either tab is public and draws without a token, less this
      // column. The crawl that writes the cache is the Sessions pane's.
      docReads: null,
      docReadsLoading: false,
      docReadsErr: '',
      async loadDocReads(){
        if (!this.hasToken()) return;
        await this.readOnce('docReads', 'docReads', 'Sessions cache', async () => {
          const reg = new window.GH({ token: window.TOKEN, repo: this.registry(), ref: 'main' });
          if (!window.StateFiles) await window.gh.load('kits/state-files.js');
          const { doc: cache } = await window.StateFiles.read(reg, 'state/sessions.json');
          const by = rows => rows?.length ? Object.fromEntries(rows.map(a => [a.path, a])) : null;
          this.docStartup = by(cache.startupAttention);
          this.skillUses = by(cache.skillAttention);
          this.docReadsSessions = cache.count || 0;
          // Frozen, so Alpine reads the thousands of rows as they are.
          return Object.freeze({ rows: cache.rows || [], capped: Object.keys(cache.capped || {}) });
        });
      },
      docReadsSessions: 0,
      // path -> {sessions, receipt, reconstructed, last}; null where the cache
      // has none, which a tab shows as not measured rather than as zero.
      docStartup: null,
      // skill name -> {count, sessions, last}. A skill's text never passes
      // through a file tool, so its invocations are counted by name.
      skillUses: null,
      // The counted half of swipeDeck.entry's title, spelled the way every
      // other template-driven door spells it (branch-brief owns the original).
      plural(n, noun, many){ return window.plural(n, noun, many); },

      // ── Skills ────────────────────────────────────────────────────────────
      // A description is the text a session matches against, so a search of it
      // answers "is there a skill for this?".
      skillsReg: null,
      skillsLoading: false,
      skillsErr: '',
      skillQ: '',
      loadSkillsReg(){
        return this.readOnce('skillsReg', 'skills', 'Skills', async () => {
          const [[rows]] = await Promise.all([this.hubRows(SKILLS_MANIFEST), this.loadPropsReg()]);   // the group vocabulary
          if (!rows.length) throw new Error('no skills manifest');
          return rows;
        });
      },

      // ── What one tab sets for another ─────────────────────────────────────
      // Distribution opens Skills, Agents and Automation on a set, a search or
      // a folder. So the values live here, and the loader of each in the part
      // that draws it.
      agentsReg: null,
      agentQ: '',
      agentSet: 'critic',
      skillSet: 'all',
      testsReg: null,
      toolsReg: null,
      harnessDir: 'node',
      harnessInvoke: '',
      kitsReg: null,
      componentsReg: null,
      componentsLoading: false,
      componentsErr: '',
      componentSel: '',

      // ── Components: docs/components.csv, the Kits tab's twin ───────────────
      loadComponentsReg(){
        if (!this.patReg) this.loadPatterns();
        return this.readOnce('componentsReg', 'components', 'Components registry', async gh => {
          const { text } = await gh.get(COMPONENTS_MANIFEST);
          const list = window.Csv.list, rows = window.Csv.rows(text).map(c => ({
            ...c, lines: +c.lines || 0, routes: +c.routes || 0, loads: +c.loads || 0, mounts: +c.mounts || 0,
            patterns: +c.patterns || 0, tested: c.tested === 'yes',
            source: c.source || 'library',
            name: c.path.includes('#') ? c.path.split('#').slice(1).join('#') : c.path.split('/').pop().replace(/\.(?:js|html)$/, ''),
            views: list(c.views), mountedBy: list(c.mounted_by), pages: list(c.pages),
            kits: list(c.kits), events: list(c.events), leads: list(c.leads), options: list(c.options), hears: list(c.hears),
            parts: list(c.parts), setups: +c.setups || 0, seenAt: c.seen_at || '', seenAs: c.seen_label || '',
            codes: list(c.codes).map(x => { const [k, n] = x.split(':'); return [k, +n || 1]; }),
          })).sort((a, b) => b.lines - a.lines);
          if (!rows.length) throw new Error('no component rows');
          window.SourcePeek?.seed(this.peek(COMPONENTS_MANIFEST), text);
          return rows;
        });
      },
      // At a ref the frame goes through the toss renderer, as every page this
      // tab opens at a ref does, and the page's own fragment rides inside the
      // renderer's as python/showing.py writes it: after %23, with its own %
      // and & escaped once more.
      componentDemoUrl(d){
        const ref = useRef(), q = d.query ? '?' + d.query : '';
        return ref && ref !== 'main'
          ? '../pages/toss-render.html#gh=' + this.hub() + '@' + ref + ':' + d.path + q
            + (d.frag ? '%23' + d.frag.replace(/%/g, '%25').replace(/&/g, '%26') : '')
          : '../' + d.path + q + (d.frag ? '#' + d.frag : '');
      },
      componentFrames(){
        if (this.mapTab !== 'components') return;
        // With the full-screen deck open, its card is the one in view; the
        // strip's copy under it would run the same page a second time.
        const boxes = [...document.querySelectorAll('[data-comp-frame]')];
        const deck = boxes.some(b => !b.closest('[data-components-root]'));
        for (const box of boxes) {
          const live = box.closest('[data-comp-card]')?.dataset.compCard === this.componentSel
            && (!deck || !box.closest('[data-components-root]'));
          const f = box.querySelector('iframe');
          // The pane is laid over its card's whole body: out to the edges the
          // body's padding holds content back from, and exactly as tall, so
          // the page in the frame scrolls and the card around it does not.
          // Measured, not classed: the padding is the strip's in the card and
          // the deck's in the takeover, and they differ.
          const pane = box.closest('[data-comp-demo]');
          let sc = pane && pane.parentElement;
          while (sc && !/auto|scroll/.test(getComputedStyle(sc).overflowY)) sc = sc.parentElement;
          if (pane && sc && sc.clientHeight) {
            pane.style.margin = '0';
            pane.style.height = sc.clientHeight + 'px';
            const a = pane.getBoundingClientRect(), b = sc.getBoundingClientRect();
            const left = a.left - (b.left + sc.clientLeft), top = a.top - (b.top + sc.clientTop) + sc.scrollTop;
            const right = b.left + sc.clientLeft + sc.clientWidth - a.right;
            pane.style.margin = (-top) + 'px ' + (-right) + 'px 0 ' + (-left) + 'px';
            pane.style.marginBottom = -Math.max(0, sc.scrollHeight - sc.clientHeight) + 'px';
          }
          if (live && !f) box.innerHTML = '<iframe src="' + esc(box.dataset.compFrame) + '" title="The component, running" class="absolute inset-0 h-full w-full border-0 bg-base-100"></iframe>';
          else if (!live && f) box.innerHTML = '';
        }
      },
      // After the strip settles: a swipe draws and drops cards as it goes.
      queueComponentFrames(){
        clearTimeout(this._compFrames);
        this._compFrames = setTimeout(() => this.componentFrames(), 250);
      },
      // ── Figure selection, shared by every figure with a detail ─────────
      // A figure's selected key lives in the address, one key per figure
      // (FIG_CTX: Structure's &node=), so a detail can be
      // linked and the browser's Back undoes a pick. The first pick from
      // nothing pushes a history entry; a pick that moves within the detail
      // replaces it. On a phone the list gives way to the detail, and Back
      // returns to the list where it was scrolled.
      FIG_CTX: { structure: 'node' },
      _compFrames: 0,
      _figLocal: {},
      _figScroll: {},
      _figPushed: {},
      // Each figure's column width, kept by figMeasure, for a figure drawn
      // to its column rather than scaled into it.
      figW: {},
      figMeasure(id, el){
        if (!el || !window.ResizeObserver) return;
        const set = () => { const w = el.clientWidth; if (w && Math.abs((this.figW[id] || 0) - w) > 8) this.figW = { ...this.figW, [id]: w }; };
        new ResizeObserver(set).observe(el); set();
      },
      figSel(id){
        const c = window.__app?.mapCtx, k = this.FIG_CTX[id];
        return c && k in c ? String(c[k] || '') : String(this._figLocal[id] || '');
      },
      figPick(id, key){
        const k = this.FIG_CTX[id], was = this.figSel(id);
        if (key === was) return;
        const pane = this.$el.closest?.(MAP_PANE);
        if (!was && key && pane) this._figScroll = { ...this._figScroll, [id]: pane.scrollTop };
        const push = !was && !!key;
        if (window.__app?.setMapCtx) { window.__app.setMapCtx({ [k]: key || '' }, { push }); this._figPushed = { ...this._figPushed, [id]: push || (this._figPushed[id] && !!key) }; }
        else this._figLocal = { ...this._figLocal, [id]: key || '' };
        if (key && pane && pane.scrollTop > 0 && window.matchMedia?.('(max-width: 767px)').matches) this.$nextTick(() => { pane.scrollTop = 0; });
      },
      // Back pops the entry the first pick pushed, so the browser's history
      // holds one step per detail opened; a detail reached by a link has no
      // such entry and is cleared in place.
      figBack(id){
        const pane = this.$el.closest?.(MAP_PANE), top = this._figScroll[id];
        if (this._figPushed[id] && window.__app?.setMapCtx) { this._figPushed = { ...this._figPushed, [id]: false }; history.back(); }
        else this.figPick(id, '');
        if (pane && top != null) setTimeout(() => { pane.scrollTop = top; }, 60);
      },
      figTap(id, e){
        const key = e?.target?.closest?.('[data-node]')?.getAttribute('data-node');
        if (key) this.figPick(id, key === this.figSel(id) ? '' : key);
      },
      figStep(id, rows, dir){
        const k = window.Diagram?.step(rows, this.figSel(id), dir);
        if (k) this.figPick(id, k);
      },
      // An app address from a registry row, opened in place: a Map tab by the
      // strip, any other ?view= through the shell's router. An address that
      // still holds a placeholder (?file=, <path>) names no screen, so it is
      // shown and not linked.
      addrOpens(addr){ return /^\?view=[a-z]+/.test(addr || '') && !/[<>]/.test(addr); },
      goAddr(addr){
        if (!this.addrOpens(addr)) return;
        const p = Object.fromEntries(new URLSearchParams(addr));
        if (p.view === 'map' || (p.view === 'docs' && DOCS_KEYS.includes(p.tab))) return this.setTab(p.tab || 'structure');
        window.__app?.routeFromUrl?.(p);
      },

    }, navigation(), window.MapDeck.members(), window.MapPatterns.members());
  });
});
