// alpineComponents/docs-held.js, a held row's marks (2026-12-07): the size
// bar on the list's scale with a call's words out and in where each edit
// sits, the sessions mark and the sessions it opens under its row, and the
// landed count that replaced the Stale hourglass, its
// test run against main's text and kept per browser against the index's blob
// sha.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, STATE_FILES } from './bootstrap.mjs';

const MAIN = 'Which folder a new code file goes in, and the one rule that admits it.\n\n'
  + 'Attachment decides, not portability or reach.\n\nA short line.\n';
const call = (id, file, session, extra = {}) => ({ id, kind: 'documentation', open: true, file, session, base: 'main',
  question: 'Q ' + id + '?', created: '2026-12-0' + (id.length % 9 + 1) + 'T09:00:00Z', edits: [{ from: 'a b', to: 'a b c' }], ...extra });
const CALLS = [
  // Two of three edits already on main: a long `to` main holds, and a short
  // one whose `from` is gone. The third is still held.
  call('c1', 'mehrlander/web-tools@docs/docs:docs/code-layers.md', '11111111', {
    review: { runs: [{ verdict: 'revise' }, { verdict: 'pass' }] },
    edits: [
      { from: 'Which folder a new code file goes in, and the rule that admits it.', to: 'Which folder a new code file goes in, and the one rule that admits it.' },
      { from: 'A long line.', to: 'A short line.' },
      { from: 'Attachment decides, not portability or reach.', to: 'What a file attaches to decides its folder.' },
    ] }),
  // The same document, from a Codex session on its own working branch, whose
  // pull request merged.
  call('c2', 'mehrlander/web-tools@codex/layers-pass:docs/code-layers.md', '22222222', {
    edits: [{ from: 'Attachment decides, not portability or reach.', to: 'Attachment decides; portability does not.' }] }),
  // A cut: main still holds `from`, so a `to` that is only `from` shortened
  // has not landed, however long it is.
  call('c3', 'mehrlander/web-tools@docs/docs:docs/code-layers.md', '33333333', {
    edits: [{ from: 'Attachment decides, not portability or reach.', to: 'Attachment decides, not portability' }] }),
  call('c4', 'mehrlander/web-tools@docs/docs:docs/small.md', '11111111', { edits: [{ from: 'one', to: 'one two' }] }),
];
const INDEX = { repos: { 'mehrlander/web-tools': { dirs: { docs: { 'code-layers.md': [2000, 'aaaa11112222'], 'small.md': [500, 'bbbb11112222'] } } } } };
const ACTIVITY = { 'mehrlander/web-tools': { openPRs: [], branchPRs: [{ head: 'codex/layers-pass', number: 77, state: 'merged', title: 'Layers' }] } };
const SESSIONS = { 11111111: { ask: 'Tighten the code layers page', agent: 'session_01AbC' }, 22222222: { ask: 'Shorten the layers page' } };

const reads = [];
const { window } = makeWindow({ html: `<!doctype html><html><body><div id="d" x-data="docsHeld(window.cfg)"></div></body></html>` });
window.TOKEN = 'tkn';
window.cfg = { select: () => {}, registry: () => 'me/store', sessions: () => SESSIONS };
window.UserCalls = { list: async () => CALLS, href: (c) => 'page#' + c.id };
// The Docs view's held items are doc-release records (kits/doc-releases.js).
window.DocReleases = { list: async () => CALLS, href: (c) => 'page#' + c.id };
window.DocAuthors = { resolve: (_index, _repo, path, ref) => ({
  authors: path === 'docs/code-layers.md' ? ['claude', 'codex', 'gemini'] : ['gemini', 'unknown'],
  complete: path === 'docs/code-layers.md', tip: 'File contributions indexed at ' + ref,
}) };
window.GH = class {
  static FRESH = {};
  static ago = () => '9d ago';
  constructor(o) { this.repo = o.repo; this.ref = o.ref; }
  async get(path) {
    if (path === 'state/docs.json') return { text: JSON.stringify(INDEX) };
    if (path === 'state/activity.json') return { text: JSON.stringify({ repos: ACTIVITY }) };
    if (this.repo === 'mehrlander/web-tools' && this.ref === 'main' && path === 'docs/code-layers.md') { reads.push(path); return { text: MAIN }; }
    if (this.repo === 'mehrlander/web-tools' && this.ref === 'main' && path === 'docs/small.md') { reads.push(path); return { text: 'one\n' }; }
    throw Object.assign(new Error('no'), { status: 404 });
  }
  async req() { throw new Error('no'); }
};
window.RepoAddress = { github: { pull: (r, n) => 'pr', blob: (r, ref, p) => 'blob' } };
const Alpine = await startAlpine(window, ['lib/vanilla-bundle.js', ...STATE_FILES, 'lib/alpine-bundle.js', 'lib/kits/list-facets.js', 'lib/kits/pill-drag.js',
  'lib/kits/claude-mark.js', 'lib/kits/assistant-mark.js', 'lib/kits/call-answer.js', 'lib/alpineComponents/docs-held.js']);
