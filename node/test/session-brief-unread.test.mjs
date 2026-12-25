// The session page when one of its reads fails. The real component and its kits
// (branch-brief.js, user-calls.js) read a fake GitHub that refuses one address
// at a time. Each part a refused read would have filled is named: left out in
// silence, a session shows no branch, no call or no answer where it has one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { captureAlpineErrors, makeWindow, readerSettles, repoRoot, until } from './bootstrap.mjs';

const STORE = 'me/private', AT = '2026-10-15T10:00:00Z', RECORD = 'sessions/2026/10/2026-10-15-c0ffee01.json';
const record = { schema: 13, short: 'c0ffee01', day: '2026-10-15', started: AT, ended: '2026-10-15T12:00:00Z', exchanges: 1,
  repos: [{ name: 'widget', branch: 'claude/x' }], prompts: [{ at: AT, text: 'ask' }], replies: [{ at: AT, text: 'reply' }], calls: [],
  files: { 'widget/lib/a.js': { edit: 1 } } };
const call = (slug) => JSON.stringify({ id: 'c0ffee01-' + slug, session: 'c0ffee01', slug, kind: 'decision', status: 'open', name: slug, question: slug + '?', created: AT });
const FILES = {
  [STORE + ':' + RECORD]: JSON.stringify(record),
  [STORE + ':' + RECORD.replace('.json', '.now.json')]: JSON.stringify({ headline: 'Two asks', asks: [{ id: 'q1', q: 'Merge it?', options: ['Yes', 'No'] }] }),
  [STORE + ':' + RECORD.replace('.json', '.now.answers.jsonl')]: '{"ask":"q1","answer":"Yes"}\n',
  [STORE + ':user-calls/c0ffee01-one.json']: call('one'),
  [STORE + ':user-calls/c0ffee01-two.json']: call('two'),
  'me/widget:docs/notes.md': 'The notes.',
};
const limit = () => Object.assign(new Error('GitHub Error 403: API rate limit exceeded'), { status: 403 });
const missing = () => Object.assign(new Error('GitHub Error 404'), { status: 404 });
let refuse = () => false;
const asked = [];
class FakeGH {
  static FRESH = { cache: 'no-store' };
  constructor(c = {}) { this.repo = c.repo || ''; this.ref = c.ref || 'main'; }
  async at(what, answer) { asked.push(this.repo + ' ' + what); if (refuse(this.repo + ' ' + what)) throw limit(); return answer(); }
  get(p) { return this.at(p, () => { const text = FILES[this.repo + ':' + p]; if (text == null) throw missing(); return { text, sha: p }; }); }
  compare() { return this.at('compare', () => ({ ahead_by: 1, behind_by: 0, total_commits: 1, commits: [], merge_base_commit: { sha: 'm' },
    files: [{ filename: 'lib/a.js', status: 'modified', additions: 1, deletions: 0, sha: 's1' }, { filename: 'docs/notes.md', status: 'added', additions: 1, deletions: 0, sha: 's2' }] })); }
  req(p) { return this.at(p, () => {
    if (p.startsWith('pulls?')) return [{ number: 7, title: 'The widget', state: 'open', body: '## Open threads\n\n1. 🟡 **Look at it**: now\n', html_url: 'https://github.com/me/widget/pull/7' }];
    if (p.startsWith('commits?')) return [{ commit: { committer: { date: AT } } }];
    const dir = this.repo + ':' + p.split('?')[0].replace('contents/', '') + '/';
    const here = Object.keys(FILES).filter((f) => f.startsWith(dir) && !f.slice(dir.length).includes('/'));
    if (!here.length) throw missing();
    return here.map((f) => ({ name: f.slice(dir.length), path: f.slice(this.repo.length + 1), type: 'file' })); }); }
}
const { window } = makeWindow({ html: '<html><body></body></html>' });
const notes = [];
Object.assign(window, { GH: FakeGH, TOKEN: 't', gh: { load: async () => {} }, claudeMark: { svg: () => '<svg></svg>' }, readAloud: {}, TitleTip: {},
  marked: { parse: (t) => '<p>' + t + '</p>' }, DOMPurify: { sanitize: (h) => h }, chatRender: { ready: async () => {} }, __note: (e, about) => notes.push(about.where + ': ' + about.why) });
window.Element.prototype.scrollIntoView = window.Element.prototype.scrollTo = function () {};
for (const f of ['lib/vanilla-bundle.js', 'lib/kits/repo-address.js', 'lib/kits/closing-state.js', 'lib/kits/assistant-mark.js', 'lib/kits/session-render.js',
  'lib/kits/swipe-deck.js', 'lib/kits/linked-swiper.js', 'lib/kits/guide-render.js', 'lib/kits/user-calls.js', 'lib/kits/branch-status.js', 'lib/kits/branch-brief.js'])
  new window.Function('window', readFileSync(path.join(repoRoot, f), 'utf8'))(window);
