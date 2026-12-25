// lib/kits/md-edit.js — editing one section of a rendered markdown file and
// saving it back. What is pinned here is everything that decides WHAT gets
// written: where the section sits in the file (frontmatter included), how an
// edit lands on a file that moved since it was read, when it refuses instead,
// which files it will not edit at all, and what the checks say. The sheet and
// the editor are DOM over these; node/test/md-edit-live.mjs drives them in a
// browser against a stubbed GitHub.
//
// md-doc's half is pinned too: the Edit row appears only where the host opted
// in with the file as read, at a branch.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot, loadKit, makeWindow, runLib } from './bootstrap.mjs';
import { blobSha, fakeGH } from './fake-gh.mjs';
import { marked } from 'marked';
import createDOMPurify from 'dompurify';

const { window } = makeWindow();
window.marked = marked;
// kits/md-doc.js sanitizes through DOMPurify, and shows text without it.
window.DOMPurify = createDOMPurify(window);
for (const kit of ['src-doc', 'md-doc', 'md-edit']) loadKit(kit, { window });
const { mdDoc, mdEdit } = window;

const FM = '---\nstatus: draft\n---\n';
const BODY = [
  '# Title',
  '',
  'Opening.',
  '',
  '## First',
  '',
  'A paragraph about [the second](#second).',
  '',
  '### Under first',
  '',
  'More.',
  '',
  '## Second',
  '',
  'Closing words.',
  '',
].join('\n');
const FULL = FM + BODY;
const sec = (title) => mdDoc.split(BODY).find(s => s.title === title);

// ── Where the section goes ──────────────────────────────────────────────────

test('the rendered body is located inside the file, past its frontmatter', () => {
  assert.equal(mdEdit.offsetOf(FULL, BODY), FM.length);
  assert.equal(mdEdit.offsetOf(BODY, BODY), 0);
  assert.equal(mdEdit.offsetOf(FULL, BODY.replace('Opening', 'Changed')), -1,
    'a body that is not the file\'s tail cannot be written back');
});

test('a section is replaced in place and everything around it is untouched', () => {
  const s = sec('Second');
  const out = mdEdit.place(FULL, FM.length, s, '## Second\n\nNew closing words.\n\n\n');
  assert.equal(out, FULL.replace('Closing words.', 'New closing words.'));
});

