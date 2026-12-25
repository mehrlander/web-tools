// kits/app-views.js — the app's view declarations: each view's search.
//
// The table the sidebar finder used to keep as VIEW_PREFIXES
// (alpineComponents/quick-find.js), moved here unchanged and declared through
// kits/view-declarations.js, so the finder reads it from the registry with
// every other surface. One row per view with a filter box, as inquiry
// view-search-9l12tr's inventory listed them (inquiries/materials/
// view-search-9l12tr/inventory.md in web-tools-private). `go(S, q)` opens the
// view on the shell S; `seeds` says `go` carried the query itself; `inline`
// says the finder also answers in place (the session grep); `sub` names the
// view a Map tab belongs to.
//
// `unit` names the view's row in data/ui-units/units.csv (without the
// `web-tools:` prefix). node/test/view-search-contract.test.mjs checks the
// declared kind against that unit's coded pattern.
//
// `kind` is the search's shape, read off the view's coded pattern: 'filter'
// narrows the list on screen as typed, 'query' runs a search on submit.
// Refreshes are declared by the views' own components when they mount, and by
// the shell for the views whose crawl caches it keeps (VIEW_CACHES).
(function () {
  // The sections that moved from the Map to the Context view (DOCS_SECTIONS in
  // app/index.html); goMap sends them there, and their units are the Context's.
  const DOCS = ['growth', 'policy', 'themes', 'glossary', 'comments', 'categories'];
  const ROWS = [
    { id: 'sessions', unit: 'view/sessions/list', title: 'Sessions', icon: 'ph-chat-circle-text', prefix: ['session', 'sessions'],
      go: (S) => S.goSessions?.(), inline: true },
    { id: 'branches', unit: 'view/branches', title: 'Branches', icon: 'ph-git-branch', prefix: ['branch', 'branches'], go: (S) => S.goBranches?.() },
    { id: 'writes', unit: 'view/writes', title: 'Writes', icon: 'ph-git-commit', prefix: ['write', 'writes', 'commit', 'commits'], go: (S) => S.goWrites?.() },
    { id: 'props', unit: 'view/props', title: 'Props', icon: 'ph-target', prefix: ['prop', 'props'], go: (S) => S.goProps?.() },
    { id: 'chats', unit: 'view/chats', title: 'Chats', icon: 'ph-chats', prefix: ['chat', 'chats'], go: (S) => S.goChats?.() },
    { id: 'local', unit: 'view/sessions/local', title: 'Local conversations', icon: 'ph-laptop', prefix: ['local'], go: (S) => { S.sessionTab = 'local'; S.goSessions?.(); } },
    { id: 'pages', unit: 'view/pages', title: 'Pages', icon: 'ph-squares-four', prefix: ['page', 'pages'], go: (S) => S.goPages?.() },
    // No `search:` row: Search is the floor panel's, not a view, and Enter on
    // a plain query in the finder opens it (inquiry floor-consolidation-i43015).
    ...[
      ['contents', 'overview', 'Map contents', 'ph-map-trifold', ['contents', 'map']],
      ['icons', 'icons', 'Icons', 'ph-smiley', ['icon', 'icons']],
      ['projects', 'projects', 'Projects', 'ph-kanban', ['project', 'projects']],
      ['distribution', 'distribution', 'Distribution', 'ph-package', ['distribution']],
      ['checkouts', 'checkouts', 'Checkouts', 'ph-git-branch', ['checkout', 'checkouts']],
      ['research', 'research', 'Research', 'ph-flask', ['research']],
      ['exploration', 'exploration', 'Exploration', 'ph-compass', ['exploration']],
      ['map-tools', 'tools', 'Map tools', 'ph-wrench', ['tool', 'tools']],
      ['peeves', 'peeves', 'Peeves', 'ph-smiley-angry', ['peeve', 'peeves']],
      ['docs', 'list', 'Docs inventory', 'ph-books', ['doc', 'docs']],
      ['glossary', 'glossary', 'Glossary', 'ph-book-open', ['glossary', 'term', 'terms']],
      ['comments', 'comments', 'Comments', 'ph-chat-centered-text', ['comment', 'comments']],
      ['tables', 'data', 'Tables', 'ph-table', ['table', 'tables']],
      ['registries', 'registries', 'Registries', 'ph-database', ['registry', 'registries']],
      ['attributes', 'attributes', 'Attributes', 'ph-tag', ['attribute', 'attributes']],
      ['public', 'public', 'Public', 'ph-globe', ['public']],
      ['names', 'names', 'Names', 'ph-signpost', ['name', 'names']],
    ].map(([id, tab, title, icon, prefix]) => {
      // The Docs inventory ('list') left the Map for the Context view on
      // 2026-12-06, and the DOCS sections followed on 2026-12-08; before this
      // row named its unit, goMap('docs') landed on the Map's front door.
      const context = tab === 'list' || DOCS.includes(tab);
      return { id, unit: tab === 'list' ? 'view/docs' : (context ? 'view/docs/' : 'map/') + tab, title, icon, prefix,
        sub: context ? 'Context' : 'Map', go: (S) => tab === 'list' ? S.goDocs?.('list') : S.goMap?.(tab) };
    }),
  ];
  const declare = () => {
    for (const { id, ...search } of ROWS) {
      window.ViewDeclarations.declare(id, { search: { kind: 'filter', ...search } });
    }
  };
  // A mark for each view that has no finder row above and no nav stop of
  // its own, so a drawing that shows views as marks (the Map's Structure and
  // Programs diagrams, a link's view chip) can tell them apart. Keyed by
  // ?view= key; the shell's viewIconOf reads it after ROWS.
  const ICONS = {
    shell: 'ph-browser', landing: 'ph-house-line', atlas: 'ph-layout', config: 'ph-gear-six', files: 'ph-folder-open',
    project: 'ph-folder-notch', program: 'ph-gauge', state: 'ph-database', calls: 'ph-scales', inquiries: 'ph-question',
    tasks: 'ph-check-square', tending: 'ph-plant', here: 'ph-monitor', app: 'ph-app-window', 'token-usage': 'ph-coins',
    rendered: 'ph-eye', waiting: 'ph-clock-countdown', search: 'ph-magnifying-glass', context: 'ph-book-open-text',
  };
  window.AppViews = { ROWS, ICONS };
  if (window.ViewDeclarations) declare();
  else (window.__viewDeclarationQueue = window.__viewDeclarationQueue || [])
    .push(...ROWS.map(({ id, ...search }) => [id, { search: { kind: 'filter', ...search } }]));
})();
