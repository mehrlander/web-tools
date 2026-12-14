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
// `kind` is the search's shape, read off the view's coded pattern: 'filter'
// narrows the list on screen as typed, 'query' runs a search on submit.
// Refreshes are declared by the views' own components when they mount, and by
// the shell for the views whose crawl caches it keeps (VIEW_CACHES).
(function () {
  const ROWS = [
    { id: 'sessions', title: 'Sessions', icon: 'ph-chat-circle-text', prefix: ['session', 'sessions'],
      go: (S) => S.goSessions?.(), inline: true },
    { id: 'branches', title: 'Branches', icon: 'ph-git-branch', prefix: ['branch', 'branches'], go: (S) => S.goBranches?.() },
    { id: 'writes', title: 'Writes', icon: 'ph-git-commit', prefix: ['write', 'writes', 'commit', 'commits'], go: (S) => S.goWrites?.() },
    { id: 'chats', title: 'Chats', icon: 'ph-chats', prefix: ['chat', 'chats'], go: (S) => S.goChats?.() },
    { id: 'local', title: 'Local conversations', icon: 'ph-laptop', prefix: ['local'], go: (S) => { S.sessionTab = 'local'; S.goSessions?.(); } },
    { id: 'pages', title: 'Pages', icon: 'ph-squares-four', prefix: ['page', 'pages'], go: (S) => S.goPages?.() },
    { id: 'search', title: 'Search', icon: 'ph-magnifying-glass', prefix: ['search'],
      go: (S, q) => S.goSearch?.(q ? { q } : undefined), seeds: true },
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
      ['docs', 'docs', 'Docs inventory', 'ph-books', ['doc', 'docs']],
      ['glossary', 'glossary', 'Glossary', 'ph-book-open', ['glossary', 'term', 'terms']],
      ['comments', 'comments', 'Comments', 'ph-chat-centered-text', ['comment', 'comments']],
      ['tables', 'data', 'Tables', 'ph-table', ['table', 'tables']],
      ['registries', 'registries', 'Registries', 'ph-database', ['registry', 'registries']],
      ['attributes', 'attributes', 'Attributes', 'ph-tag', ['attribute', 'attributes']],
      ['public', 'public', 'Public', 'ph-globe', ['public']],
      ['names', 'names', 'Names', 'ph-signpost', ['name', 'names']],
    ].map(([id, tab, title, icon, prefix]) => ({ id, title, icon, prefix, sub: 'Map', go: (S) => S.goMap?.(tab) })),
  ];
  const declare = () => {
    for (const { id, ...search } of ROWS) {
      window.ViewDeclarations.declare(id, { search: { kind: id === 'search' ? 'query' : 'filter', ...search } });
    }
  };
  window.AppViews = { ROWS };
  if (window.ViewDeclarations) declare();
  else (window.__viewDeclarationQueue = window.__viewDeclarationQueue || [])
    .push(...ROWS.map(({ id, ...search }) => [id, { search: { kind: id === 'search' ? 'query' : 'filter', ...search } }]));
})();