window.sessionExport = { index: () => ({ el: window.document.createElement('div') }) };
const { default: Alpine } = await import('alpinejs/dist/module.esm.js');
window.Alpine = Alpine;
captureAlpineErrors(Alpine);
new window.Function(readFileSync(path.join(repoRoot, 'lib/alpine-bundle.js'), 'utf8'))();
Alpine.start();
const COMPONENT = readFileSync(path.join(repoRoot, 'lib/alpineComponents/session-brief.js'), 'utf8');

// The page over that GitHub, opened new as on a reload, and what it shows.
let opened = 0;
async function page(refused = () => false, o = {}) {
  refuse = refused; asked.length = 0; notes.length = 0;
  window.BranchBrief.forget();
  new window.Function(COMPONENT)();
  window['__o' + ++opened] = { id: 'c0ffee01', repo: STORE, path: RECORD, record: o.record === undefined ? record : o.record, pane: 'overview', ...o };
  const el = window.document.createElement('div');
  el.setAttribute('x-data', 'sessionBrief(window.__o' + opened + ')');
  window.document.body.replaceChildren(el);
  Alpine.initTree(el);
  const d = Alpine.$data(el);
  await until(() => !d.loading && (d.err || ((o.lent || d.work.loaded) && !d.callsLoading)), 'the page to finish reading');
  return { d, el, sees: await readerSettles(el) };
}

test('a session whose reads all answer has nothing to say of them', async () => {
  const { d, sees } = await page();
  assert.doesNotMatch(sees, /could not be read|not read/i);
  assert.deepEqual([d.work.branches.length, d.work.views.length, d.work.asks.length, d.calls.length], [1, 1, 1, 2]);
  assert.match(sees, /Yes/, 'the ask shows its answer');
  assert.deepEqual(notes, []);
});

for (const [what, re, said] of [
  ['its branch\'s comparison', / compare$/, /could not be read: x\b/i],
  ['its branch\'s pull requests', / pulls\?/, /could not be read: widget pull requests/i],
  ['the last commit of a page', / commits\?/, /could not be read: notes\.md date/i],
  ['one of its calls', /c0ffee01-two\.json$/, /could not be read: c0ffee01-two\.json/i],
  ['the store of calls', /private contents\/user-calls\?/, /could not be read: calls in private/i],
  ['the answers it was given', /now\.answers\.jsonl$/, /answers already given could not be read.*rate limit/i],
  ['its action message', /\.now\.json$/, /action message could not be read.*rate limit/i],
]) test('the page names what it lacks when GitHub refuses ' + what, async () => {
  const { sees } = await page((x) => re.test(x));
  assert.match(sees, said);
  assert.match(sees, /rate limit/, 'and why');
});

test('a branch whose pull requests did not read is not a branch without one', async () => {
  const line = (d) => Array.from(d.scopeRows[0].branches, (b) => [b.pr, b.word]);
  assert.deepEqual(line((await page()).d), [[7, 'pushed']]);
  assert.deepEqual(line((await page((x) => / pulls\?/.test(x))).d), [[0, 'pull requests not read']]);
});

test('a slide of the app names the call it lacks too', async () => {
  assert.doesNotMatch((await page(undefined, { lent: true })).sees, /could not be read/i);
  assert.match((await page((x) => /c0ffee01-two\.json$/.test(x), { lent: true })).sees, /could not be read: c0ffee01-two\.json/i);
});

test('an answers file with a line cut short is not taken for no answer', async () => {
  const at = STORE + ':' + RECORD.replace('.json', '.now.answers.jsonl'), was = FILES[at];
  FILES[at] = was + '{"ask":"q1","ans';
  try { assert.match((await page()).sees, /answers already given could not be read/i); } finally { FILES[at] = was; }
});

test('a document that did not read says so on its card, and is read again', async () => {
  const { d, el } = await page((x) => /notes\.md$/.test(x) && !/commits/.test(x));
  const card = () => el.querySelector('[data-md]')?.textContent || '';
  d.show('views');
  await until(card, 'the card');
  await until(() => /could not/i.test(card()), 'the reason');
  refuse = () => false;
  await d.fillMarkdown();
  await until(() => /The notes\./.test(card()), 'the document');
});

test('a file whose branch did not read is not called unchanged', async () => {
  const { d, el } = await page((x) => / compare$/.test(x));
  d.show('files');
  const note = () => el.querySelector('[data-file-note]')?.textContent || '';
  await until(() => d.diffsState === 'read' && note() && !/Reading/.test(note()), 'the note');
  assert.match(note(), /could not be read/);
  assert.doesNotMatch(note(), /not in its branch/);
  refuse = () => false;
  window.BranchBrief.forget();
  d.show('files');
  await until(() => d.diffsState === 'read' && d._diffs?.has('widget/lib/a.js'), 'the change, on the next visit');
});

test('a refused record is said as refused, without a walk of the store', async () => {
  const { d } = await page((x) => x.endsWith(RECORD), { record: null });
  assert.match(d.err, /rate limit/);
  assert.equal(asked.some((x) => /recursive/.test(x)), false);
});
