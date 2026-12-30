// The Waiting view (lib/alpineComponents/waiting.js) answering a call where
// it is read: the detail container's header (status read from GitHub), body
// (what the answer rests on) and footer (the answers), and the same cards in
// the deck takeover, mounted against stub user calls, a stub GitHub and a stub
// of the call page's helpers, so what would be written and read is seen.

import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, runLib, startAlpine } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const CALLS = [
  { id: 's1-merge-7', kind: 'merge', pr: 'acme/widget#7', session: 'aaaa1111', question: 'Merge widget #7?', created: '2026-10-06T06:00:00Z',
    shipped: [{ kind: 'fixed', head: 'Spend list', old: 'omitted a table', new: 'lists it',
                proof: { kind: 'file', ref: 'acme/widget@b:app.html' } }],
    loose: ['Look at one preset first'], effect: 'The sidebar names its table.',
    materials: [{ kind: 'pr', ref: 'acme/widget#7', label: 'The PR' }, { kind: 'file', ref: 'acme/widget@b:app.html' },
                { kind: 'file', ref: 'acme/widget@main:docs/why.md', label: 'Why' }],
    _repo: 'me/store', _ref: 'main', _path: 'user-calls/s1-merge-7.json', answers: [], open: true },
  { id: 's1-close-two', kind: 'decision', session: 'bbbb2222', question: 'Close two PRs?', brief: 'b', options: ['Keep some', 'Close all'],
    recommend: 'Close all', why: 'w', created: '2026-10-06T05:00:00Z',
    materials: [{ kind: 'pr', ref: 'acme/widget#1' }, { kind: 'pr', ref: 'acme/widget#2' }, { kind: 'pr', ref: 'acme/widget#3' }],
    _repo: 'me/store', _ref: 'main', _path: 'user-calls/s1-close-two.json', answers: [], open: true },
];
const posted = [];

