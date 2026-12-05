// Shell surfaces no route declares, as UI units: the dock, a row of the DOCKS
// table in app/index.html, and the FAB bottom panel's Recent tab, a tab of the
// panel in lib/alpineComponents/fab.js. node/ui-units.mjs adds them to
// units.csv so the New badge (data/new-material.csv) can name them, and
// node/test/ui-units-coverage.test.mjs admits them without an address, since
// neither has one of its own.
export const SHELL_SURFACES = [
  { unit: 'web-tools:shell/dock', kind: 'overlay', view: 'shell', tab: '', label: 'Dock',
    ring_basis: 'DOCKS in app/index.html', files: 'app/index.html', attribution: 'shell' },
  { unit: 'web-tools:fab/recent', kind: 'tab', view: 'fab', tab: 'recent', label: 'FAB: Recent',
    ring_basis: 'the bottom panel tabs in lib/alpineComponents/fab.js', files: 'lib/alpineComponents/fab.js', attribution: 'declared' },
];
