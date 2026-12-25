document.addEventListener('alpine:init', function() {
  // The shared builders and file names (kits/map-ui.js).
  const {
    REGISTRY_GLYPH, useRef, SET_MANIFEST, DOCS_MANIFEST, AGENTS_MANIFEST, TOOLS_MANIFEST, SKILLS_MANIFEST,
    COMPONENTS_MANIFEST, esc, selRef, PROPS_VOCAB, mapPillStrip, mapStick, PROPS_MANIFEST, PROPS_DECLS,
    MAP_PANE, TAB_LEDES,
  } = window.MapUi;
  // The address as it arrived. The shell checks ?tab= against its own route
  // list and rewrites the address before this component mounts, and under
  // ?use= that list is main's, so a subview a branch adds falls back to Reach
  // there. Read here, at alpine:init, the address still names it; init() lets
  // it win when this component draws the tab, so a branch preview opens on
  // the tab the branch adds. On main the two lists agree and this is inert.
  // It holds until the reader opens another tab (leaveTab), so a Map mounted
  // again (the shell's remountMap) opens on the tab it showed.
  let arrivedTab = (() => {
    try { const q = new URLSearchParams(location.search); return q.get('view') === 'map' ? q.get('tab') : null; }
    catch { return null; }
  })();
  const dropConfigsShare = () => window.WorkDeclarations?.dropConfigsShare();
  // The Map's strip as data: its top-level tabs, each tab's subviews in strip
  // order, each subview's parent, and the addresses a subview draws inside
  // itself. Held here rather than in the component so window.MapTabs can name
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
      // Estate: the estate around the app. Labelled Reach until 2026-12-16;
      // the key stays `reach`, so ?tab=reach still lands on Routes.
      { k: 'reach', n: 'Estate', i: 'ph-globe-hemisphere-west' },
      { k: 'research', n: 'Research', i: 'ph-magnifying-glass' },
      { k: 'harness', n: 'Harness', i: 'ph-wrench' },
      { k: 'model', n: 'Browser', i: 'ph-browser', m: 'browser' },
      // Docs, which landed on Growth, left for the Docs view on 2026-12-08
      // (DOCS below), as its Inventory did on 2026-12-06.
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
      // the tab and a signed-out ?view=map land on it; Contents keeps the key
      // `overview`, so a published ?tab=overview link still opens it.
      // Repos left for Estate's Repos grid on 2026-12-16 (?tab=repos opens
      // it there). The sidebar opens the program comparison.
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
        // Repos: the Repos grid (alpineComponents/repos-view.js), every
        // estate repository's card beside the selected one's folders, with
        // Unfiled and Hidden tabs and the Add form, where a repository joins,
        // leaves or is regrouped. The header's Repos view until 2026-12-16;
        // ?view=repos and ?tab=repos open it here under its first key.
        { k: 'estate', n: 'Repos', i: 'ph-cards' },
        { k: 'projects', n: 'Projects', i: 'ph-folders' },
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
        // Activity's Local work pane until 2026-12-09, then under Reach
        // until 2026-12-16.
        { k: 'checkouts', n: 'Checkouts', i: 'ph-git-branch' },
        // Records: the session-record crosswalk, each unified field beside
        // the path each program keeps it under (alpineComponents/records-map.js).
        { k: 'records', n: 'Records', i: 'ph-columns' },
        // Session processing: how a session becomes a record and what is made
        // from it (alpineComponents/diagram-map.js, `session-flow`).
        { k: 'session-processing', n: 'Session processing', i: 'ph-path' },
        { k: 'set', n: 'Writers', i: 'ph-flow-arrow' },
        { k: 'tests', n: 'Tests', i: 'ph-flask' },
        // Distribution beside Tests. Under Reach until 2026-12-16.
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
      ],
      // Watch: what to keep an eye on, from the private registry: the paths
      // that start code on a machine, what the public repo holds, and where
      // email addresses sit.
      watch: [
        { k: 'watch', n: 'Ways in', i: 'ph-door-open' },
        { k: 'public', n: 'Public', i: 'ph-globe-simple' },
        { k: 'names', n: 'Emails', i: 'ph-at' },
      ],
    },
    SUBVIEW_PARENT: {
      links: 'connections', coverage: 'connections',
      exploration: 'research',
      scheduled: 'harness', events: 'harness', tools: 'harness', lenovo: 'harness', checkouts: 'harness', distribution: 'harness', records: 'harness', 'session-processing': 'harness', set: 'harness', tests: 'harness', agents: 'harness', peeves: 'harness', context: 'harness', lifetimes: 'harness',
      units: 'model', forms: 'model', patterns: 'model', diagrams: 'model', dimensions: 'model', views: 'model', kits: 'model', components: 'model', code: 'model', showing: 'model', fab: 'model', anatomy: 'model',
      overview: 'structure', aims: 'structure', icons: 'structure',
      registries: 'data', relations: 'data', attributes: 'data',
      estate: 'reach', projects: 'reach', outposts: 'reach',
      public: 'watch', names: 'watch',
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
    // The sections the Docs view draws with this component, map({ host:
    // 'docs' }), in its row's order: the Map's Docs group until 2026-12-08
    // (inquiry doc-release-u24wev, phase 3), under the same keys, so the
    // shell's DOCS_SECTIONS and an old ?view=map&tab= link name them alike.
    // Skills joined on 2026-12-16 from Harness (inquiry top-level-views-f4ii4j,
    // question 3), first, as what reaches the model beside the documents.
    DOCS: [
      { k: 'skills', n: 'Skills', i: 'ph-sparkle' },
      { k: 'growth', n: 'Growth', i: 'ph-chart-scatter' },
      { k: 'policy', n: 'Policy', i: 'ph-tree-structure' },
      { k: 'themes', n: 'Themes', i: 'ph-graph' },
      { k: 'glossary', n: 'Glossary', i: 'ph-book-open-text' },
      { k: 'comments', n: 'Comments', i: 'ph-chat-centered-text' },
      { k: 'zoning', n: 'Zoning', i: 'ph-map-trifold' },
      { k: 'types', n: 'Types', i: 'ph-tree-view' },
    ],
  };
  const DOCS_KEYS = MAP_STRIP.DOCS.map(d => d.k);
  // docs/showing-mechanisms.csv names its markers in words; these are the
  // emoji CONVERSATION.md gives the same links, and x is no marker. Above the
  // component, since a program's Showing tile draws them too (program.js).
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
  // name in the component first and in the Map second. The app's bundle
  // (dist/app.js) carries the files and loads none; openPart does.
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
    relations: { file: 'alpineComponents/map-relations.js', data: 'mapRelations', tabs: ['relations'] },
    components: { file: 'alpineComponents/map-components.js', data: 'mapComponents', tabs: ['components'] },
    kits: { file: 'alpineComponents/map-kits.js', data: 'mapKits', tabs: ['kits'] },
    growth: { file: 'alpineComponents/map-growth.js', data: 'mapGrowth', tabs: ['growth'] },
    themes: { file: 'alpineComponents/map-themes.js', data: 'mapThemes', tabs: ['themes'] },
    comments: { file: 'alpineComponents/map-comments.js', data: 'mapComments', tabs: ['comments'] },
    glossary: { file: 'alpineComponents/map-glossary.js', data: 'mapGlossary', tabs: ['glossary'] },
    zoning: { file: 'alpineComponents/map-zoning.js', data: 'mapZoning', tabs: ['zoning'] },
    types: { file: 'alpineComponents/map-types.js', data: 'mapTypes', tabs: ['types'] },
    reach: { file: 'alpineComponents/map-reach.js', data: 'mapReach', tabs: ['reach', 'outposts', 'distribution'] },
    harness: { file: 'alpineComponents/map-harness.js', data: 'mapHarness', tabs: ['harness', 'events', 'scheduled'] },
    skills: { file: 'alpineComponents/map-skills.js', data: 'mapSkills', tabs: ['skills', 'agents'] },
    tools: { file: 'alpineComponents/map-tools.js', data: 'mapTools', tabs: ['tools'] },
    set: { file: 'alpineComponents/map-set.js', data: 'mapSet', tabs: ['set'] },
    watch: { file: 'alpineComponents/map-watch.js', data: 'mapWatch', tabs: ['watch', 'public', 'names'] },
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
          <template x-if="partSeated.${key}"><div class="contents" x-data="${MAP_PARTS[key].data}" data-map-part="${key}"><div class="contents" x-html="template"></div></div></template>`;
  // One object of several, getters kept as getters: the frame's members, with
  // the document reader's (kits/map-deck.js) and the coded page units'
  // (kits/map-patterns.js), so every part reaches all three through `this`.
  const mix = (map, ...more) => {
    for (const m of more) Object.defineProperties(map, Object.getOwnPropertyDescriptors(m));
    return map;
  };
  // The Map view: the estate's coordination layer made inspectable. It is the
  // operational face of the constellation doctrine (home's
  // created/2026-06-27-constellation-architecture.md, kernel at the hub's
  // docs/CONSTELLATION.md), in top-level tabs, each a strip of subviews;
  // MAP_STRIP is the list.
  // Scope and adoption were a third tab here until 2026-08-03. They are facts
  // about a REPO, and the estate's Repos cards are where a repo is described,
  // so a second grid of the same repos with different columns was a copy of
  // the roster. They moved onto the card (alpineComponents/estate.js), which
  // also ended the drift this view suffered from keeping its own roster: a
  // repo joined the estate and never reached the Map's list.
  //
  // WHAT IS LEFT HERE IS WHAT NO SINGLE REPO OWNS, which is not the same as
  // what mentions no single repo. The line used to read that second way, and
  // Skills crossed it on 2026-08-20 and Growth on 2026-08-28: both render
  // per-repo rows, and both are collections no repo owns, assembled from
  // declarations each repo makes in its own manifest. A FEDERATED TAB is the
  // shape that keeps the charter true: the hub aggregates what repos
  // declare, or what the hourly crawl derives from them into the private
  // registry (the file and document indexes, since 2026-10-07), and never
  // reads a repo's tree from a view; the repo is a control on the tab rather
  // than a duplicate of the tab. A fact about ONE repo still belongs on that
  // repo's card, which is what moved in August.
  // The hub's own halves are public (the hub repo is public); the federated
  // ones read the private registry's crawl and are token-gated.
  //
  // map() is the Map view; map({ host: 'docs' }) is the same component in the
  // Docs view, pinned to the sections in MAP_STRIP.DOCS: no strip (the Docs
  // view draws its own row), its section read from the shell's docsTab, and
  // any other tab it is asked for opened in the Map.
  Alpine.data('map', function(opts = {}) {
    // The view's reads on arrival and on a tab's first opening run as jobs
    // (gh-boot.js, the job ledger), so the Traffic page can say which calls
    // they made and why.
    const asJob = (name, cause, fn) => window.__job ? window.__job(name, { cause }, fn) : fn();
    // The parts (MAP_PARTS): each one's component once it has answered, the asks
    // under way, and the call that settles each.
    const parts = new Map(), opening = new Map(), seated = new Map();
    // The prose-field vocabulary. Joined onto a property so a column name says
    // which KIND of prose it holds, collapsing 127 column names to 13 kinds.
    // NOT a lint: text-vocabulary-conformance.test.mjs gates only the unclaimed
    // class and passes an alias deliberately, because the vocabulary stating
    // what an old name means is what lets a file conform without a rename
    // across the estate. Eighteen names here are aliases, and every one of them
    // is conforming; rendering them as warnings would invent 18 defects.
    const TEXT_FIELDS = 'docs/text-fields.csv';
    const mapStickNav = mapStick + ' max-lg:top-0 max-lg:z-30 max-lg:pt-2 max-lg:-mt-2';
    // The list's indent by depth and its dot by the node's tone, as whole
    // class names so Tailwind generates them.
    const FIG_INDENT = ['pl-1', 'pl-5', 'pl-9', 'pl-13', 'pl-17', 'pl-21'];
    const FIG_DOT = { neutral: 'bg-base-content/30', root: 'bg-neutral', primary: 'bg-primary', secondary: 'bg-secondary', accent: 'bg-accent', info: 'bg-info',
                      ghost: 'border border-dashed border-base-content/50', unit: 'bg-violet-500', coll: 'bg-blue-500', chrome: 'bg-amber-500' };

    return mix({
      description: 'Map view: the coordination layer made inspectable, in top-level tabs whose subviews each read a committed registry or payload. What each tab shows is one row per address in docs/map-tabs.csv: its gloss and narrative describe the selected view in the app drawer\'s About tab.',

      template: `
        <div class="w-full" data-map-layout>
          <!-- The tab strip. Who carries what is a property of each repo, so
               that lives on the Repos cards, not here. -->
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
                <i x-show="!mapMark(t.m || t.k)" class="ph text-lg max-sm:hidden" :class="t.i"></i><span x-text="t.n"></span></button>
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
                  <i x-show="!(s.m && mapMark(s.m))" class="ph text-base" :class="s.i"></i><span x-text="s.n"></span></button>
              </template>
            </div>
          </template>
          </div>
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
          <!-- ── Session processing: from a session to what is made of it ──
               lib/alpineComponents/diagram-map.js draws the session-flow
               diagram declared beside Lenovo's: its lanes in stages, sources,
               the record and the processing, a card a lane (&lane=). -->
          <section x-show="mapTab==='session-processing'" data-map-session-processing data-at="map-session-processing">
            <template x-if="mapTab==='session-processing'"><div class="py-1 min-w-0" x-data="diagramMap('session-flow')"></div></template>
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
      // The strip, the tabs and their subviews as data (MAP_STRIP, above the
      // component, where window.MapTabs names a tab for views outside it).
      TABS: MAP_STRIP.TABS,
      SUBVIEWS: MAP_STRIP.SUBVIEWS,
      SUBVIEW_PARENT: MAP_STRIP.SUBVIEW_PARENT,
      WITHIN: MAP_STRIP.WITHIN,
      DOCS: MAP_STRIP.DOCS,
      get subviewKey(){ return this.WITHIN.find(w => w.k === this.mapTab)?.host || this.mapTab; },
      get displayTab(){ return this.SUBVIEW_PARENT[this.mapTab] || this.mapTab; },
      drawsTab(k){ return this.TABS.some(t => t.k === k) || Object.values(this.SUBVIEWS).some(list => list.some(v => v.k === k))
        || this.WITHIN.some(w => w.k === k) || DOCS_KEYS.includes(k); },
      get subviews(){ return this.SUBVIEWS[this.displayTab] || []; },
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
        if (!window.Diagram?.tiles) await window.gh?.load?.('kits/diagram.js').catch(() => {});
        this.mapKit = !!window.Diagram?.tiles;
      },
      // ── The node tip (kits/panel-tip.js) ───────────────────────────────────
      // One panel for every diagram whose marks carry no words: a tap on a
      // mark opens it beside the mark, a second tap, a press outside or
      // Escape closes it, and its one control runs `run`.
      nodeTip: null, _nodeTipWired: false,
      async showNodeTip(el, body){
        await window.gh?.load?.('kits/panel-tip.js').catch(() => {});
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
      iconSvgs: {}, // path -> { src, mask, desc }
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
      // Provenance follows the selected collection. These entries reuse each
      // loader's paths; a federated collection names its cache and declarations.
      get mapSourceTitle(){ return [...this.subviews, ...this.WITHIN].find(t => t.k === this.mapTab)?.n || 'Map'; },
      // What the app drawer's About tab shows for the address in view
      // (kits/fab-inspect.js, pageAbout, which reads this live): the tab's sentence with
      // its linked phrases, the files it reads, the notes and legends the tab
      // carries, and the longer account. Until 2026-10-22 this was a panel
      // behind a database icon on every tab's toolbar.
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
          notes: (said.notes || []).filter(Boolean), sections: said.sections || [],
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
          case 'session-processing':
            add('.web-tools.json', 'Declaration', 'Its `diagrams` field; requires a token', this.registry(), 'main');
            add('programs/background/session-diagrams.json', 'Drawings', 'Written by session-diagrams.mjs beside it; requires a token', this.registry(), 'main');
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
        const gh = new window.GH({ token: window.TOKEN, repo: this.hub(), ref: useRef() });
        try {
          const rows = window.Csv.rows((await gh.get(TAB_LEDES)).text);
          this.tabLedes = Object.fromEntries(rows.map(r => [r.tab, r]));
        } catch (e) { this.tabLedes = {}; }
        // The tips are a nicety over working links, so a failed read leaves the
        // links with their paths as tips rather than holding the lede back.
        try {
          const [reg, docs] = await Promise.all([PROPS_MANIFEST, DOCS_MANIFEST]
            .map(f => gh.get(f).then(r => window.Csv.rows(r.text))));
          const info = {};
          for (const d of docs) if (d.subject) info[d.path] = d.subject;
          for (const r of reg) if (r.gloss) info[r.path] = r.gloss;
          this.refInfo = info;
        } catch (e) { /* paths stand in */ }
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
        this.$el.innerHTML = this.template;
        this.$nextTick(() => {
          if (!this.$el.isConnected) return;
          Alpine.initTree(this.$el);
          this.initMapSticky();
        });
        // The title-tip kit. Every legend in the Map's tabs is a title-tip: what a
        // status word means, what a count counted. Each was a title, which is to say each
        // was visible to a mouse and to nothing else, on tabs whose whole job is
        // to make the coordination layer inspectable. Fire and forget: the kit
        // is delegated and watches for elements written later, so arriving after
        // a tab has drawn costs nothing.
        if (!window.TitleTip && window.gh?.load) window.gh.load('kits/title-tip.js');
        this.load();
        // THE MAP'S RE-READ, declared for Ctrl or Cmd+R and the FAB's Refresh
        // section (kits/view-declarations.js; inquiry refresh-shortcut-k8qopw).
        // Each tab loads through loaders of its own that return early once
        // they hold their data, so there is no one force path to call: the
        // app mounts the Map again, on the same tab and address, with every
        // GitHub read in the next few seconds a fresh one (GH.freshFor).
        if (!this.host) window.ViewDeclarations?.declare?.('map', { refresh: [{
          label: 'Re-read this tab', kind: 're-read', default: true,
          run: () => window.__app?.remountMap?.(),
        }] });
        asJob(this.jobView() + ': tab ledes', 'arrival', () => this.loadTabLedes());
        if (!this.host && arrivedTab && arrivedTab !== this.mapTab && this.drawsTab(arrivedTab) && !DOCS_KEYS.includes(arrivedTab)) this.mapTab = arrivedTab;
        // A deep-linked tab has to fetch its own manifest: load() covers the
        // set, and non-default sections were fetched by the click handler that
        // no longer runs when the URL picked the tab instead.
        this.loadTab(this.mapTab);
        // Both say the config cache a loader shared may be out of date: the
        // reader changed, or the shell has just rewritten the file.
        this.$watch(() => window.__app && window.__app._authState, (s) => {
          if (s === 'auth') this.load();
          this.rereadDeclarations();
        });
        this._dataRefresh = () => this.rereadDeclarations();
        document.addEventListener('web-tools:configs-refreshed', this._dataRefresh);
        // Back and forward: the shell rewrites its mapTab from the URL, and the
        // render follows. One-way, since setTab already pushed the other way.
        // In the Docs view the shell's docsTab is the address instead.
        this.$watch(() => this.host === 'docs' ? window.__app?.docsTab : window.__app?.mapTab, (t) => {
          if (this.host && !DOCS_KEYS.includes(t)) return;
          if (t && t !== this.mapTab) { this.leaveTab(); const fromOverview = this.markMapScroll(); this.mapTab = t; this.loadTab(t); this.resetMapScroll(fromOverview); }
        });
        // An address opened this tab again, or another whose part is already on
        // the page: the part goes to what it names. A part that mounts now reads
        // the address itself. After the tick, so mapTab has followed too.
        this.$watch(() => window.__app?.mapAsked, asked => this.$nextTick(() => this.askPart('addressed', asked || {})));
      },

      destroy(){
        this._mapStickyCleanup?.();
        document.removeEventListener('web-tools:configs-refreshed', this._dataRefresh);
        this._workRun++;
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

      // The tab strip scrolls sideways, so a tab opened from an address can
      // sit past its edge. Scroll the strip alone; the page stays put.
      revealTab(el){
        const strip = el?.parentElement;
        if (!strip) return; // A subview strip can unmount before its nextTick runs.
        const a = el.getBoundingClientRect(), b = strip.getBoundingClientRect();
        if (a.left < b.left) strip.scrollLeft += a.left - b.left - 8;
        else if (a.right > b.right) strip.scrollLeft += a.right - b.right + 8;
      },
      // A tab tap: render it, fetch what it needs, and stamp the URL.
      setTab(tab){
        if (tab === this.mapTab) return;
        // The documents inventory is the Docs view's Documents list, and the
        // old Docs group's sections are the Docs view's; from inside the Docs
        // view, any other tab is the Map's.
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
      // Each tab's manifest, fetched on first open. The loaders are idempotent
      // (each returns early once its manifest is in hand), so this is safe to
      // call on every arrival at a tab, whatever route brought the reader.
      loadTab(tab, cause = 'arrival'){
        if (!this._tabJobs) this._tabJobs = new Set();
        if (this._tabJobs.has(tab)) return this.tabLoads(tab);
        this._tabJobs.add(tab);
        return asJob(this.jobView() + ': ' + tab + ' tab', cause, () => this.tabLoads(tab));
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
        })().catch(e => { opening.delete(key); this.partFailed[key] = String(e?.message || e); throw e; }));
        return opening.get(key);
      },
      // A part's init calls this with itself.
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
        dropConfigsShare();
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
        const key = PART_OF[tab], opened = key && await this.openPart(key).catch(() => null);
        return opened?.part.tabReads(tab);
      },

      hub(){ return window.PortableAlign?.HUB || 'mehrlander/web-tools'; },
      // Registry reads pin ref 'main': it is live shared state written on main.
      registry(){ return window.__app?.REGISTRY_REPO || 'mehrlander/web-tools-private'; },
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
        return asJob(this.jobView() + ': manifests', cause, () => this.loads());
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
      async loadManifest(){
        this.setLoading = true;
        this.setErr = '';
        try {
          const gh = new window.GH({ token: window.TOKEN, repo: this.hub(), ref: useRef() });
          // The set inherits: it curates WHICH files travel and how a
          // consumer takes each one, and leaves the description of a file to
          // whichever registry owns it. Nine scripts are described by the harness
          // registry, so their rows here are blank and the role is joined below.
          // Skills are blank as well, with nothing joined: skills/manifest.csv
          // describes them, and a reader opens the SKILL.md.
          const [set, harness, agents] = await Promise.all([
            gh.get(SET_MANIFEST),
            gh.get(TOOLS_MANIFEST).catch(() => null),   // the harness registry, for the joined role
            gh.get(AGENTS_MANIFEST).catch(() => null),  // the agent roster, likewise
          ]);
          // The header's own peek reads these bytes rather than fetching them
          // again: the view has them, and a peek at the file a view is a
          // projection of should not be a second round trip.
          window.SourcePeek?.seed(this.peek(SET_MANIFEST), set.text);
          this.manifest = { items: window.Csv.rows(set.text) };
          this.harnessRoles = harness ? Object.fromEntries(
            window.Csv.rows(harness.text).map(t => [t.path, t.role])) : {};
          this.agentRoles = agents ? Object.fromEntries(
            window.Csv.rows(agents.text).filter(a => a.kind === 'definition').map(a => [a.path, a.role])) : {};
        } catch (e) {
          this.setErr = 'Manifest load failed: ' + (e?.message || e);
        } finally { this.setLoading = false; }
      },
      // A row's own role where it has one, the owning registry's where it does
      // not. Blank on both is the honest empty, not a hidden failure.
      setRole(it){ return it.role || this.harnessRoles?.[it.path] || this.agentRoles?.[it.path] || ''; },
      // Weeks start on Monday, as the measure files' own "Week of" does.
      weekOf(day){
        const d = new Date(String(day).slice(0, 10) + 'T00:00:00Z');
        d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7);
        return d.toISOString().slice(0, 10);
      },
      // Every week from the first to the last, so a week with nothing in it
      // stands as a gap rather than closing up.
      weekRange(first, last){
        const out = [];
        for (let d = new Date(first + 'T00:00:00Z'); d.toISOString().slice(0, 10) <= last; d.setUTCDate(d.getUTCDate() + 7))
          out.push(d.toISOString().slice(0, 10));
        return out;
      },
      // The same, as two lines for a column head: the month where it changes,
      // over the day, so narrow columns never print into each other.
      weekParts(week, prev){
        const d = new Date(week + 'T00:00:00Z');
        return { mon: !prev || prev.slice(5, 7) !== week.slice(5, 7) ? d.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' }) : '',
                 day: String(d.getUTCDate()) };
      },
      async openHubFile(path){
        if (!window.__app || !path) return;
        const source = this.deckSource(path);
        await window.__app.ensureBrowser(source.repo, source.ref);
        await window.__app.openFile(source.path);
      },
      // The relative clock the Views rows read dates with. Same two lines the
      // estate carries, because the pane arrived from there and GH.ago is the
      // one phrasing of "how long ago" the whole app uses; a second wording
      // would have this view disagreeing with every other one about the same
      // commit. The client is built once and never used for a request.
      agoOf(iso){ return window.GH?.ago?.(iso) || ''; },
      // The FAB tab's groups: the part of the FAB a signal changes, and the
      // signals fab.js does not draw yet, last.
      FAB_PARTS: [{ k: 'tint', n: 'Colour' }, { k: 'glyph', n: 'Glyph' }, { k: 'badge', n: 'Badge' }, { k: 'planned', n: 'Planned' }],
      // The mark is kits/land.js's. It began as a tint and a left rule of the
      // retired Surfacing tab's own, which was a third answer to a question the
      // estate had already answered twice: mehrlander/home's submittal view
      // lands a reader on a block of an office document and on a rectangle of a
      // PDF, both in the same yellow. The kit is that concept lifted out; what
      // stays here is WHICH element, which only the caller knows.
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
      _workRun: 0,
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
        if (!force && this._workAuthed === authed && (this.workLoading || (this.workSources && !this.workError))) return;
        const run = ++this._workRun;
        this._workAuthed = authed;
        this.workLoading = true;
        this.workError = '';
        try {
          if (!window.WorkDeclarations) await window.gh.load('kits/work-declarations.js');
          const { sources, errors } = await window.WorkDeclarations.readSources({ hub: this.hub(), hubRef: useRef(),
            registry: this.registry(), token: window.TOKEN, authed, force, selRef });
          if (run !== this._workRun) return;
          this.workSources = sources;
          this.workError = errors.join(' ');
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
      markStyle(src){ return src ? { '--mark': 'url("' + src + '")' } : {}; },
      // A Map mark the hub draws for a tab group or an outpost, in
      // docs/favicons/map/, painted the same way.
      mapMark(key){ return window.__app?.hubMarkSrc?.('docs/favicons/map/' + key + '.svg') || ''; },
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
      // The declaration table. Same lazy shape as every other tab.
      async loadPropsReg(){
        if (this.propsReg || this.propsLoading) return;
        this.propsLoading = true;
        this.propsErr = '';
        try {
          const gh = new window.GH({ token: window.TOKEN, repo: this.hub(), ref: useRef() });
          const [rawReg, rawProp, rawVocab, rawText] = await Promise.all([
            gh.get(PROPS_MANIFEST).then(r => r.text),
            gh.get(PROPS_DECLS).then(r => r.text),
            gh.get(PROPS_VOCAB).then(r => r.text),
            gh.get(TEXT_FIELDS).then(r => r.text),
          ]);
          const registries = window.Csv.rows(rawReg).map(r => ({
            ...r,
            // Every registry is now one CSV, so the registry's path is the whole
            // of `path`; `file` stays as its name for a consumer asking which
            // file to open.
            file: r.path,
            renders_in: window.Csv.list(r.renders_in),
          }));
          const properties = window.Csv.rows(rawProp).map(p => ({
            ...p, values: p.values ? window.Csv.list(p.values) : null,
          }));
          const vocab = window.Csv.rows(rawVocab);
          // name -> the prose kind it is, whether it IS the sanctioned name or
          // an alias the vocabulary accounts for. Both conform; the tab shows
          // the kind and never the distinction, since the distinction is a
          // naming history rather than a fact about the column.
          const kinds = new Map();
          for (const t of window.Csv.rows(rawText)) {
            kinds.set(t.field, { kind: t.field, gloss: t.gloss });
            for (const a of (t.instead_of || '').split(','))
              if (a.trim() && !kinds.has(a.trim()))
                kinds.set(a.trim(), { kind: t.field, gloss: t.gloss });
          }
          if (!registries.length) throw new Error('no registries table');
          window.SourcePeek?.seed(this.peek(PROPS_MANIFEST), rawReg);
          window.SourcePeek?.seed(this.peek(PROPS_DECLS), rawProp);
          window.SourcePeek?.seed(this.peek(PROPS_VOCAB), rawVocab);
          window.SourcePeek?.seed(this.peek(TEXT_FIELDS), rawText);
          this.propsReg = { registries, properties, vocab, kinds };
        } catch (e) {
          this.propsErr = 'Registries load failed: ' + (e?.message || e);
        } finally { this.propsLoading = false; }
      },
      // An element takes what the Map pane shows below its top, less what
      // sits after it, so the pane does not scroll; `floor` is the least it
      // takes, below which the pane scrolls instead. Every list-and-detail
      // strip and the Growth tab's body use it.
      paneFit(root, floor){
        const pane = root.closest(MAP_PANE);
        if (!pane || !root.getClientRects().length) return;
        const top = root.getBoundingClientRect().top - pane.getBoundingClientRect().top + pane.scrollTop;
        // Below the strip sit the paddings and margins of the boxes it is in,
        // and anything shown after it; the strip leaves room for them.
        let below = 0;
        for (let el = root; el && el !== pane; el = el.parentElement) {
          const cs = getComputedStyle(el);
          below += parseFloat(cs.marginBottom) || 0;
          if (el !== root) below += (parseFloat(cs.paddingBottom) || 0) + (parseFloat(cs.borderBottomWidth) || 0);
          for (let n = el.nextElementSibling; n; n = n.nextElementSibling) if (n.getClientRects().length) below += n.getBoundingClientRect().height;
        }
        root.style.height = Math.max(floor, Math.floor(pane.clientHeight - top - below)) + 'px';
      },

      // ── Readership ────────────────────────────────────────────────────────
      // What recorded sessions had in context at their start and invoked, from
      // the private registry's sessions cache (state/sessions.json). The
      // Context and Skills tabs join it to their rows, by path or by name.
      //
      // A separate, token-gated fetch that never holds a tab back: a tab's
      // registry is public and renders for a reader with no token, minus this
      // column. It is a plain read of a committed aggregate; the crawl that
      // refreshes it stays on the Sessions pane.
      docReads: null,
      async loadDocReads(){
        if (this.docReads || !this.hasToken()) return;
        try {
          const S = window.RepoSessionsCache;
          const path = S?.CACHE_PATH || 'state/sessions.json';
          const reg = new window.GH({ token: window.TOKEN, repo: this.registry(), ref: 'main' });
          const cache = JSON.parse((await reg.get(path)).text);
          const by = {};
          for (const a of (cache.docAttention || [])) by[a.path] = a;
          this.docReads = by;
          // Presence, folded separately from access and never summed with it.
          // Absent until the crawl re-summarizes under record schema 6, which
          // is why every reader below falls back rather than showing a zero.
          const pres = {};
          for (const a of (cache.startupAttention || [])) pres[a.path] = a;
          this.docStartup = Object.keys(pres).length ? pres : null;
          // Invocation, for the Skills tab. Keyed by skill NAME, not by path:
          // a skill's body never passes through a file tool, so the readership
          // fold above cannot see one fire. Absent until the crawl re-summarizes
          // under row version 15, and null rather than empty so a skill reads
          // "not measured" instead of "never used" in the meantime.
          const uses = {};
          for (const a of (cache.skillAttention || [])) uses[a.path] = a;
          this.skillUses = Object.keys(uses).length ? uses : null;
          this.docReadsSessions = cache.count || 0;
          // The newest day among the records the cap left out, read off their
          // paths (sessions/YYYY/MM/<day>-<short>.json): every week up to it
          // holds only some of its sessions.
          const cut = Object.keys(cache.capped || {}).map(k => (/(\d{4}-\d\d-\d\d)-[^/]*$/.exec(k) || [])[1] || '').sort().pop() || '';
          this.skillWeekly = this.foldSkillWeeks(cache.rows || [], cut);
        } catch {
          // A missing or unreadable cache leaves the column absent rather than
          // showing an error: the registry is not this tab's subject.
          this.docReads = null;
        }
      },
      docReadsSessions: 0,
      // path -> {sessions, receipt, reconstructed, last}; null while the cache
      // predates the field.
      docStartup: null,
      // skill name -> {count, sessions, last}; null while the cache predates it.
      skillUses: null,
      skillWeekly: null,
      foldSkillWeeks(rows, cut){
        const n = {}, by = {};
        let first = '', last = '';
        for (const r of rows) {
          const day = String(r?.day || '').slice(0, 10);
          if (!/^\d{4}-\d\d-\d\d$/.test(day)) continue;
          const wk = this.weekOf(day);
          n[wk] = (n[wk] || 0) + 1;
          if (!first || day < first) first = day;
          if (day > last) last = day;
          for (const k of new Set((r.skillCalls || []).map(x => String(Array.isArray(x) ? x[0] : x).split(':').pop())))
            (by[k] ||= {})[wk] = (by[k][wk] || 0) + 1;
        }
        if (!first) return null;
        const keys = this.weekRange(this.weekOf(first), this.weekOf(last)), now = this.weekOf(new Date().toISOString());
        return { by, sessions: rows.length, weeks: keys.map((wk, i) => ({ week: wk, n: n[wk] || 0,
          parts: this.weekParts(wk, keys[i - 1]), partial: (!!cut && wk <= this.weekOf(cut)) || wk === now })) };
      },
      // The counted half of swipeDeck.entry's title, spelled the way every
      // other template-driven door spells it (branch-brief owns the original).
      plural(n, noun, many = noun + 's'){ return n + ' ' + (n === 1 ? noun : many); },

      // ── Skills ────────────────────────────────────────────────────────────
      // Two authored columns and nothing else, so the tab earns its place on
      // one affordance rather than on richness: the description IS the trigger
      // text a session matches against, so searching it answers "is there a
      // skill for this?", which 35 SKILL.md files and no index could not.
      skillsReg: null,
      skillsLoading: false,
      skillsErr: '',
      skillQ: '',
      async loadSkillsReg(){
        if (this.skillsReg || this.skillsLoading) return;
        this.skillsLoading = true;
        this.skillsErr = '';
        try {
          const gh = new window.GH({ token: window.TOKEN, repo: this.hub(), ref: useRef() });
          const [raw] = await Promise.all([
            gh.get(SKILLS_MANIFEST).then(r => r.text),
            this.loadPropsReg(),   // idempotent; carries the group vocabulary
          ]);
          const rows = window.Csv.rows(raw);
          if (!rows.length) throw new Error('no skills manifest');
          window.SourcePeek?.seed(this.peek(SKILLS_MANIFEST), raw);
          this.skillsReg = rows;
        } catch (e) {
          this.skillsErr = 'Skills load failed: ' + (e?.message || e);
        } finally { this.skillsLoading = false; }
      },

      // ── What one tab sets for another ─────────────────────────────────────
      // Distribution opens Skills, Agents and Automation on a set, a search or
      // a folder, and the file deck links a path any of these registries lists
      // (kits/map-deck.js, deckKnownPaths). So the values live here, and the
      // loader of each in the part that draws it.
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
      async loadComponentsReg(){
        if (!this.patReg) this.loadPatterns();
        if (this.componentsReg || this.componentsLoading) return;
        this.componentsLoading = true;
        this.componentsErr = '';
        try {
          const gh = new window.GH({ token: window.TOKEN, repo: this.hub(), ref: useRef() });
          const raw = (await gh.get(COMPONENTS_MANIFEST)).text;
          const rows = window.Csv.rows(raw).map(c => ({
            ...c, lines: +c.lines || 0, routes: +c.routes || 0, loads: +c.loads || 0, mounts: +c.mounts || 0,
            patterns: +c.patterns || 0, tested: c.tested === 'yes',
            source: c.source || 'library',
            name: c.path.includes('#')
              ? c.path.split('#').slice(1).join('#')
              : c.path.split('/').pop().replace(/\.(?:js|html)$/, ''),
            views: window.Csv.list(c.views), mountedBy: window.Csv.list(c.mounted_by), pages: window.Csv.list(c.pages),
            kits: window.Csv.list(c.kits), events: window.Csv.list(c.events),
            leads: window.Csv.list(c.leads), options: window.Csv.list(c.options), hears: window.Csv.list(c.hears),
            parts: window.Csv.list(c.parts), setups: +c.setups || 0, seenAt: c.seen_at || '', seenAs: c.seen_label || '',
            codes: window.Csv.list(c.codes).map(x => { const [k, n] = x.split(':'); return [k, +n || 1]; }),
          })).sort((a, b) => b.lines - a.lines);
          if (!rows.length) throw new Error('no component rows');
          window.SourcePeek?.seed(this.peek(COMPONENTS_MANIFEST), raw);
          this.componentsReg = rows;

        } catch (e) {
          this.componentsErr = 'Components registry load failed: ' + (e?.message || e);
        } finally { this.componentsLoading = false; }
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
      // (FIG_CTX: Structure's &node=, Model's &term=), so a detail can be
      // linked and the browser's Back undoes a pick. The first pick from
      // nothing pushes a history entry; a pick that moves within the detail
      // replaces it. On a phone the list gives way to the detail, and Back
      // returns to the list where it was scrolled.
      FIG_CTX: { structure: 'node', model: 'term' },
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

    }, window.MapDeck.members(), window.MapPatterns.members());
  });
});
