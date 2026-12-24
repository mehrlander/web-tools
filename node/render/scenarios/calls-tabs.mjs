// calls-tabs: the Calls view, or the Docs view's Held tab for CALLS_TAB=docs
// (its Docs tab until 2026-12-06), on a fixed set of user calls written here, so a
// shot of any tab shows the same rows on any checkout, with or without
// web-tools-private beside it. The registry's tree and blobs are answered from
// CALLS below; GitHub's PR, check and compare reads are answered 404, as in
// calls-docs.mjs, so the facts they would add stay empty.
//
//   npm run shot -- app/index.html --script node/render/scenarios/calls-tabs.mjs \
//     --out node/.preview/calls-docs.png --width 1400 --height 900
//   CALLS_TAB=decision | merge | other picks the Calls tab; docs, the
//   default, opens the Docs view's Held tab;
//   CALLS_GROUP=branch groups the Docs list by branch.
//
// The documentation calls name a SKILL.md, a folder README, a root CLAUDE.md
// and README and plain files, on two branches and in two repos, so every
// labelling rule and both groupings have a row.
const TAB = process.env.CALLS_TAB || 'docs';
const GROUP = process.env.CALLS_GROUP || '';
const WT = 'mehrlander/web-tools', A = WT + '@claude/fixture-skills:', B = WT + '@claude/fixture-node:';
const at = (d, h) => `2026-12-0${d}T${String(h).padStart(2, '0')}:00:00+00:00`;
const doc = (slug, file, question, edits, extra = {}) => ({ kind: 'documentation', slug, file, question, base: 'main',
  edits: edits.map(([from, to]) => ({ from, to, why: 'fixture' })), ...extra });
const CALLS = [
  doc('skill-new', A + 'skills/user-calls/SKILL.md', 'Approve the new user-calls skill?', [], { new: true, name: 'The user-calls skill' }),
  doc('skill-edit', A + 'skills/design-sprint/SKILL.md', 'Link the user-calls skill from the sprint\'s last phase?',
    [['Close the sprint.', 'Close the sprint and file the pick as a user call.']]),
  doc('doc-craft', A + 'skills/doc-craft/SKILL.md', 'Name the call that carries a document edit?',
    [['goes to the owner', 'goes to the owner as a user call'], ['Revise on request.', 'Revise on request, then refile.']]),
  doc('peeves-list', A + 'skills/agents/peeves-critic.md', 'Add three placeholder words to the look-for list?',
    [['look for: stuff', 'look for: stuff, thing, whatever, something']]),
  doc('node-readme', B + 'node/README.md', 'Add the peeves leg to the refresh table?',
    [['| a | b | c |', '| a | b | c |\n| peeves.json | npm run peeves-csv | peeves.csv |']]),
  doc('root-claude', B + 'CLAUDE.md', 'Point the showing section at one render-link command?',
    [['Run each mechanism.', 'Run `npm run session-render-links`.']]),
  doc('root-readme', B + 'README.md', 'Say what the pre-build is in one line?', [['The build.', 'The pre-build: lib/ in one file.']]),
  doc('app-doc', B + 'docs/a-much-longer-document-name-that-has-to-wrap-somewhere.md', 'Does a long name wrap without pushing the facts off the row?',
    [['old', 'new']]),
  doc('private-readme', 'mehrlander/web-tools-private@claude/fixture-registry:user-calls/README.md', 'Approve the registry README?', [], { new: true }),
  { kind: 'decision', slug: 'gemini-md', name: 'GEMINI.md', question: 'Add GEMINI.md as written?', recommend: 'Add it',
    why: 'the other agent otherwise never sees the errand format', options: ['Add it', 'Not now'], size: 'XS', confidence: 'firm', reversible: true },
  { kind: 'decision', slug: 'presentation', name: 'Call Presentation',
    question: 'Present user calls by your act on the page, each linked to its inquiry record, rather than by the kind of call that filed it?',
    recommend: 'Present by act', why: 'the act is what you look for', options: ['Present by act', 'Keep by kind'], size: 'M', confidence: 'lean', reversible: true },
  { kind: 'decision', slug: 'unnamed', question: 'Keep the quotes of your words in the public policy table?', options: ['Keep', 'Move them'] },
  { kind: 'merge', slug: 'merge-773', pr: 'mehrlander/home#773', name: 'Spend Names Its Table', question: 'Merge home #773?',
    effect: 'The Spend view\'s sidebar names the table its figures come from.', options: ['Merge', 'Message'],
    shipped: [{ kind: 'fixed', head: 'Spend\'s table list', old: 'omitted the table it reads', new: 'lists it first' }], loose: [] },
  { kind: 'merge', slug: 'merge-874', pr: WT + '#874', question: 'Merge web-tools #874?', options: ['Merge', 'Message'], shipped: [], loose: [] },
  { kind: 'pick', slug: 'finds-row', question: 'Which form should a Finds row take?', brief: 'Eight ways to show where an ask was made.' },
  { kind: 'pick', slug: 'comment-picks', question: 'Which ways of showing code comments are worth pursuing?', brief: 'Six sketches.' },
].map((c, i) => ({ schema: 'user-call/1', id: 'fixture0-' + c.slug, session: 'fixture0', status: 'open', created: at(1 + (i % 3), 1 + i), ...c }));

const UNSERVED = /\/repos\/[^/]+\/[^/]+\/(pulls|compare|commits\/[^/]+\/check-runs|issues)(\/|\?|$)/;
const REG = '/repos/mehrlander/web-tools-private/git/';
export default async (page) => {
  const blobs = new Map(CALLS.map((c, i) => ['f1' + String(i).padStart(38, '0'), JSON.stringify(c)]));
  await page.route('https://api.github.com/**', (route) => {
    const u = new URL(route.request().url()), p = u.pathname;
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (p.startsWith(REG + 'trees/main:user-calls') || p.startsWith(REG + 'trees/main%3Auser-calls')) {
      return json({ sha: 'f0', truncated: false, tree: [...blobs.keys()].map((sha, i) => ({ path: CALLS[i].id + '.json', type: 'blob', sha, mode: '100644' })) });
    }
    const b = p.startsWith(REG + 'blobs/') && blobs.get(p.slice((REG + 'blobs/').length));
    if (b) return route.fulfill({ status: 200, contentType: 'application/vnd.github.raw', body: b });
    if (UNSERVED.test(p + '/')) return json({ message: 'Not Found' }, 404);
    return route.fallback();
  });
  await page.waitForFunction(() => window.__app && window.Alpine && window.UserCalls, null, { timeout: 30000 });
  await page.evaluate(async (group) => {
    window.TOKEN = 'local-preview';
    await window.UserCalls.list({ token: window.TOKEN, fresh: true }).catch(() => []);
    await window.__app.loadWaitingCount?.();
    if (group) window.__app.waitingGroup = group;
  }, GROUP);
  await page.evaluate(([tab, group]) => window.__app.goWaiting('', tab, '', group || undefined), [TAB, GROUP]);
  await page.waitForSelector(TAB === 'docs' ? '[data-waiting-docs] [data-docs-row]' : '[data-waiting-call]', { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(3000);
  await page.evaluate(() => console.log('CALLS ' + JSON.stringify({ search: location.search,
    rows: [...document.querySelectorAll('[data-docs-row] [data-part="title"], [data-waiting-call]')].slice(0, 20).map((e) => e.textContent.replace(/\s+/g, ' ').trim().slice(0, 60)),
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth })));
};
