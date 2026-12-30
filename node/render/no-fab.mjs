// Styles for a picture without the floating button (the FAB). A page keeps no
// room for it (node/test/fab-no-clearance.test.mjs), and a picture that shows
// it over the page invites the reader of the picture to make some. The style
// lasts for the picture alone, reaches framed pages, and moves nothing.
export const NO_FAB = '[data-fab-wrap] { opacity: 0 !important; transition: none !important; }';
