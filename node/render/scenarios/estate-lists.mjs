// screenshot.mjs interaction scenario: the Lists view on a created list
// (kits/lists.js), every list's tab above it.
//
//   npm run shot -- app/index.html --query "view=lists" \
//     --script node/render/scenarios/estate-lists.mjs --width 1280 --height 1100
//
// The Lists view is token-gated and this renderer holds no token, so the seed
// flips `authed` and plants every list straight into the component, as
// ping.mjs does. What the pixels prove: the tab row, the created lists after
// its hairline, each tab carrying the list's own icon, title and count, the +
// pill, the jump-over and settings glyphs for the list on screen, and rows of
// text with a note under them.
//
// Query switches, read from the page's own query string:
//   pick=words        put Useful words and phrases on screen (default Aphorisms)
//   pick=peeves       put Peeves on screen, a list that shows its ids
//   pick=finds        put Finds on screen, notes carrying links
//   form=new          open the new-list form
//   form=settings     open the settings form for the list on screen
//   done=1            turn on check-off for Aphorisms and check one item
//   open=1            open the list's second row for reading, as a tap does
const h = (n) => new Date(Date.now() - n * 36e5).toISOString();

// The switches are read from the shot's own --query, since the app rewrites
// its address on boot and drops keys it does not know.
const argQuery = () => {
  const i = process.argv.indexOf('--query');
  return i > 0 ? process.argv[i + 1] : '';
};

export default async function (page) {
  await page.waitForSelector('[x-data*="estate"]', { timeout: 15000 });
  await page.waitForTimeout(1200);
  await page.evaluate(async (seed) => {
    if (!window.Lists && window.gh?.load) await window.gh.load('kits/lists.js');
    const q = new URLSearchParams(seed.query);
    const data = Alpine.$data(document.querySelector('[x-data*="estate"]'));
    data.authed = true;
    data.hasToken = () => true;
    data.armPingPoll = () => {};
    data.todoLoading = data.jotLoading = data.pinLoading = data.createdLoading = data.pingLoading = false;
    data.pinItems = seed.pins;
    data.todoItems = seed.todos;
    data.jotItems = seed.jots;
    data.pingItems = [];
    const lists = seed.lists.map(l => ({ ...window.Lists.describe(l.path, l.header), header: l.header, items: l.items }));
    if (q.get('done')) {
      const a = lists.find(l => l.path === 'lists/aphorisms.json');
      a.header = { ...a.header, capabilities: ['done'] };
      Object.assign(a, window.Lists.describe(a.path, a.header));
      a.items[0] = { ...a.items[0], done: true, done_at: new Date().toISOString() };
    }
    data.createdLists = lists;
    const pick = { words: 'useful-words-and-phrases', peeves: 'peeves', finds: 'finds' }[q.get('pick')];
    window.__shell.goListsTab(pick || 'aphorisms');
    await new Promise(r => setTimeout(r, 0));
    if (q.get('form') === 'new') { data.openCreatedNew(); data.createdNewTitle = 'Groceries'; data.createdNewIcon = 'shopping-cart'; }
    if (q.get('form') === 'settings') data.toggleCreatedSettings();
    if (q.get('open')) data.toggleCreatedOpen(data.createdRows(data.createdList)[1]);
    await new Promise(r => setTimeout(r, 500));
  }, {
    query: argQuery(),
    pins: [
      { id: 'p1', target: 'mehrlander/home:chron/2026/08/2026-08-07-merge-methods-and-ancestry.md',
        title: 'Merge methods and ancestry',
        note: 'Which merges keep the tip as a main ancestor, and where landing evidence lives.', group: 'Git', created_at: h(2) },
      { id: 'p2', target: 'mehrlander/web-tools:docs/loader.md', title: 'The loader contract', group: 'Git', created_at: h(30) },
    ],
    todos: [
      { id: 't1', text: 'Reply to Adam', done: false, created_at: h(50) },
      { id: 't2', text: 'Refresh the app thumbnail', done: false, created_at: h(20) },
    ],
    jots: [
      { id: 'j1', text: 'A "critical juncture": maybe that is where you want a hook', created_at: h(26) },
      { id: 'j2', text: 'AI gives overwhelming amounts of information to consider.', created_at: h(3) },
    ],
    lists: [
      { path: 'lists/useful-words-and-phrases.json',
        header: { title: 'Useful words and phrases', icon: 'book-open-text' },
        items: [
          { id: 'l1', text: 'appurtenance', note: 'Something that belongs to a larger thing as an accessory. In property law, a right or structure attached to land that passes with it.', created_at: h(40) },
          { id: 'l2', text: 'elegant variation', note: 'Replacing a word with a synonym to avoid repeating it, which leads the reader to ask whether a second thing is meant. H. W. Fowler (1926).', created_at: h(30) },
          { id: 'l3', text: 'no-negation', note: 'Negation carried by "no" inside a noun phrase rather than by "not" on the verb. Gunnel Tottie (1991).', created_at: h(20) },
        ] },
      { path: 'lists/aphorisms.json',
        header: { title: 'Aphorisms', icon: 'quotes' },
        items: [
          { id: 'l4', text: 'Testing beats guessing.', note: 'When a question can be settled by running a check, run it instead of reasoning toward the likely answer.', created_at: h(10) },
          { id: 'l5', text: 'Reducing documentation is a virtue.', created_at: h(5) },
        ] },
      { path: 'lists/peeves.json',
        header: { title: 'Peeves', icon: 'prohibit', show_id: true, edit: 'propose' },
        items: [
          { id: 'P01', text: 'Documentation bloat', note: 'Instructions growing through rationale, excess detail, history and comments that explain readable code.' },
          { id: 'P04', text: 'Chat style', note: 'Carefully avoid the informal voice of online writing. The best model is a statement of facts from a legal brief: short, crisp sentences, using common terms in their most basic sense.' },
          { id: 'P05', text: 'Vague writing', note: 'Claims a reader cannot check, unnamed subjects and pronouns whose referent is unclear.' },
          { id: 'P30', text: 'Unasked documentation edits' },
        ] },
      { path: 'lists/finds.json',
        header: { title: 'Finds', icon: 'binoculars' },
        items: [
          { id: 'f-concerns', text: 'Areas recast as concerns', note: '[Discovery session](https://mehrlander.github.io/web-tools/pages/session.html#id=8873f981): outline only in chat', created_at: h(4) },
          { id: 'f-list-table', text: 'Merging Sessions List and Table', note: "[Content's inquiry](https://github.com/mehrlander/web-tools/pull/1630), not yet on main", created_at: h(5) },
          { id: 'f-release-button', text: 'Calls view Release button', note: '[A worker](https://mehrlander.github.io/web-tools/pages/session.html#id=3485aecb) in [#1632](https://github.com/mehrlander/web-tools/pull/1632); label from [Alignment](https://mehrlander.github.io/web-tools/pages/session.html#id=c145e062)', created_at: h(6) },
          { id: 'f-basho', text: 'The Basho frog persona', note: '[Proposed](https://mehrlander.github.io/web-tools/pages/session.html#id=f701fa79) 11/14, [dropped](https://github.com/mehrlander/web-tools/pull/1413) 11/21', created_at: h(7) },
          { id: 'f-x', text: 'Where the session rail went', created_at: h(8) },
        ] },
    ],
  });
  await page.waitForTimeout(600);
}
