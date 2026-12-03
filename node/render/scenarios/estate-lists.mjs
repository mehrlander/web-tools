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
//   pick=finds        put Finds on screen: each row an ask's trace (the asked capability)
//   form=new          open the new-list form
//   form=settings     open the settings form for the list on screen
//   done=1            turn on check-off for Aphorisms and check one item
//   open=1            open the list's second row for reading, as a tap does
//   row=N             with open=1, open row N (0-based) instead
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
    if (q.get('open')) data.toggleCreatedOpen(data.createdRows(data.createdList)[Number(q.get('row') || 1)]);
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
      // Finds as the registry holds it (lists/finds.json, 2026-12-03): two
      // entries finds.py logged with `hits`, drawn as rows, then a row for
      // each value of `found`, one with none, and backfilled asks.
      { path: 'lists/finds.json',
        header: { title: 'Finds', icon: 'binoculars', capabilities: ['asked'] },
        items: [
          {"id": "f-held-edits", "text": "Showing held edits on a document in the app", "note": "[held-edits-on-doc-zlv2yt](https://github.com/mehrlander/web-tools/blob/main/tracker/inquiries/held-edits-on-doc-zlv2yt.md), open; Content leads and has answered questions 1 and 2, questions 3 to 5 wait on the owner", "hits": [{"kind": "inquiry", "url": "https://github.com/mehrlander/web-tools/blob/main/tracker/inquiries/held-edits-on-doc-zlv2yt.md", "title": "Show a document's held edits on the document itself in the app"}, {"kind": "session", "url": "https://mehrlander.github.io/web-tools/pages/session.html#id=39b6c9ca", "title": "Content standing session"}], "session": "a5dce315", "created_at": "2026-12-03T02:17:39.699Z", "ask": "Do we have a session or inquiry focused on how to show holding branch edits in the live app, similar to how we were moving with variants? What's the status of it?", "asked": {"title": "Search and App Finder Improvements and Commit Index Proposal", "standing": "Search"}, "found": "open"},
          {"id": "f-link-drop", "text": "Dropping links onto the app", "note": "[Content session](https://mehrlander.github.io/web-tools/pages/session.html#id=39b6c9ca) led it; [#1705](https://github.com/mehrlander/web-tools/pull/1705) and [#1711](https://github.com/mehrlander/web-tools/pull/1711) merged 12/2", "session": "a5dce315", "created_at": "2026-12-02T22:04:34.000Z", "ask": "Do you see which session was working on drag and drop of links onto the app?", "asked": {"title": "Search and App Finder Improvements and Commit Index Proposal", "standing": "Search"}, "found": "landed", "hits": [{"kind": "session", "url": "https://mehrlander.github.io/web-tools/pages/session.html#id=39b6c9ca", "title": "Content session"}, {"kind": "pr", "url": "https://github.com/mehrlander/web-tools/pull/1705", "title": "Open a dropped link to a Web Tools address in place"}, {"kind": "pr", "url": "https://github.com/mehrlander/web-tools/pull/1711", "title": "Take a link dropped on a framed page"}]},
          {"id": "f-concerns", "text": "Areas recast as concerns", "note": "[Discovery session](https://mehrlander.github.io/web-tools/pages/session.html#id=8873f981): outline only in chat", "found": "chat", "session": "a5dce315", "asked": {"title": "Search and App Finder Improvements and Commit Index Proposal", "standing": "Search"}, "created_at": "2026-12-01T22:58:52.000Z", "ask": "Which session looked at recasting areas as concerns within programs?"},
          {"id": "f-list-table", "text": "Merging Sessions List and Table", "note": "[Content's inquiry](https://github.com/mehrlander/web-tools/pull/1630), since merged", "found": "landed", "session": "a5dce315", "asked": {"title": "Search and App Finder Improvements and Commit Index Proposal", "standing": "Search"}, "created_at": "2026-12-01T22:58:06.000Z", "ask": "Where did we address combining the Sessions List and Table tabs? Is there an inquiry?"},
          {"id": "f-basho", "text": "The Bashō frog persona", "note": "[Proposed](https://mehrlander.github.io/web-tools/pages/session.html#id=f701fa79) 11/14, [dropped](https://github.com/mehrlander/web-tools/pull/1413) 11/21", "found": "dropped", "session": "a5dce315", "asked": {"title": "Search and App Finder Improvements and Commit Index Proposal", "standing": "Search"}, "created_at": "2026-12-01T21:23:48.000Z", "ask": "Where did we talk about a frog persona named Bashō?"},
          {"id": "f-bf-28cc5a0f", "text": "Session detail caption work", "session": "28cc5a0f", "asked": {"title": "Turn Detail Page, Caption Glyphs, Inquiry View, and Compaction", "standing": "Sessions"}, "created_at": "2026-11-28T19:03:45.239Z", "ask": "I will look at what you did there. I just have a quick question, which is that I know that I have discussed here somewhere the topic of our session detail caption. And like the last one shows that a message was prompted by agent message. And we had sessions that we focused on possibly using like icons, emojis or something to shorten that so it doesn't become so long. Like the word agent message, it's just 2 words, but in the context of our session detail caption, that takes a lot of space and ends up causing stuff to wrap awkwardly in a way that we don't want. So can you just help find the sessions that focused on that and identify whether they're sitting open and haven't landed? And I don't know that I want to adopt whatever exactly they had, but I would like to look at it and maybe you would make a recommendation for it.", "backfill": true},
          {"id": "f-bf-39b6c9ca", "text": "Peek and prove in the FAB", "note": "Closest: the [FAB docs worker](https://mehrlander.github.io/web-tools/pages/session.html#id=5668fdee), merged in [#1402](https://github.com/mehrlander/web-tools/pull/1402)", "found": "none", "session": "39b6c9ca", "asked": {"title": "Skills, Documentation Staging, and Lists View", "standing": "Content"}, "created_at": "2026-11-28T04:53:53.636Z", "ask": "There was a session possibly focused on combining peek and prove as offered in the FAB context menu. Can you find where that sits? I'm not sure if we've also discussed idea that it would hold the commenting functionality (the footer drawer in contrast to the main fab sidebar). Also have we said if one program owns the web tools app in some general sense?", "backfill": true},
          {"id": "f-bf-849b6867", "text": "Related-work channels diagram", "note": "[Map's Harness tab](https://mehrlander.github.io/web-tools/app/?view=map&tab=set&setintent=gemini-errand) and the [Harness map prototype](https://mehrlander.github.io/web-tools/docs/prototypes/harness-map.html)", "found": "landed", "session": "849b6867", "asked": {"title": "Process-Improvement Alignment, Harness Evaluation, and Walkthrough FAB Consolidation"}, "created_at": "2026-11-24T16:51:38.269000Z", "ask": "Okay, let's see. So, I've found recently that I kind of need to build diagrams to make sense of this stuff. So, do we have a diagram on the repository that addresses the channels for related work the way it currently sits? I think we do. Can you find what we have? I mean, I don't know if it's exactly on point for how we would address what we have here, but I think I sort of want to map out current state, future state, which is sort of a new idea that I think we could use more effectively.", "backfill": true},
          {"id": "f-bf-c35df1c1", "text": "Starkening questions", "note": "The [CEM submittal session](https://mehrlander.github.io/web-tools/pages/session.html#id=b601bd6e), three prompts on 11/17", "found": "chat", "session": "c35df1c1", "asked": {"title": "House Policies, Facets Skill, and Writing Rules Cleanup"}, "created_at": "2026-11-21T22:44:32.687Z", "ask": "Decision rights is the wrong idea. I recently had a session that discussed the tendency to starken questions, gravitate toward binary thinking, gravitate away from holding uncertainty. AI seems to have a strong tendency to harden views. Can you find that discussion in recent session logging?", "backfill": true},
          {"id": "f-bf-267fa91d", "text": "Unlanded art of memory work", "note": "Gemini's [art-of-memory#3](https://github.com/mehrlander/art-of-memory/pull/3), open as of 11/19", "found": "open", "session": "267fa91d", "asked": {"title": "Art of Memory Tools, Emoji Finder, and Estate Page Catalog"}, "created_at": "2026-11-19T18:42:19.265Z", "ask": "Do we have unlanded work for art of memory? Possibly Gemini said it has some. Is it on repo or maybe it's even local. I was thinking about an idea that would associate emojis with concepts and ideas something that would help me find an emoji by topic or keyword and associations and so on.", "backfill": true},
          {"id": "f-bf-c915d6b2", "text": "Balancing lines", "note": "A [session of 8/31](https://mehrlander.github.io/web-tools/pages/session.html#id=24b36422) added it in [#555](https://github.com/mehrlander/web-tools/pull/555); [#1230](https://github.com/mehrlander/web-tools/pull/1230) removed it", "found": "dropped", "session": "c915d6b2", "asked": {"title": "Bold Tend Pass, Doc Pruning, and Removing Line Balancing"}, "created_at": "2026-11-07T13:26:44.332Z", "ask": "I think I hate balancing lines. Where did it say we want that?", "backfill": true},
          {"id": "f-bf-5b1e176c", "text": "Acronyms session", "note": "The [acronym session](https://mehrlander.github.io/web-tools/pages/session.html#id=71b7ac2a), landed in [home#823](https://github.com/mehrlander/home/pull/823)", "found": "landed", "session": "5b1e176c", "asked": {"title": "Branch-Tracking Toss Render Links and Repo Address Consolidation"}, "created_at": "2026-10-20T18:02:08.104Z", "ask": "I recently had a session looking at acronyms. Can you find it? Did it land? Then I'd like to come back to the question of why we have four places that parse these addresses.", "backfill": true},
        ] },
    ],
  });
  await page.waitForTimeout(600);
}