const { window } = makeWindow({ html: `<!doctype html><html><body><div id="w" x-data="waiting()"></div></body></html>` });
window.TOKEN = 'tkn';
// jsdom has no CSS.escape; the view uses it to find the selected row.
window.CSS = globalThis.CSS = { escape: (x) => String(x).replace(/["\\]/g, '\\$&') };
window.__app = { waitingCount: 2 };
// The store's short-id index: a row is [short, at, ask, claude.ai session id].
const MENU = { recent: [['aaaa1111', '2026-10-06T06:00:00Z', 'ask', 'session_01AAA']], branches: {} };
// GitHub as the header and the since-filed counts read it. The call's PR is a
// clean draft with passing checks, and moved after the call (one commit and
// one comment after it, one of each before); of the decision's three PRs one
// is open, one closed after the call, and one merged before it.
const PULLS = {
  7: { state: 'open', draft: true, mergeable_state: 'draft', head: { sha: 'abc', ref: 'claude/spend', repo: { full_name: 'acme/widget' } },
               changed_files: 1, additions: 1, deletions: 1 },
  1: { state: 'open' }, 2: { state: 'closed', merged_at: null, closed_at: '2026-10-06T09:00:00Z' },
  3: { state: 'closed', merged_at: '2026-10-01T00:00:00Z', closed_at: '2026-10-01T00:00:00Z' },
};
const CHECKS = { abc: [{ status: 'completed', conclusion: 'success' }] };
const COMMITS = [{ commit: { committer: { date: '2026-10-06T05:00:00Z' } } }, { commit: { committer: { date: '2026-10-06T07:00:00Z' } } }];
// The notes store: a tending finding that names the decision call among its
// subjects, Gemini agreeing with the call, and the owner's reply to Gemini.
const CALL_LOC = 'me/store:user-calls/s1-close-two.json';
const NOTES = [
  { id: 'nf1', at: '2026-10-06T05:10:00Z', author: 'claude/tend-pass', about: 'acme/widget#1', text: 'Its work landed in #9.',
    finding: { kind: 'superseded', subjects: ['acme/widget#1', CALL_LOC], why: 'w', next: 'n' } },
  // The pass's own update to that finding: a reply that carries `finding`.
  { id: 'nu1', at: '2026-10-06T06:00:00Z', author: 'claude/tend-pass', about: 'note:nf1', text: 'Closed with the call.',
    finding: { status: 'settled', subjects: ['acme/widget#1', CALL_LOC] } },
  { id: 'ng1', at: '2026-10-06T08:00:00Z', author: 'gemini', about: CALL_LOC, text: 'All three still hold.', vote: 'up' },
  { id: 'no1', at: '2026-10-06T09:00:00Z', author: 'me', about: 'note:ng1', text: 'Good.' },
];
const NOTES_AT = 'me/store:notes/notes.jsonl', TASK_AT = 'acme/widget:tracker/tasks/trim-ab12cd.md';
const lines = (rows) => rows.map((n) => JSON.stringify(n) + '\n').join('');
const task = (status) => '---\nid: x\nstatus: ' + status + '\n---\n# A task\n';
const gh = fakeGH({
  files: { 'me/store:state/session-menu.json': MENU, [NOTES_AT]: lines(NOTES), [TASK_AT]: task('in-progress'),
    'me/store:.web-tools.json': { programs: [] } },
  answers: {
    '/user': { login: 'owner' },
    'pulls/*': (r) => PULLS[r.path.slice(6)] || 404,
    'pulls/7/commits': (r) => COMMITS.slice((r.query.page || 1) * 100 - 100, (r.query.page || 1) * 100),
    'pulls/7/reviews': [{ submitted_at: '2026-10-01T00:00:00Z', state: 'APPROVED', user: { login: 'old' }, body: '' }],
    'issues/7/comments': [{ created_at: '2026-10-06T05:30:00Z' }, { created_at: '2026-10-06T08:00:00Z' }],
    'commits/*/check-runs': (r) => ({ check_runs: CHECKS[r.path.split('/')[1]] }),
    'commits': (r) => (r.query.path === 'docs/why.md' ? [{ sha: 'x' }] : []),
    'contents/errands/**': (r) => (r.method === 'GET' && !(`me/store@background:${r.path.slice(9)}` in gh.files) ? 404 : undefined),
  },
});
window.GH = gh.GH;
const addNote = (n) => { gh.files[NOTES_AT] += JSON.stringify(n) + '\n'; };
// The Gemini checks filed.
const saved = () => gh.writes.filter((w) => w.path.startsWith('errands/requests/'));
window.claudeMark = { svg: () => '<svg data-mark></svg>' };
window.UserCalls = { STORE: 'me/store', list: async () => CALLS, get: async () => null, inquiryRecord: () => null,
                     href: (c) => 'page#' + c.id, sessionHref: (c) => (c.session ? 'session#' + c.session : ''), fileKey: (f) => String(f || '') };
window.UserCallForm = {
  linkOf: (l) => ({ href: l.ref, label: l.label || l.ref, icon: 'ph-link' }),
  PR_TONE: {}, shipText: (x) => x.text || x.new, changeOf: () => ({ icon: 'ph-check', tone: '', label: 'Shipped' }),
};
runLib(window, 'lib/kits/call-answer.js');
window.CallAnswer.postAnswer = async (a) => { posted.push(a); return a.entry; };
const Alpine = await startAlpine(window, ['lib/alpine-bundle.js', 'lib/kits/swipe-deck.js', 'lib/kits/notes.js', 'lib/kits/findings.js', 'lib/kits/errands.js', 'lib/alpineComponents/waiting.js']);
const el = window.document.getElementById('w');
const data = Alpine.$data(el);
const tick = (ms = 20) => new Promise(r => setTimeout(r, ms));
for (let i = 0; i < 40 && (data.loadingCalls || data.loadingPending); i++) await tick(5);
data.markNear(); await tick(40);
const askedOnLoad = gh.requests.slice();
const q = (sel) => el.querySelector(sel);
// Select a call: the Calls view lists each kind under its own tab, so the
// tab follows the call's kind.
const pick = (id) => {
  const c = data.calls.find((x) => x.id === id);
  const t = c ? data.tabOf(c) : data.tab;
  data.tab = t; data.picked[t] = id;
};
// x-show hides on the next animation frame, so a fixed pause is a race on a
// slow runner; wait for the state itself, up to a second.
const until = async (ok) => { for (let i = 0; i < 50 && !ok(); i++) await tick(20); return ok(); };
const head = () => q('[data-waiting-head]');
const foot = () => q('[data-waiting-foot]');
const headButtons = () => [...head().querySelectorAll('button')].map((b) => b.getAttribute('aria-label')).sort();
const answerBtn = (o) => foot().querySelector('[data-waiting-answer-btn][data-option="' + o + '"]');

// Every case starts with both calls open and unanswered.
beforeEach(() => {
  for (const c of CALLS) { c.open = true; c.answers = []; }
  data.syncCount();
});

test('the header carries the PR, its checks and mergeability as read, the session mark, and no other way out', async () => {
  pick('s1-merge-7');
  await until(() => head().querySelector('[data-waiting-ci] i')?.className.includes('ph-check-circle'));
  assert.equal(head().querySelector('[data-waiting-pr]').textContent.trim(), '#7');
  assert.match(head().querySelector('[data-waiting-ci] i').className, /ph-check-circle/, 'CI passing on the head commit');
  assert.match(head().querySelector('[data-waiting-mergeable] i').className, /ph-pencil-simple-line/, 'a draft says so');
  assert.equal(q('[data-waiting-agent]').getAttribute('href'), 'https://claude.ai/code/session_01AAA');
  assert.ok(![...head().querySelectorAll('[data-waiting-open]')].length, 'no link out to the call page');
  pick('s1-close-two');
  await until(() => q('[data-waiting-agent]').style.display === 'none');
  assert.equal(q('[data-waiting-agent]').style.display, 'none', 'a session the index does not name gets no mark');
  pick('s1-merge-7'); await tick();
});

test('the footer\'s answer asks twice: the first tap reads Confirm and sends nothing', async () => {
  await until(() => answerBtn('Merge'));
  answerBtn('Merge').click(); await tick();
  assert.match(answerBtn('Merge').textContent, /Confirm/);
  assert.equal(posted.length, 0, 'one tap sends nothing');
});

test('the second tap writes Merge beside the call and comments it on the PR', async () => {
  pick('s1-merge-7'); data.armed = '';
  await until(() => answerBtn('Merge')?.textContent.trim() === 'Merge');
  answerBtn('Merge').click(); await until(() => /Confirm/.test(answerBtn('Merge').textContent));
  answerBtn('Merge').click(); await until(() => posted.length);
  assert.equal(posted.length, 1);
  const a = posted[0];
  assert.equal(a.path, 'user-calls/s1-merge-7.answers.jsonl');
  assert.equal(a.repo, 'me/store');
  assert.equal(a.entry.answer, 'Merge');
  assert.equal(a.pr.label, 'widget #7');
  assert.match(a.comment, /Answer: \*\*Merge\*\*/, 'the comment wakes the session watching the PR');
  assert.ok(!data.openCalls.some(c => c.id === 's1-merge-7'), 'the call leaves the open list');
  assert.equal(window.__app.waitingCount, 1);
});

test('a merge card\'s body holds what ships, what stays loose and the effect, and no material twice', async () => {
  const c = CALLS[0];
  data.showAnswered = true; pick(c.id); data.markNear(); await tick(60);
  assert.match(document.querySelector('[data-waiting-answered-toggle]').textContent, /\b1 answered\b/, 'the answered calls are counted');
  const card = el.querySelector('[data-waiting-detail-call][data-id="s1-merge-7"]');
  assert.ok(card, 'the card mounted');
  assert.equal(card.querySelector('[data-waiting-pr]'), null, 'the PR is in the header, not the body');
  assert.match(card.querySelector('[data-waiting-shipped]').textContent, /Spend list[\s\S]*omitted a table[\s\S]*lists it/);
  assert.match(card.querySelector('[data-waiting-loose]').textContent, /one preset/);
  assert.match(card.querySelector('[data-waiting-effect]').textContent, /names its table/);
  const mats = [...card.querySelectorAll('[data-waiting-materials] a')].map(a => a.textContent.trim());
  assert.deepEqual(mats, ['Why'], 'the PR is the chip and the proof sits on its line');
});

test('a decision is answered from the footer: the recommended option first, a note opened in place, two taps', async () => {
  pick('s1-close-two'); await tick(40);
  await until(() => answerBtn('Close all'));
  const opts = [...foot().querySelectorAll('[data-waiting-answer-btn]')].map(b => b.dataset.option);
  assert.deepEqual(opts, ['Close all', 'Keep some'], 'the recommendation leads');
  foot().querySelector('[data-waiting-note]').click();
  await until(() => foot().querySelector('[data-waiting-note-field] input'));
  assert.ok(foot().querySelector('[data-waiting-note-field] input'), 'the note opens in the footer, not a modal');
  data.notes['s1-close-two'] = 'keep #401';
  answerBtn('Keep some').click(); await tick();
  answerBtn('Keep some').click(); await tick(60);
  const a = posted.at(-1);
  assert.equal(a.entry.answer, 'Keep some');
  assert.equal(a.entry.note, 'keep #401');
  assert.equal(a.pr, null, 'no PR, so nothing is commented');
  assert.equal(a.path, 'user-calls/s1-close-two.answers.jsonl');
});

test('a decision filed as Take or Adjust offers both here, and says what it takes', async () => {
  const c = { id: 's1-take', kind: 'decision', open: true, question: 'Close it?', recommend: 'Close it' };
  assert.deepEqual([...data.answersOf(c)], ['Take', 'Adjust']);
  assert.equal(data.answerLabel(c, 'Take'), 'Take: Close it');
  assert.equal(data.answerClass(c, 'Take'), 'btn-primary', 'taking is the recommendation, drawn as one');
  assert.deepEqual([...data.answersOf({ ...c, recommend: '' })], [], 'with nothing recommended there is nothing to take');
  const a = { ...CALLS[1], id: 's1-adjust', options: null, answers: [], open: true };
  data.adjText['s1-adjust'] = 'half a thought';
  assert.equal(data.notes['s1-adjust'], undefined, 'text for an adjustment is not the note Take sends');
  data.tapAnswer(a, 'Adjust');
  assert.equal(data.adjOpen['s1-adjust'], true, 'Adjust opens its form and sends nothing');
  const n = posted.length;
  await data.answer(a, 'Adjust', ' ', 'return');
  assert.equal(posted.length, n, 'an adjustment without its note is not sent');
  assert.equal(a.open, true);
  await data.answer(a, 'Adjust', 'keep #1', 'return');
  assert.deepEqual({ ...posted.at(-1).entry, at: '' }, { answer: 'Adjust', then: 'return', note: 'keep #1', at: '' });
  assert.equal(a.open, false);
});

test('a brief that letters its options is read as options, the recommended one named', async () => {
  if (!window.InquiryRecords?.questionParts) await import('../../lib/kits/inquiry-records.js');
  await data.readBriefs();
  const c = { id: 's1-abc', kind: 'decision', open: true, recommend: 'B, or A for two', brief: 'Where? (A) In a file. (B) In a row.' };
  const b = data.briefOf(c);
  assert.deepEqual(b.options.map((o) => o.key), ['A', 'B']);
  assert.equal(b.rec, 'B');
  assert.match(data.rowLine(c), /^B, or A for two: In a row\.?$/);
  assert.equal(data.briefOf({ ...c, brief: 'No letters.' }).options.length, 0);
  const routed = 'Where? (A) In a file. (B) In a row. Route: owner.';
  assert.equal(data.briefOf({ ...c, brief: routed }).stem, routed, 'no word of the brief is lost');
});

test('what moved since filing is counted in the header, which has no refresh of its own', async () => {
  const merge = CALLS[0];
  await until(() => data.since['s1-merge-7']?.at && !data.since['s1-merge-7'].busy);
  assert.equal(data.movedCount(merge), 3, 'a commit and a comment after the call, and one named file changed');
  assert.match(data.sinceLine(merge), /Since it was filed .*: 1 commit, 1 comment on widget #7; 1 of 2 files changed\./);
  await until(() => data.since['s1-close-two']?.at);
  assert.match(data.sinceLine(CALLS[1]), /: 1 of its 3 PRs was closed or merged\. 1 of its 3 PRs is still open\./,
    'a PR merged before the call is not news');
  // A review after the call counts too, beside the old one that does not.
  const held = gh.answers['pulls/7/reviews'];
  gh.answers['pulls/7/reviews'] = [...held, { submitted_at: '2026-10-06T07:00:00Z', state: 'APPROVED', user: { login: 'new' }, body: '' }];
  const again = () => { delete data.since[merge.id]; return data.loadSince(merge); };
  await again();
  assert.match(data.sinceLine(merge), /: 1 commit, 1 comment, 1 review on widget #7;/);
  gh.answers['pulls/7/reviews'] = held; await again();
  assert.equal(data.prsLine(CALLS[1]), '1 of 3 PRs open');
  assert.deepEqual(headButtons(), ['Next', 'Open the branch in Activity', 'Previous', 'Swipe through these, full screen'], 'a reload is the refresh');
  assert.equal(head().querySelector('[data-waiting-gemini]'), null, 'asking Gemini is an action, so it is the footer\'s');
});

test('an unknown mergeability is read once more, past the cache, while GitHub works it out', async () => {
  const c = { id: 's1-unknown', kind: 'decision', pr: 'acme/widget#8', open: true };
  PULLS[8] = { state: 'open', draft: false, mergeable_state: 'unknown', head: { sha: 'def', ref: 'x', repo: { full_name: 'acme/widget' } } };
  CHECKS.def = [];
  data.RECHECK_MS = 10;
  await data.readFacts(c);
  assert.equal(data.facts[c.id].mergeable, 'unknown');
  PULLS[8] = { ...PULLS[8], mergeable_state: 'dirty' };
  await until(() => data.facts[c.id].mergeable === 'dirty');
  assert.equal(data.facts[c.id].mergeable, 'dirty');
  const asked = gh.requests.filter((r) => r.path === 'pulls/8');
  assert.equal(asked.at(-1).cache, 'no-store', 'the second read is not served from the cache');
  assert.equal(asked.length, 2, 'once more, not a loop');
  assert.equal(data.ciIcon(c), '', 'a PR with no checks at all draws no CI mark');
  assert.equal(data.mergeTip(c), 'Conflicts with main.', 'a decision\'s PR is a material: no promise about what Merge does');
});

test('the call in view rides in the address, so a reload lands back on it, once the reader has moved', async () => {
  const [merge, decision] = CALLS, was = [data.picked.decision, data.moved];
  window.__app.view = 'calls';
  const call = () => new URL(window.location.href).searchParams.get('item');
  data.moved = false;
  pick('s1-merge-7'); await tick(40);
  assert.equal(call(), null, 'a row the view selects on its own leaves the address bare');
  data.pickRow('s1-merge-7'); await until(() => call() === 's1-merge-7');
  assert.equal(call(), 's1-merge-7', 'a tap on the row selected already names it');
  pick('s1-close-two'); await until(() => call() === 's1-close-two');
  assert.equal(call(), 's1-close-two', 'it follows the selection');
  assert.equal(window.__app.waitingCall, 's1-close-two', 'the shell stamps it on its own navigations too');
  [data.picked.decision, data.moved] = was;
  delete window.__app.view;
});

test('the expander opens the deck takeover on the row in view, the status at the head of each card and the answers at its foot', async () => {
  data.showAnswered = false;
  const open = data.openCalls;
  pick(open[0].id); await tick();
  q('[data-waiting-full]').click();
  await until(() => data._deck);
  assert.ok(data._deck, 'the deck opened');
  const outside = (sel) => [...window.document.querySelectorAll(sel)].filter(x => !el.contains(x));
  await until(() => outside('[data-waiting-detail-call]').length);
  assert.ok(outside('[data-waiting-detail-call]').length, 'the card is drawn in the deck, outside the view');
  assert.ok(outside('[data-waiting-answer-btn]').length, 'the answers ride at the foot of the card');
  data._deck.close(); await until(() => !data._deck);
  assert.equal(data._deck, null);
});

test('a merge whose PR GitHub already merged offers nothing to merge, and conflicts are the header icon\'s alone', async () => {
  const c = CALLS[0];
  pick(c.id); await tick();
  data.facts[c.id] = { ...data.facts[c.id], state: 'open', mergeable: 'dirty' };
  await until(() => head().querySelector('[data-waiting-mergeable] i')?.className.includes('ph-warning-circle'));
  assert.match(data.mergeTip(c), /Conflicts with main\. Merge has the session resolve them first\./);
  assert.doesNotMatch(el.querySelector('[data-waiting-detail-call][data-id="s1-merge-7"]').textContent, /merge conflicts/i,
    'no line in the body repeats the icon');
  data.facts[c.id] = { ...data.facts[c.id], state: 'merged' };
  await until(() => foot().querySelector('[data-waiting-pr-done]'));
  assert.match(foot().textContent, /Already merged on GitHub/);
  assert.equal(answerBtn('Merge'), null, 'no Merge button for a merged PR');
});

test('a row says who recommends what and when, and a merge row carries its CI and mergeability', async () => {
  const [merge, decision] = CALLS;
  data.facts[merge.id] = { state: 'open', ci: 'passing', mergeable: 'clean', at: new Date().toISOString() };
  await until(() => el.querySelector('[data-waiting-row-status]')?.style.display !== 'none');
  assert.match(data.callLine(decision), /^Filed by session bbbb2222 recommends Close all · /, 'a session the index does not name is said as one');
  assert.match(data.callLine(merge), /^Filed by session aaaa1111 · /, 'no kind word: the icon says it');
  const row = el.querySelector('[data-waiting-call][data-key="call:s1-merge-7"]').parentElement;
  assert.match(row.querySelector('[data-waiting-row-status]').innerHTML, /ph-check-circle[\s\S]*ph-git-merge/);
});

test('a merge card opens its branch in Activity\'s takeover, from the container and from the deck', async () => {
  const [merge] = CALLS;
  pick(merge.id);
  await data.readFacts(merge, true);
  assert.match(data.prTip(merge), /#7: draft · CI passing · 1 file · \+1 −1$/, 'the tip says how the pull request stands');
  const opened = [];
  window.__app.openBranchSpec = (repo, name) => { opened.push(repo + '@' + name); return true; };
  const btn = () => head().querySelector('[data-waiting-branch]');
  await until(() => btn() && btn().style.display !== 'none');
  assert.equal(btn().dataset.titleTip, 'claude/spend', 'the tip names the branch');
  btn().click();
  assert.deepEqual(opened, ['acme/widget@claude/spend'], 'the shell opens the takeover');
  q('[data-waiting-full]').click();
  await until(() => data._deck);
  const inDeck = () => [...window.document.querySelectorAll('[data-waiting-detail-call][data-id="s1-merge-7"] [data-waiting-branch]')]
    .find((x) => !el.contains(x));
  await until(() => inDeck());
  inDeck().click();
  await until(() => !data._deck && opened.length === 2);
  assert.equal(data._deck, null, 'the deck closes first');
  assert.equal(opened[1], 'acme/widget@claude/spend', 'then the branch opens');
  data.facts[merge.id] = { ...data.facts[merge.id], branchRepo: 'someone/fork' };
  assert.equal(data.branchOf(merge), null, 'a fork\'s branch is outside the estate: no button');
});

test('a merge whose PR already merged is settled: out of the count, last in the list, and its line says so', async () => {
  const [merge, decision] = CALLS;
  data.facts[merge.id] = { ...data.facts[merge.id], state: 'merged' };
  data.syncCount();
  data.tab = 'merge';
  await until(() => el.querySelector('[data-waiting-settled-label]')?.style.display !== 'none');
  assert.deepEqual(data.waitingCalls.map((c) => c.id), ['s1-close-two'], 'only the decision waits');
  assert.equal(window.__app.waitingCount, 1, 'the badge counts what waits');
  assert.deepEqual(Array.from(data.listCalls, (c) => c.id), ['s1-close-two', 's1-merge-7'], 'the settled call sorts last');
  assert.match(data.callLine(merge), /^Filed by session aaaa1111 · merged on GitHub · /);
  assert.equal(data.whoTip(merge), 'Filed by session aaaa1111: "ask"', 'the line names the filing session by its first ask');
  assert.equal(data.whoTip(decision), 'Filed by session bbbb2222', 'a session the index does not hold is named by its id');
  data.facts[merge.id] = { ...data.facts[merge.id], state: 'open' };
  data.syncCount();
  assert.equal(window.__app.waitingCount, 2);
});

test('a call says what sort it is: its name in the row, its shape atop the card, and each dependency checked', async () => {
  const decision = CALLS[1];
  const named = { id: 's2-ghosts', kind: 'decision', session: 'aaaa1111', name: 'Nine Ghost PRs', question: 'Close nine PRs?',
    brief: 'b', options: ['Close all', 'Keep some'], recommend: 'Close all', why: 'landed', created: '2026-10-06T04:00:00Z',
    size: 'XS', confidence: 'firm', reversible: true,
    depends_on: ['acme/widget#3', 's1-close-two', 'acme/widget:tracker/tasks/trim-ab12cd.md'],
    _repo: 'me/store', _ref: 'main', _path: 'user-calls/s2-ghosts.json', answers: [], open: true };
  data.calls.push(named);
  await data.loadDeps(named);
  const keys = () => Array.from(data.shapeOf(named), (t) => t.key + ':' + t.label);
  assert.deepEqual(Array.from(data.depsOf(named), (d) => d.label + '=' + d.state),
    ['widget #3=merged', 'call s1-close-two=open', 'task trim-ab12cd=in-progress']);
  assert.equal(data.easy(named), false, 'firm, reversible and XS, but it waits, so not easy');
  assert.deepEqual(keys(), ['size:XS', 'conf:Firm', 'deps:Waits on 2']);
  assert.match(data.depsTip(named), /call s1-close-two: open; task trim-ab12cd: in-progress/);

  decision.open = false;
  gh.files[TASK_AT] = task('done');
  delete data.deps['acme/widget:tracker/tasks/trim-ab12cd.md'];
  await data.loadDeps(named);
  assert.equal(data.easy(named), true, 'with nothing left to wait on it is easy');
  assert.deepEqual(keys(), ['easy:Easy', 'size:XS', 'deps:All 3 met']);

  data.tab = 'decision';
  const row = () => el.querySelector('[data-waiting-call][data-key="call:s2-ghosts"]');
  await until(() => row());
  assert.equal(row().querySelector('.line-clamp-2').textContent, 'Nine Ghost PRs', 'the row shows the name');
  assert.equal(row().querySelector('.line-clamp-2').dataset.titleTip, 'Close nine PRs?', 'the question rides in its tip');
  const mark = () => row().parentElement.querySelector('[data-waiting-row-easy]');
  await until(() => mark().style.display !== 'none');
  assert.notEqual(mark().style.display, 'none', 'and the easy mark');
  pick('s2-ghosts');
  const card = () => el.querySelector('[data-waiting-detail-call][data-id="s2-ghosts"]');
  await until(() => card()?.querySelector('[data-shape="easy"]'));
  assert.equal(card().querySelector('[data-waiting-question]').textContent, 'Close nine PRs?', 'a named card states its question');
  assert.ok(card().querySelector('[data-shape="easy"]'), 'the shape line leads the card');

  data.calls.splice(data.calls.indexOf(named), 1);
});

test('a task link opens the task file at its ref, drawn as a task and named by its id', async () => {
  // The real link builder, in a window of its own: this file stubs it above.
  const { window: w2 } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
  await startAlpine(w2, ['lib/alpine-bundle.js', 'lib/alpineComponents/user-call-form.js']);
  const L = w2.UserCallForm.linkOf;
  const t = L({ kind: 'task', ref: 'example/notes:projects/budget-drs/tracker/tasks/grid-membership-cv0o2a.md' });
  assert.equal(t.href, 'https://github.com/example/notes/blob/main/projects/budget-drs/tracker/tasks/grid-membership-cv0o2a.md');
  assert.equal(t.label, 'grid-membership-cv0o2a');
  assert.equal(t.icon, 'ph-list-checks');
  assert.equal(t.kind, 'task');
  const at = L({ kind: 'task', ref: 'mehrlander/web-tools@dev:tracker/tasks/trim-ab12cd.md', label: 'Trim' });
  assert.equal(at.href, 'https://github.com/mehrlander/web-tools/blob/dev/tracker/tasks/trim-ab12cd.md', 'a ref is kept');
  assert.equal(at.label, 'Trim');
});

test('an address naming a call opens Waiting on it, and the address then follows the selection', async () => {
  data.setTab('merge');
  window.__app.waitingCall = 's1-close-two';
  window.document.dispatchEvent(new window.CustomEvent('web-tools:waiting-call', { detail: { id: 's1-close-two' } }));
  assert.equal(data.tab, 'decision', 'the Decisions tab, the call\'s kind');
  assert.equal(data.picked.decision, 's1-close-two', 'on that call');
  await until(() => window.__app.waitingCall === 's1-close-two');
  assert.equal(window.__app.waitingCall, 's1-close-two', 'kept as the call in view, never a stale one');
  data.focusCall('no-such-call');
  assert.equal(data.picked.decision, 's1-close-two', 'an unknown id moves nothing');
});

test('a call carries its notes and findings, a vote reaches the row, and a note is kept without answering', async () => {
  const decision = CALLS[1];
  await until(() => data.allNotes.length === 4);
  assert.ok(askedOnLoad.length && !askedOnLoad.some((r) => r.path === '/user'), 'no login read on load');
  assert.deepEqual(Array.from(data.noteRows(decision), (x) => x.n.id + '@' + x.d), ['nf1@0', 'ng1@0', 'no1@1'],
    'the finding naming it once, then Gemini, then the reply nested under Gemini');
  assert.equal(data.noteRows(decision)[0].n.finding.status, 'settled', 'the finding as its update left it');
  assert.match(data.callLine(decision), / · Gemini votes up /, 'who voted, which way, and when');
  assert.equal(data.whoOf('me'), 'You', 'the store\'s owner is the owner');
  assert.equal(data.whoOf('gemini'), 'Gemini');
  pick(decision.id);
  const card = () => el.querySelector('[data-waiting-detail-call][data-id="s1-close-two"]');
  await until(() => card()?.querySelectorAll('[data-waiting-note-row]').length === 3);
  assert.equal(card().querySelector('[data-waiting-note-row][data-vote="up"] .badge').textContent.trim(), 'Votes up');

  const answersBefore = posted.length;
  await data.saveNote(decision, '  Hold #2 a day.  ');
  assert.equal(gh.writes.filter((w) => w.path === 'notes/notes.jsonl').length, 1, 'one write to the notes store');
  const wrote = JSON.parse(gh.files[NOTES_AT].trim().split('\n').at(-1));
  assert.equal(wrote.about, CALL_LOC);
  assert.equal(wrote.author, 'owner');
  assert.equal(wrote.text, 'Hold #2 a day.');
  assert.equal(decision.open, true, 'a note answers nothing');
  assert.equal(posted.length, answersBefore, 'and writes no answer');
  await until(() => data.noteRows(decision).length === 4);
  assert.equal(data.noteRows(decision).at(-1).n.text, 'Hold #2 a day.');
});

test('the Gemini mark opens a form in the footer and files nothing; Ask files the check with the question', async () => {
  const merge = CALLS[0];
  data.facts[merge.id] = { ...data.facts[merge.id], state: 'open', ci: 'passing' };
  data.POLL_MS = 10;
  pick(merge.id); await tick(40);
  await until(() => foot().querySelector('[data-waiting-gemini]'));
  foot().querySelector('[data-waiting-gemini]').click();
  await until(() => foot().querySelector('[data-waiting-ask] textarea'));
  assert.ok(foot().querySelector('[data-waiting-ask] textarea'), 'the form opens in the footer, like the note');
  assert.equal(saved().length, 0, 'opening the form files nothing');
  data.questions[merge.id] = '  Is the preset still needed?  ';
  foot().querySelector('[data-waiting-ask-send]').click();
  await until(() => saved().length === 1);
  assert.equal(saved().length, 1, 'one request filed');
  const req = { ...saved()[0], data: saved()[0].value };
  assert.equal(req.repo, 'me/store');
  assert.match(req.path, /^errands\/requests\/daemon-\d{4}-\d{2}-\d{2}-call-check-[a-z0-9]+\.json$/);
  assert.equal(req.data.run.op, 'call-check');
  assert.equal(req.data.run.method, 'lenovo-daemon');
  assert.equal(req.data.run.venue, 'lenovo');
  assert.equal(req.data.run.args.call, 's1-merge-7');
  assert.equal(req.data.run.args.question, 'Is the preset still needed?', 'the question rides, trimmed');
  assert.match(req.data.title, /^Gemini question: /);
  assert.match(req.message, /^Ask Gemini about user call s1-merge-7/);
  const ev = req.data.run.args.evidence;
  assert.match(ev, /Its PR, acme\/widget#7/, 'the PR as read now');
  assert.match(ev, /CI passing/);
  assert.match(ev, /Commits since filing:\n- /, 'what moved since filing, one line each');
  assert.match(ev, /\n- acme\/widget:docs\/why\.md: changed since filing \(1 commit\)/);
  assert.match(ev, /\n- acme\/widget:app\.html: unchanged since filing/);
  await until(() => data.checks[merge.id]?.stage === 'sent');
  assert.equal(data.checks[merge.id].stage, 'sent');
  assert.equal(data.geminiBusy(merge), true, 'one check at a time');
  assert.equal(data.questions[merge.id], '', 'the box clears once the question is filed');

  addNote({ id: 'ngc1', at: new Date().toISOString(), author: 'gemini', about: 'me/store:user-calls/s1-merge-7.json',
               text: 'Merged already, so nothing is left to vote on.' });
  gh.files[`me/store@background:errands/results/${data.checks[merge.id].id}.json`] = { ok: true, message: 'Gemini: moot. Merged already.', closedAt: new Date().toISOString() };
  await until(() => data.checks[merge.id].stage === 'done');
  await until(() => data.allNotes.some((n) => n.id === 'ngc1'));
  assert.equal(data.noteRows(merge).at(-1).n.text, 'Merged already, so nothing is left to vote on.', 'the verdict reaches the card');
  assert.doesNotMatch(data.callLine(merge), /Gemini votes/, 'a moot call gets a note and no vote');
  assert.match(data.geminiTip(merge), /^Checked .*Gemini: moot\. Merged already\. Ask again/);

  await data.askGemini(merge, '   ');
  assert.equal(saved().length, 2);
  assert.equal('question' in saved()[1].value.run.args, false, 'an empty box asks the plain check, with no question field');
  assert.match(saved()[1].value.title, /^Gemini check: /);
});

test('a withdrawn vote leaves the row: an author\'s latest vote is the one that counts', async () => {
  const decision = CALLS[1];
  addNote({ id: 'ng2', at: '2026-10-06T10:00:00Z', author: 'gemini', about: CALL_LOC, text: 'Taken back.', vote: '' });
  await data.loadNotes();
  await until(() => data.allNotes.some((n) => n.id === 'ng2'));
  assert.doesNotMatch(data.callLine(decision), /Gemini votes/);
});


// &session=<short> (2026-12-02): the session page links each call
// here, holding the session's calls alone; a chip names the session, opens its
// page in this tab, and drops the filter.
test('a session filter keeps one session\'s calls in every tab, under a chip that drops it', async () => {
  const keep = data.calls;
  data.calls = [...keep, { id: 'cafe0001-mine', session: 'cafe0001', kind: 'decision', question: 'Mine?', open: true, answers: [],
                           _repo: 'me/store', _ref: 'main', _path: 'user-calls/cafe0001-mine.json' }];
  try {
    const chip = () => q('[data-waiting-session-chip]');
    await until(() => chip()?.style.display === 'none');
    assert.equal(chip().style.display, 'none', 'no filter, no chip');
    const all = data.openCalls.length;
    window.document.dispatchEvent(new window.CustomEvent('web-tools:waiting-session', { detail: { session: 'cafe0001' } }));
    await until(() => chip().style.display !== 'none');
    assert.equal(JSON.stringify(data.openCalls.map((c) => c.id)), '["cafe0001-mine"]');
    assert.equal(JSON.stringify(data.tabs.map((t) => [t.key, t.n]).filter(([k]) => k !== 'docs')), '[["you",1],["decision",1],["merge",0]]');
    assert.equal(chip().querySelector('[data-waiting-session-link]').getAttribute('href'), 'session#cafe0001');
    assert.ok(!chip().querySelector('[data-waiting-session-link]').target, 'the same tab');
    window.__app.waitingSession = 'cafe0001';
    chip().querySelector('[data-waiting-session-clear]').click();
    await until(() => chip().style.display === 'none');
    assert.equal(data.session, '');
    assert.equal(window.__app.waitingSession, '', 'the address drops it too');
    assert.equal(data.openCalls.length, all);
  } finally { data.calls = keep; data.session = ''; }
});

test('consultation shares notes with a call without requesting or recording an answer', async () => {
  const keep = data.calls, original = data.tab, count = posted.length;
  const consultation = { request: 'Review the plan', invitees: [{ to: 'Code', question: 'Which parts belong together?' }] };
  const rfc = { ...CALLS[1], id: 'a-review', _path: 'user-calls/a-review.json', purpose: 'consultation',
    consultation, related_inquiries: ['one-example-123abc'], open: true };
  try {
    data.calls = [rfc, { ...CALLS[1], open: true, consultation }];
    data.syncCount();
    assert.equal(window.__app.waitingCount, 2, 'All and the badge count a request for comment');
    assert.equal(data.callsOf('you', data.openCalls).length, 2);
    assert.equal(data.callsOf('decision', data.openCalls).length, 1);
    assert.equal(data.callsOf('comment', data.openCalls).length, 2);
    data.setTab('comment'); data.focusCall(rfc.id); data.markNear();
    await until(() => q('[data-copy-invitation]'));
    assert.equal(data.tab, 'comment');
    assert.equal(data.answersOf(rfc).length, 0);
    assert.ok(data.answersOf(data.calls[1]).length);
    await data.answer(rfc, 'Take');
    assert.equal(posted.length, count);
    await data.saveNote(rfc, 'Keep the views separate.');
    assert.equal(data.sendErr[rfc.id], '');
    assert.ok(data.allNotes.some(n => n.about === 'me/store:user-calls/a-review.json' && n.author && n.text === 'Keep the views separate.'));
    assert.ok(data.calls[0].open);
    data.focusCall(CALLS[1].id);
    assert.equal(data.tab, 'comment');
  } finally { data.calls = keep; data.setTab(original); data.syncCount(); }
});

test('a file is named by its repository and path, without the owner', () => {
  assert.equal(data.shortFile({ file: 'acme/widget:docs/why.md' }), 'widget/docs/why.md');
  assert.equal(data.shortFile({ file: 'docs/why.md' }), 'docs/why.md', 'a bare path stands as it is');
});

// ── By the reader's own taps and keys ───────────────────────────────────────
const words = (n) => n?.textContent.replace(/\s+/g, ' ').trim();
// These calls alone in the view, on the first, and the view put back after.
async function withCalls(calls, run) {
  const keep = data.calls, tab = data.tab, sent = posted.length;
  try {
    data.calls = calls.map((c) => ({ ...CALLS[1], answers: [], open: true, ...c, _path: 'user-calls/' + c.id + '.json' }));
    data.syncCount();
    data.setTab(data.tabOf(data.calls[0])); data.focusCall(calls[0].id); data.markNear();
    assert.ok(await until(() => data.cur?.c.id === calls[0].id), 'the first call on screen');
    await run(() => posted.slice(sent));
  } finally { data.setGroup(''); data.calls = keep; data.setTab(tab); data.syncCount(); }
}

test('Adjust in the footer opens on what to change, and Send carries it with what the session does next', () =>
  withCalls([{ id: 's2-adjust', options: null, recommend: 'Close it' }], async (sent) => {
    answerBtn('Adjust').click();
    const form = await (await until(() => foot().querySelector('[data-waiting-adjust]')), foot().querySelector('[data-waiting-adjust]'));
    const send = form.querySelector('[data-waiting-adjust-send]');
    assert.equal(send.disabled, true, 'nothing to send yet');
    const text = form.querySelector('textarea');
    text.value = 'keep the first'; text.dispatchEvent(new window.Event('input', { bubbles: true }));
    const back = [...form.querySelectorAll('[role=radio]')].find((b) => b.getAttribute('aria-checked') === 'false');
    back.click();
    await until(() => back.getAttribute('aria-checked') === 'true' && !send.disabled);
    send.click();
    await until(() => sent().length);
    assert.deepEqual({ ...sent()[0].entry, at: '' }, { answer: 'Adjust', then: 'return', note: 'keep the first', at: '' });
    assert.match(sent()[0].comment, /come back/);
  }));

test('the arrow keys walk the list with the card following, and a group keeps the calls under what they belong to', () =>
  withCalls([{ id: 's3-one', question: 'First?' }, { id: 's3-two', question: 'Second?', created: '2026-10-05T05:00:00Z' }], async () => {
    const list = q('[data-waiting-rows]'), press = (key) => list.dispatchEvent(new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    const focused = () => window.document.activeElement?.dataset.key?.replace('call:', '');
    assert.equal(data.cur.c.id, 's3-one');
    press('ArrowDown');
    await until(() => focused() === 's3-two');
    assert.deepEqual([data.cur.c.id, focused()], ['s3-two', 's3-two']);
    press('ArrowDown');
    assert.equal(data.cur.c.id, 's3-two', 'the last row is the end');
    press('ArrowUp');
    await until(() => focused() === 's3-one');
    assert.equal(data.cur.c.id, 's3-one');
    data.setGroup('program');
    await until(() => q('[data-waiting-program]'));
    const group = q('[data-waiting-program="unassigned"]');
    assert.match(words(group), /Unassigned or invalid context 2/);
    assert.equal(group.querySelectorAll('[data-key]').length, 2);
  }));

test('comments are asked for from the card, an invitation is copied, and one that cannot be is shown to copy', () =>
  withCalls([{ id: 's4-ask' }], async (sent) => {
    const U = window.UserCalls, copied = [], was = window.copy, had = { addInvite: U.addInvite, invitation: U.invitation };
    let refuse = true, clip = true;
    U.invitation = (c, p) => 'For ' + p.to + ': ' + p.question;
    U.addInvite = async (c, to, question) => { if (refuse) throw new Error('GitHub Error 403'); return { request: question, invitees: [{ to, question }] }; };
    window.copy = { text: async (t) => { if (clip) copied.push(t); return clip; } };
    try {
      const review = await (await until(() => q('[data-call-review]')), q('[data-call-review]')), form = review.querySelector('form');
      const fill = () => { for (const [sel, v] of [['input', 'Code'], ['textarea', 'Which parts?']]) { const n = form.querySelector(sel); n.value = v; n.dispatchEvent(new window.Event('input', { bubbles: true })); } };
      const submit = () => form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
      review.querySelector('[data-request-comments]').click();
      fill(); submit();
      await until(() => /403/.test(words(review.querySelector('[role=alert]'))));
      assert.match(words(review.querySelector('[role=alert]')), /^Invitation not saved\. GitHub Error 403$/);
      assert.equal(form.querySelector('input').value, 'Code', 'what was typed stays');
      refuse = false; submit();
      const copy = () => review.querySelector('[data-copy-invitation]');
      await until(copy);
      await until(() => form.style.display === 'none');
      copy().click();
      await until(() => words(copy()) === 'Copied');
      assert.deepEqual(copied, ['For Code: Which parts?']);
      clip = false; copy().click();
      const byHand = review.querySelector('[aria-label="Invitation to copy"]');
      await until(() => byHand.value && byHand.style.display !== 'none');
      assert.deepEqual([byHand.value, words(copy())], ['For Code: Which parts?', 'Copy invitation']);
      assert.equal(sent().length, 0, 'asking answers nothing');
    } finally { window.copy = was; Object.assign(U, had); }
  }));

test('the session that filed a call opens at the turn that filed it, from the deck once the deck has closed', () =>
  withCalls([{ id: 's5-filed', created: '2026-10-06T10:00:00Z' }], async () => {
    const opened = [], hear = (e) => opened.push({ ...e.detail, deck: !!data._deck });
    window.document.addEventListener('web-tools:open-session', hear);
    try {
      const link = () => [...window.document.querySelectorAll('[data-waiting-session]')].at(-1);
      const tap = (n, more = {}) => n.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true, ...more }));
      tap(link());
      assert.deepEqual(opened, [{ id: 'bbbb2222', pane: 'turns', at: '2026-10-06T10:00:00Z', deck: false }]);
      assert.equal(tap(link(), { ctrlKey: true }), true, 'a new tab is the browser\'s');
      assert.equal(opened.length, 1);
      await data.openDeck();
      await until(() => data._deck);
      data.openSessionCalls(data.calls[0]);
      await until(() => opened.length === 2);
      assert.deepEqual(opened[1], { id: 'bbbb2222', pane: 'turns', at: '2026-10-06T10:00:00Z', deck: false });
    } finally { window.document.removeEventListener('web-tools:open-session', hear); }
  }));

window.Alpine.data('docsHeld', (cfg) => ({ init() { cfg.onRows(['s6-doc'], 1); } }));
test('a proposed edit\'s card is its own form, whose answer takes the call off the list, or says why it is not drawn', () =>
  withCalls([{ id: 's6-doc', kind: 'documentation', file: 'acme/widget@main:docs/why.md', edits: [{ from: 'a', to: 'b' }] }], async () => {
    let handed;
    window.Alpine.data('userCallForm', (o) => { handed = o; return { o }; });
    const box = window.document.createElement('div');
    el.append(box);
    const kit = window.UserCallForm, load = window.gh;
    try {
      delete window.UserCallForm; window.gh = { load: async () => { throw new Error('offline'); } };
      await data.mountForm(data.calls[0], box);
      assert.match(words(box), /^This card could not be drawn: .*offline/);
      window.UserCallForm = kit; box.innerHTML = '';
      await data.mountForm(data.calls[0], box);
      assert.deepEqual([handed.call.id, handed.path, handed.strip.pos()], ['s6-doc', 'user-calls/s6-doc.json', '1/1']);
      const n = window.__app.waitingCount;
      handed.onAnswer({ answer: 'Approve', at: 'x' });
      assert.deepEqual([data.calls[0].open, window.__app.waitingCount], [false, n - 1]);
    } finally { window.UserCallForm = kit; window.gh = load; box.remove(); }
  }));