test('a parent section carries its subsections, and the gap after it survives', () => {
  const s = sec('First');
  assert.match(s.raw, /### Under first/);
  const out = mdEdit.place(FULL, FM.length, s, '## First\n\nShorter.');
  assert.equal(out, FM + '# Title\n\nOpening.\n\n## First\n\nShorter.\n\n## Second\n\nClosing words.\n');
});

test('an emptied section takes its gap with it', () => {
  const out = mdEdit.place(FULL, FM.length, sec('First'), '   \n');
  assert.equal(out, FM + '# Title\n\nOpening.\n\n## Second\n\nClosing words.\n');
});

// ── A file that moved since it was read ─────────────────────────────────────

test('an edit lands on a newer file when another section changed', () => {
  const newer = FULL.replace('Opening.', 'Opening, revised elsewhere.');
  const r = mdEdit.rebase(newer, sec('Second'), '## Second\n\nMine.');
  assert.equal(r.conflict, undefined);
  assert.match(r.text, /Opening, revised elsewhere\./, 'their edit kept');
  assert.match(r.text, /## Second\n\nMine\.\n$/, 'mine applied');
});

test('the same section changed elsewhere is a conflict, never an overwrite', () => {
  const newer = FULL.replace('Closing words.', 'Their closing words.');
  assert.deepEqual(mdEdit.rebase(newer, sec('Second'), '## Second\n\nMine.'), { conflict: 'changed' });
});

test('a section whose text now occurs twice is a conflict too', () => {
  const s = sec('Second');
  const twice = FULL + '\n' + s.raw + '\n';
  assert.deepEqual(mdEdit.rebase(twice, s, '## Second\n\nMine.'), { conflict: 'ambiguous' });
});

// ── The save, against a fake GitHub ─────────────────────────────────────────

// docs/x.md on a GitHub that can branch and open a pull request.
const PULL = { number: 7, html_url: 'pr' };
const onGitHub = (file) => {
  const gh = fakeGH({ files: { 'docs/x.md': file }, answers: {
    'git/ref/heads/main': { object: { sha: 'tip' } }, 'POST git/refs': {}, 'POST pulls': PULL } });
  window.GH = gh.GH;
  runLib(window, 'lib/gh-transfer.js');
  window.ghAuth = { resolve: () => 'tok' };
  return gh;
};
const posted = (gh, p) => gh.requests.find(r => r.method === 'POST' && r.path === p)?.body;

const S = (over = {}) => ({ sec: sec('Second'), addr: { repo: 'o/r', ref: 'main', path: 'docs/x.md' },
                            full: FULL, at: FM.length, ...over });

test('a save reads the file fresh, writes strictly, and names the sha it read', async () => {
  const gh = onGitHub(FULL);
  const out = await mdEdit._commit(S(), '## Second\n\nMine.', 'm', 'direct');
  const [read, put] = gh.requests;
  assert.equal(read.cache, 'no-store', 'the read is past the browser\'s cache');
  assert.equal(put.method, 'PUT');
  assert.equal(put.body.sha, blobSha(FULL));
  assert.equal(gh.writes.length, 1);
  assert.equal(out.merged, false);
  assert.match(out.text, /Mine\./);
  assert.match(out.text, /^---\nstatus: draft\n---\n/, 'the frontmatter is written back');
});

test('a save onto a file that moved elsewhere merges, and says so', async () => {
  const gh = onGitHub(FULL.replace('Opening.', 'Theirs.'));
  const out = await mdEdit._commit(S(), '## Second\n\nMine.', 'm', 'direct');
  assert.equal(out.merged, true);
  assert.match(gh.writes[0].text, /Theirs\.[\s\S]*Mine\./);
});

test('a save onto a section someone else changed writes nothing', async () => {
  const gh = onGitHub(FULL.replace('Closing words.', 'Theirs.'));
  const out = await mdEdit._commit(S(), '## Second\n\nMine.', 'm', 'direct');
  assert.equal(out.conflict, 'changed');
  assert.equal(gh.writes.length, 0);
});

test('a race between the read and the write is re-read, not overwritten', async () => {
  // Another writer lands between the first read and the write.
  const seen = [FULL], theirs = FULL.replace('Opening.', 'Theirs.');
  const gh = onGitHub(() => seen.shift() ?? theirs);
  const out = await mdEdit._commit(S(), '## Second\n\nMine.', 'm', 'direct');
  assert.deepEqual(gh.requests.filter(r => r.method === 'PUT').map(r => r.body.sha), [blobSha(FULL), blobSha(theirs)]);
  assert.ok(out.res, 'the second round landed');
  assert.match(gh.writes[0].text, /Theirs\.[\s\S]*Mine\./, 'on what the other writer saved');
});

test('the branch mode writes to a new branch and opens a draft pull request', async () => {
  const gh = onGitHub(FULL);
  const out = await mdEdit._commit(S(), '## Second\n\nMine.', 'Edit it', 'pr');
  const branch = posted(gh, 'git/refs'), pull = posted(gh, 'pulls');
  assert.match(branch.ref, /^refs\/heads\/edit\/x-\d{12}$/);
  assert.equal(branch.sha, 'tip', 'cut from main');
  assert.equal(gh.writes[0].branch, branch.ref.slice(11), 'the write lands on the new branch');
  assert.equal(pull.base, 'main');
  assert.equal(pull.head, gh.writes[0].branch);
  assert.equal(pull.draft, true);
  assert.equal(out.pr.number, 7);
});

// ── Checks ──────────────────────────────────────────────────────────────────

test('the heading parser reads ATX and setext, and nothing else', () => {
  assert.deepEqual(mdEdit.heading('## Hi there ##\n\nx'), { depth: 2, title: 'Hi there', setext: false });
  assert.deepEqual(mdEdit.heading('Hi\n===\n'), { depth: 1, title: 'Hi', setext: true });
  assert.equal(mdEdit.heading('Just prose.\n'), null);
});

test('an unchanged section says so and nothing else', () => {
  assert.deepEqual(mdEdit.checks(sec('Second'), sec('Second').raw + '\n\n').map(c => c.id), ['same']);
});

test('a lost heading and a changed level are both called out', () => {
  const s = sec('Second');
  assert.deepEqual(mdEdit.checks(s, 'Closing words, no heading.').map(c => c.id), ['heading']);
  assert.deepEqual(mdEdit.checks(s, '### Second\n\nClosing words.').map(c => c.id), ['level']);
});

test('a renamed heading names both anchors and the links here that break', () => {
  const s = sec('Second');
  const next = '## Final\n\nClosing words.';
  const out = mdEdit.checks(s, next, { body: mdEdit.place(BODY, 0, s, next) });
  const anchor = out.find(c => c.id === 'anchor');
  assert.equal(anchor.text, 'Anchor #second becomes #final');
  assert.equal(out.find(c => c.id === 'anchor-here').text, '1 link in this file points at #second');
  const twice = mdEdit.checks(s, next, { body: '[a](#second) and [b](#second)' });
  assert.equal(twice.find(c => c.id === 'anchor-here').text, '2 links in this file point at #second');
});

test('links from other files to a renamed anchor come from the content index, confirmed by reading', async () => {
  // The index names candidates holding both words; only a real link counts.
  const asked = [];
  window.SessionIndex = {}; window.ContentIndex = {};
  window.EstateSearch = { async contents(a) {
    asked.push(a);
    return { indexed: true, unread: [], missing: [], hits: ['docs/x.md', 'docs/y.md', 'docs/z.md'].map(path => ({ repo: 'o/r', path })) };
  } };
  window.GH = fakeGH({ files: { 'docs/y.md': 'See [it](x.md#second).', 'docs/z.md': 'x.md and second, but no link to x.md#second-hand.' } }).GH;
  const s = sec('Second');
  const next = '## Final\n\nClosing words.';
  const body = mdEdit.place(BODY, 0, s, next);
  const run = async () => (await Promise.all(mdEdit._asyncJobs(S({ sec: s }), next, body, mdEdit.checks(s, next, { body })).map(j => j.done)))
    .find(r => r.id === 'anchor-elsewhere');
  const row = await run();
  assert.equal(asked[0].q, 'x.md second');
  assert.deepEqual(asked[0].repos, ['o/r']);
  assert.equal(row.level, 'warn');
  assert.equal(row.text, 'Linked from docs/y.md', 'the file itself and a longer anchor are not links to #second');

  window.EstateSearch.contents = async () => ({ indexed: true, unread: [], missing: ['o/r'], hits: [] });
  assert.equal((await run()).text, 'Could not search other files for #second', 'a repo the index lacks says so');
  delete window.EstateSearch; delete window.ContentIndex; delete window.SessionIndex;
});

test('em dashes are flagged only on added prose lines, by file line', () => {
  const s = { ...sec('First'), raw: '## First\n\nOld line — kept as is.\n\nOther.' };
  const next = '## First\n\nOld line — kept as is.\n\nNew line — added.\n\n```\nrun -- --flag — x\n```';
  const out = mdEdit.checks(s, next, { line: 10 });
  assert.equal(out.find(c => c.id === 'dash').text, 'Em dash on line 14');
});

test('only links that are new and inside the repository are checked', () => {
  const before = 'See [a](a.md) and [site](https://x.org).';
  const after = before + ' And [b](../b.md#part), [here](#second), [web](https://y.org), [a again](a.md).';
  assert.deepEqual(mdEdit.newLinks(before, after), ['../b.md#part', '#second']);
});

// ── Files it will not edit, and what an edit sets off ───────────────────────

const rules = mdEdit.parseCsv(`order,rule,kind,sources,command,outputs,repair,description
1,bundle,write,lib/,npm run bundle,dist/app.js,,The pre-build
2,copies,write,docs/CONVERSATION.md,npm run copies,skills/default/CONVERSATION.md,,"The plugin's copies"
3,catalog,write,*.md;docs/themes-authored.csv,npm run catalog,docs/docs.csv;docs/README.md,,The catalog
4,themes,write,docs/;lib/,npm run themes,docs/themes.csv,,The graph
5,links,check,*.md,npm run links,docs/links.csv,,A check writes nothing
`);

test('generated files are refused by their own marker line', () => {
  for (const f of ['docs/README.md', 'docs/house-policies.md', 'pages/README.md']) {
    const text = readFileSync(path.join(repoRoot, f), 'utf8');
    assert.ok(mdEdit.generated(text, f, []), f + ' reads as generated');
  }
  const app = readFileSync(path.join(repoRoot, 'docs/APP.md'), 'utf8');
  assert.equal(mdEdit.generated(app, 'docs/APP.md', rules), null, 'an authored doc is editable');
});

test('a file the commit hook writes is refused even without a marker', () => {
  const g = mdEdit.generated('# Conversation\n', 'skills/default/CONVERSATION.md', rules);
  assert.ok(g);
  assert.match(g.why, /copies: npm run copies/);
  // The repository's own table reads the same way.
  const live = mdEdit.parseCsv(readFileSync(path.join(repoRoot, 'docs/commit-rules.csv'), 'utf8'));
  assert.ok(mdEdit.generated('', 'docs/README.md', live) && !mdEdit.generated('', 'docs/APP.md', live));
});

test('a doc edit names the generated files it sets off', () => {
  const touched = mdEdit.rulesFor('docs/stage.md', rules);
  assert.deepEqual(touched.map(r => r.rule), ['catalog', 'themes'], 'not lib/, another doc\'s, or a check');
  assert.deepEqual(mdEdit.outputsOf(touched), ['docs/docs.csv', 'docs/README.md', 'docs/themes.csv']);
});

test('source patterns: a bare glob matches any folder, a folder matches below it', () => {
  assert.ok(mdEdit.matches('*.md', 'a/b/c.md'));
  assert.ok(mdEdit.matches('skills/*/demo.html', 'skills/x/demo.html'));
  assert.ok(!mdEdit.matches('skills/*/demo.html', 'skills/x/y/demo.html'));
  assert.ok(mdEdit.matches('lib/', 'lib/kits/a.js'));
  assert.ok(!mdEdit.matches('lib', 'library.md'));
});

// ── After the save ──────────────────────────────────────────────────────────

test('check runs reduce to one state', () => {
  const r = (status, conclusion, name = 'n') => ({ status, conclusion, name });
  assert.deepEqual(mdEdit.summarize([]), { state: 'none' });
  assert.equal(mdEdit.summarize([r('completed', 'success'), r('in_progress', null)]).state, 'running');
  assert.deepEqual(mdEdit.summarize([r('completed', 'success'), r('completed', 'failure', 'test')]),
    { state: 'failed', names: ['test'] });
  assert.deepEqual(mdEdit.summarize([r('completed', 'success'), r('completed', 'skipped')]),
    { state: 'passed', total: 2 });
});

test('the review copy fences each side longer than any fence inside it', () => {
  const s = { ...sec('Second'), raw: '## Second\n\n```js\nx\n```' };
  const text = mdEdit.reviewText(s, '## Second\n\nNo code.', { repo: 'o/r', ref: 'main', path: 'docs/x.md' });
  assert.ok(text.startsWith(mdEdit.REVIEW));
  assert.match(text, /From o\/r@main:docs\/x\.md lines/);
  assert.match(text, /````markdown\n## Second\n\n```js/);
});

// ── md-doc's pencil ─────────────────────────────────────────────────────────

const actsFor = (o) => {
  const host = window.document.createElement('div');
  mdDoc.render(host, BODY, o);
  return [...host.querySelector('[data-md-section]').querySelectorAll('[data-md-act]')].map(b => b.dataset.mdAct);
};

const ADDR = { repo: 'o/r', ref: 'main', path: 'docs/x.md' };

test('the pencil appears where the host opted in at a branch', () => {
  assert.deepEqual(actsFor({ addr: ADDR, edit: { full: FULL } }), ['edit', 'copy']);
  assert.deepEqual(actsFor({ addr: { ...ADDR, ref: 'claude/md-section-edit' }, edit: { full: FULL } }), ['edit', 'copy']);
});

test('no pencil without the opt-in, or at a commit, full or short', () => {
  assert.deepEqual(actsFor({ addr: ADDR }), ['copy']);
  assert.deepEqual(actsFor({ addr: { ...ADDR, ref: 'a'.repeat(40) }, edit: { full: FULL } }), ['copy']);
  assert.deepEqual(actsFor({ addr: { ...ADDR, ref: '56ef136c92d3' }, edit: { full: FULL } }), ['copy'],
    'a short sha, the form a minted link pins, is a commit too');
  assert.deepEqual(actsFor({ addr: { ...ADDR, ref: '56ef136' }, edit: { full: FULL } }), ['copy'],
    'seven characters is the shortest sha RepoAddress pins, and is a commit too');
});

test('no token still shows the pencil: the editor asks for one', () => {
  window.ghAuth = { resolve: () => '' };
  assert.deepEqual(actsFor({ addr: ADDR, edit: { full: FULL } }), ['edit', 'copy']);
  window.ghAuth = { resolve: () => 'tok' };
});