const el = window.document.getElementById('d');
const data = Alpine.$data(el);
const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms));
for (let i = 0; i < 100 && (data.loading || !data.landed.c1); i++) await tick();
await tick();
const row = (id) => data.rows.find((r) => r.id === id);
const rowEl = (id) => el.querySelector('[data-docs-row="' + id + '"]');

test('landedEdits counts an edit whose new text main holds, and not a cut main still holds the whole of', () => {
  const L = window.DocsHeld.landedEdits;
  assert.deepEqual(Array.from(L(MAIN, CALLS[0].edits)), [0, 1]);
  assert.deepEqual(Array.from(L(MAIN, CALLS[2].edits)), [], 'main still holds `from`');
  assert.deepEqual(Array.from(L('x  y\nz', [{ from: 'q', to: 'x y z' }])), [0], 'whitespace folded');
  assert.deepEqual(Array.from(L('a b c', [{ from: 'a b', to: 'a b c' }])), [], 'a short `to` needs its `from` gone');
  assert.deepEqual(Array.from(L('same', [{ from: 'same', to: 'same' }, { from: 'x', to: '' }])), [], 'no change, no new text: not judged');
});

test('a row counts its landed edits, names them in the tip, and has no Stale flag', () => {
  assert.equal(row('c1').landed.n, 2);
  assert.match(row('c1').landed.tip, /^2 of 3 edits are on main already: #1 “Which folder.*; #2 “A short line\.”$/);
  assert.equal(row('c2').landed, null);
  assert.equal(row('c3').landed, null);
  const mark = rowEl('c1').querySelector('[data-docs-landed]');
  assert.equal(mark.textContent.trim(), '2');
  assert.equal(mark.getAttribute('data-title-tip-lead'), 'Already on main');
  assert.deepEqual(data.rows.flatMap((r) => Array.from(r.flags, (f) => f.key)), [], 'a landed or moved edit raises no flag');
});

test('a working branch\'s pull request state stays as detail in the sessions panel; a folder branch\'s does not', () => {
  assert.equal(rowEl('c2').querySelector('[data-docs-flag]'), null, 'no flag on the row');
  const panel = row('c1').sessions.flatMap((s) => s.calls);
  assert.equal(panel.find((k) => k.id === 'c2').prNote, 'pull request #77 merged, none open');
  assert.equal(panel.find((k) => k.id === 'c1').prNote, '', 'docs/docs outlives its pull requests');
});

test('the landed answers are kept against the index\'s sha, so a reload reads nothing until main moves', async () => {
  const before = reads.length;
  assert.deepEqual(reads.slice().sort(), ['docs/code-layers.md', 'docs/small.md'], 'one read per document');
  data.landed = {};
  await data.readLanded(false);
  assert.equal(reads.length, before, 'no read while the sha is the one tested');
  assert.deepEqual(Array.from(data.landed.c1), [0, 1], 'the kept answer drawn');
  INDEX.repos['mehrlander/web-tools'].dirs.docs['code-layers.md'][1] = 'cccc11112222';
  await data.readDocIndex(false);
  await data.readLanded(false);
  assert.deepEqual(reads.slice(before), ['docs/code-layers.md'], 'the moved document read again, the other kept');
});

test('the sessions mark: each session holding the document, its assistant read, never guessed', () => {
  const s = row('c1').sessions;
  assert.deepEqual(Array.from(s, (x) => x.short + ' ' + x.key), ['11111111 claude', '22222222 codex', '33333333 unknown'],
    'Claude from the index\'s claude.ai session, Codex from its branch, a docs/ branch alone says nothing');
  assert.equal(s[0].title, 'Tighten the code layers page');
  assert.equal(s[2].title, 'Session 33333333', 'no index row: the short id');
  assert.equal(s[0].href, 'https://mehrlander.github.io/web-tools/pages/session.html#id=11111111');
  assert.ok(s[0].calls[0].own && s[0].calls[0].id === 'c1', 'the row\'s own call leads');
  const btn = rowEl('c1').querySelector('[data-docs-sessions]');
  assert.equal(btn.dataset.n, '3');
  assert.equal(btn.querySelectorAll('svg').length, 0, 'holder counts do not impersonate file contributor marks');
  assert.ok(btn.querySelector('.ph-users'), 'holding sessions use a quieter people icon');
  assert.match(btn.textContent, /3/);
  assert.match(btn.getAttribute('data-title-tip'), /^Held by 3 sessions: Claude Code 11111111, ChatGPT 22222222, Unknown assistant 33333333$/);
  assert.equal(row('c4').sessions.length, 1);
  const count = rowEl('c4').querySelector('[data-docs-sessions] > span:last-child');
  assert.equal(count.textContent, '1', 'one holding session still has a count');
});

test('a tap on the mark opens the sessions under the row, covering nothing; a call in it selects that call', async () => {
  rowEl('c1').querySelector('[data-docs-sessions]').click();
  for (let i = 0; i < 20 && !rowEl('c1').querySelector('[data-docs-sessions-tip]'); i++) await tick();
  assert.equal(data.sessOpen, 'c1');
  const tip = rowEl('c1').querySelector('[data-docs-sessions-tip]');
  assert.ok(tip, 'the sessions show inside the row, in its flow');
  assert.equal(window.document.querySelectorAll('[data-docs-sessions-tip]').length, 1, 'under that row alone');
  assert.equal(rowEl('c1').querySelector('[data-docs-sessions]').getAttribute('aria-expanded'), 'true');
  assert.deepEqual(Array.from(tip.querySelectorAll('[data-docs-session]'), (x) => x.dataset.docsSession), ['11111111', '22222222', '33333333']);
  const k = tip.querySelector('[data-docs-session-call="c2"]');
  assert.match(k.textContent, /codex\/layers-pass/);
  assert.match(tip.querySelector('[data-docs-session="11111111"] a').getAttribute('href'), /session\.html#id=11111111$/);
  let picked = '';
  data.cfg.select = (id) => { picked = id; };
  k.querySelector('button').click();
  assert.equal(picked, 'c2');
  assert.equal(data.sessOpen, '', 'and shuts');
  delete data.cfg.select;
  rowEl('c4').querySelector('[data-docs-sessions]').click();
  rowEl('c4').querySelector('[data-docs-sessions]').click();
  assert.equal(data.sessOpen, '', 'a second tap on the mark shuts it');
});

test('editSpots places each edit main still holds the old text of, by the share of words before it', () => {
  const S = window.DocsHeld.editSpots;
  assert.deepEqual(Array.from(S('a b c d e f g h i j', [{ from: 'f g', to: 'f x y' }]), (x) => Array.from(x)), [[0.5, 1, 2]]);
  assert.deepEqual(Array.from(S('a b c', [{ from: 'q', to: 'r' }, { from: 'a', to: 'a' }])), [], 'not on main, or no change: no place');
  assert.equal(data.spots.c1.length, 1, 'c1\'s two landed edits have no place; its held one does');
  assert.ok(data.spots.c1[0][0] > 0.5, 'and it sits past the middle of main\'s text');
});

test('the size: main\'s words on the list\'s scale, a call\'s words out and in at its end', () => {
  const big = data.barOf(row('c1')), small = data.barOf(row('c4'));
  // c1: 2000 words on main; the widest row is 2000 plus a call's additions.
  assert.ok(big.w > 95 && big.w <= 100, 'the widest row fills the bar');
  assert.ok(Math.abs(small.w - 100 * 501 / data.barMax) < 0.2, 'a smaller document on the same scale');
  assert.equal(big.text, '2.0k');
  assert.equal(small.text, '500');
  assert.ok(big.del > 0 && big.add > 0 && Math.abs(big.kept + big.del + big.add - 100) < 0.2, 'kept, out and in fill the document');
  assert.match(big.tip, /^2,000 words on main; this call takes \d+ out and puts \d+ in$/);
  assert.deepEqual(Array.from(big.segs, (x) => x.add), [false, true]);
  assert.ok(big.segs[0].l < big.w - big.segs[0].w - big.segs[1].w, 'where the edit sits, not at the bar\'s end');
  assert.equal(window.DocsHeld.compact(15400), '15k');
  const fig = rowEl('c1').querySelector('[data-docs-size]');
  assert.equal(fig.textContent.trim(), '2.0k', 'the row shows the size as a figure');
  assert.equal(fig.getAttribute('data-title-tip'), big.tip, 'the full count and the call\'s words are in its tip');
});

test('every row draws the same marks once: one size figure, one sessions mark, the name alone, the landed count', async () => {
  const rows = el.querySelectorAll('[data-docs-row]');
  assert.equal(rows.length, data.shown.length, 'every row');
  for (const r of rows) {
    assert.equal(r.querySelectorAll('[data-docs-size]').length, 1, 'one size figure a row');
    assert.equal(r.querySelectorAll('[data-docs-sessions]').length, 1, 'one sessions mark a row');
    const t = r.querySelector('[data-part="title"]');
    assert.equal(t.textContent.trim(), t.querySelector('[data-docs-name]').textContent.trim(), 'no branch beside the name');
    assert.equal(r.querySelector('[data-docs-flag]'), null, 'no flag for its branch or its second holder');
  }
  const c1 = el.querySelector('[data-docs-row="c1"]');
  assert.equal(c1.querySelector('[data-docs-landed]').textContent.trim(), '2', 'the landed count');
  assert.equal(c1.querySelectorAll('[data-docs-authors] svg').length, 3, 'one actual file contribution mark per assistant');
  assert.equal(c1.querySelectorAll('[data-docs-authors-stack] > span').length, 3, 'two or more marks overlap as one cascade');
  assert.equal(c1.querySelector('[data-docs-authors]').getAttribute('data-title-tip-lead'), 'File contributors', 'a tap on the cascade names them');
  assert.match(c1.querySelector('[data-docs-authors]').getAttribute('aria-label'), /File contributions indexed at docs\/docs/);
  assert.deepEqual(Array.from(row('c4').authors), ['gemini', 'unknown'], 'the Claude holder does not become the file author; partial coverage remains unknown');
});

test('a held row marks what sets it apart: no size, no lone session, no critic pass; a repository where a group mixes them', () => {
  const shown = (id, sel) => { const e = rowEl(id).querySelector(sel); return e.style.display !== 'none' && !e.classList.contains('invisible'); };
  assert.equal(shown('c1', '[data-docs-size]'), false, 'the size of its change alone');
  assert.equal(shown('c1', '[data-docs-sessions]'), true, 'three sessions hold it');
  assert.equal(shown('c4', '[data-docs-sessions]'), false, 'one session does');
  assert.equal(shown('c1', '[data-docs-verdict]'), !row('c1').verdict.pass, 'a mark only where the critic did not pass it');
  assert.ok(!data.callFacts({ ...CALLS[0], review: null }).verdict.pass, 'no run recorded is marked');
  const facts = (verdict) => data.callFacts({ ...CALLS[0], review: { runs: [{ verdict }] } }).verdict;
  assert.equal(facts('pass').pass, true, 'a pass goes unmarked');
  assert.ok(!facts('fail').pass);
  assert.equal(shown('c1', '[data-docs-repo]'), false, 'one repository in the group');
  assert.equal(data.spansRepos({ rows: [{ repo: 'a/x' }, { repo: 'a/y' }] }), true);
});
