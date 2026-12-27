// Shell surfaces no route declares, as UI units: the dock, a row of the DOCKS
// table in app/index.html, and the FAB floor panel's New tab (its unit id keeps
// `recent`, the tab's name until 2026-12), drawn by lib/kits/fab-new.js. node/ui-units.mjs adds them to
// units.csv, and node/test/ui-units-coverage.test.mjs admits them without an
// address, since neither is a view.
export const SHELL_SURFACES = [
  { unit: 'web-tools:shell/dock', kind: 'overlay', view: 'shell', tab: '', label: 'Dock',
    ring_basis: 'DOCKS in app/index.html', files: 'app/index.html', attribution: 'shell' },
  { unit: 'web-tools:fab/recent', kind: 'tab', view: 'fab', tab: 'recent', label: 'FAB: New',
    address: '?floor=new',
    ring_basis: 'the floor panel tabs in lib/alpineComponents/fab.js', files: 'lib/kits/fab-new.js', attribution: 'declared' },
];
