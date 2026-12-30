// Direct file attribution: explicit contributors, exact paths and Git rename
// edges; held reviews and merge integrations cannot manufacture authorship.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runLib } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';
import { put, scratch, scratchRepo } from './scratch-git.mjs';
import { readFileSync } from 'node:fs';
import { main as seedDocs, seed, fold } from '../doc-authors-seed.mjs';

const win = runLib({}, 'lib/kits/assistant-mark.js', 'lib/kits/doc-authors.js');
const A = win.DocAuthors;
const message = (...keys) => keys.map(k => k === 'claude' ? 'Claude-Session: https://claude.ai/code/session_123'
  : `Co-Authored-By: ${k[0].toUpperCase() + k.slice(1)} <agent@example.test>`).join('\n');
const edit = (authors, files, extra = {}) => ({ message: message(...authors), parents: [{}], files, ...extra });
const cache = (main, refs = {}) => ({ repos: { 'me/tools': { sha: 'main1', authorship: { version: 1, main, refs } } } });

test('all explicit assistant declarations survive, without account or reviewer inference', () => {
  assert.deepEqual(win.AssistantMark.contributors(message('claude', 'codex', 'gemini', 'codex')), ['claude', 'codex', 'gemini']);
  assert.deepEqual(win.AssistantMark.contributors('Reviewed by Gemini\nauthor: Claude\nGitHub user: codex'), []);
  assert.equal(win.AssistantMark.classify({ trailer: message('codex') }), 'codex');
  assert.equal(win.AssistantMark.classify({ name: 'claude/own', trailer: message('codex') }), 'claude', 'branch declaration keeps its precedence');
});

test('exact changed paths accumulate contributors; a rename follows lineage and a merge adds none', () => {
  const s = A.snapshot([
    edit(['claude'], [{ filename: 'docs/old name.md', status: 'added' }]),
    edit(['gemini'], [{ filename: 'docs/other.md', status: 'modified' }, { filename: 'docs/figure.png', status: 'added' }]),
    edit(['codex'], [{ filename: 'docs/日本語.md', previous_filename: 'docs/old name.md', status: 'renamed' }]),
    edit(['grok'], [{ filename: 'docs/日本語.md', status: 'modified' }], { parents: [{}, {}] }),
    edit([], [{ filename: 'docs/日本語.md', status: 'modified' }]),
  ], { sha: 'main1' });
  assert.deepEqual(s.files['docs/日本語.md'], ['claude', 'codex', 'unknown']);
  assert.deepEqual(s.files['docs/old name.md'], ['claude', 'codex']);
  assert.deepEqual(s.files['docs/other.md'], ['gemini']);
  assert.equal(s.files['docs/figure.png'], undefined, 'only documents have authors');
  assert.equal(s.complete, true, 'an observed unclassified commit is distinct from incomplete history');
  A.apply(s.files, edit(['grok'], [{ filename: 'docs/日本語.md', status: 'removed' }]));
  A.apply(s.files, edit(['gemini'], [{ filename: 'docs/日本語.md', status: 'added' }]));
  assert.deepEqual(s.files['docs/日本語.md'], ['claude', 'codex', 'gemini', 'grok', 'unknown'], 'recorded path edits, the deletion included, remain across deletion and recreation');
});

test('main and a verified held overlay union, while missing or stale evidence retains known keys plus unknown', () => {
  const main = { sha: 'main1', complete: true, files: { 'docs/a.md': ['claude', 'codex'] } };
  const overlay = { sha: 'held1', base: 'main1', complete: true, files: { 'docs/a.md': ['gemini'] } };
  const index = cache(main, { 'docs/docs': overlay });
  assert.deepEqual(A.of(index, 'me/tools', 'docs/a.md'), ['claude', 'codex']);
  assert.deepEqual(A.resolve(index, 'me/tools', 'docs/a.md', 'docs/docs', { sha: 'held1' }).authors, ['claude', 'codex', 'gemini']);
  assert.equal(A.resolve(index, 'me/tools', 'docs/a.md', 'docs/docs', { sha: 'held1' }).complete, true);
  assert.deepEqual(A.of(index, 'me/tools', 'docs/a.md', 'docs/docs', { sha: 'held2' }), ['claude', 'codex', 'gemini', 'unknown']);
  assert.equal(A.resolve(index, 'me/tools', 'docs/a.md', 'docs/docs').complete, false, 'a ref name alone does not verify its head');
  index.repos['me/tools'].sha = 'main2';
  assert.deepEqual(A.of(index, 'me/tools', 'docs/a.md'), ['claude', 'codex', 'unknown']);
  assert.deepEqual(A.of({}, 'me/tools', 'docs/a.md'), ['unknown']);
});

test('bounded refresh accepts an ordinary diverged held branch and preserves a moving-head scan honestly', async () => {
  const prev = { version: 1, main: { sha: 'main1', complete: true, files: { 'docs/a.md': ['claude'] } }, refs: {} };
  const calls = [];
  const gh = { async req(p) {
    calls.push(p);
    if (p.startsWith('compare/main1...held1')) return { status: 'diverged', total_commits: 2,
      commits: p.endsWith('page=1') ? [{ sha: 'one', parents: [{}] }] : [{ sha: 'two', parents: [{}] }] };
    if (p.startsWith('commits/one')) return { commit: { message: message('codex') }, parents: [{}], files: [{ filename: 'docs/a.md', status: 'modified' }] };
    if (p.startsWith('commits/two')) return { commit: { message: message('gemini') }, parents: [{}], files: [{ filename: 'docs/a.md', status: 'modified' }] };
    throw new Error(p);
  } };
  const first = await A.refresh(gh, 'main1', prev, { refs: { 'docs/docs': 'held1' }, budget: 2 });
  assert.equal(first.calls, 2);
  assert.equal(first.authorship.refs['docs/docs'].scan.next, 2);
  const second = await A.refresh(gh, 'main1', first.authorship, { refs: { 'docs/docs': 'held2' }, budget: 2 });
  assert.equal(second.authorship.refs['docs/docs'].sha, 'held1', 'finish the pinned scan rather than claiming the moving head');
  const index = cache(second.authorship.main, second.authorship.refs);
  assert.deepEqual(A.of(index, 'me/tools', 'docs/a.md', 'docs/docs', { sha: 'held2' }), ['claude', 'codex', 'gemini', 'unknown']);
  assert.equal(calls.length, 4, 'the budget is independent of document count');
});

test('main advances only after complete direct-path reads; force pushes and truncated pages keep the verified baseline', async () => {
  const prev = { version: 1, main: { sha: 'old', complete: true, files: { 'docs/a.md': ['claude'] } }, refs: {} };
  const rewound = await A.refresh({ req: async p => p.startsWith('compare/')
    ? { status: 'diverged', total_commits: 1, commits: [{ sha: 'new', parents: [{}] }] }
    : { commit: { message: message('codex') }, parents: [{}], files: [{ filename: 'docs/a.md', status: 'modified' }] } }, 'new', prev);
  const { stopped, ...kept } = rewound.authorship.main;
  assert.deepEqual(kept, prev.main);
  assert.match(stopped.why, /not an ancestor/);
  const gh = { req: async p => p.startsWith('compare/') ? { status: 'ahead', total_commits: 1, commits: [{ sha: 'new', parents: [{}] }] }
    : { commit: { message: message('codex') }, parents: [{}], files: Array.from({ length: 100 }, (_, i) => ({ filename: `docs/${i}.md` })) } };
  const truncated = await A.refresh(gh, 'new', prev);
  assert.equal(truncated.authorship.main.sha, 'old');
  const merged = await A.refresh({ req: async () => ({ status: 'ahead', total_commits: 1, commits: [{ sha: 'merge', parents: [{}, {}] }] }) }, 'merge', prev);
  assert.equal(merged.authorship.main.sha, 'merge');
  assert.deepEqual(merged.authorship.main.files, prev.main.files);
});

test('a large commit resumes its file pages within the next budget before advancing main or a held head', async () => {
  const firstPage = Array.from({ length: 100 }, (_, i) => ({ filename: `docs/${i}.md`, status: 'modified' }));
  const paths = [];
  const gh = { async req(p) {
    paths.push(p);
    if (p.startsWith('compare/')) return { status: 'ahead', total_commits: 1, commits: [{ sha: 'large', parents: [{}] }] };
    return { parents: [{}], commit: { message: message('codex') }, files: p.endsWith('page=1') ? firstPage
      : [{ filename: 'docs/end.md', status: 'modified' }] };
  } };
  const prev = { version: 1, main: { sha: 'old', complete: true, files: { 'docs/a.md': ['claude'] } }, refs: {} };
  const one = await A.refresh(gh, 'large', prev, { budget: 2 });
  assert.equal(one.authorship.main.sha, 'old');
  assert.equal(one.authorship.main.scan.next, 2);
  assert.equal(one.calls, 2);
  const two = await A.refresh(gh, 'large', one.authorship, { budget: 1 });
  assert.equal(two.authorship.main.sha, 'large');
  assert.equal(two.authorship.main.scan, undefined);
  assert.deepEqual(two.authorship.main.files['docs/end.md'], ['codex']);
  assert.equal(two.calls, 1);
  const heldOne = await A.refresh(gh, 'old', prev, { refs: { 'docs/docs': 'large' }, budget: 2 });
  assert.equal(heldOne.authorship.refs['docs/docs'].complete, false);
  assert.equal(heldOne.authorship.refs['docs/docs'].scan.pending.next, 2);
  const heldTwo = await A.refresh(gh, 'old', heldOne.authorship, { refs: { 'docs/docs': 'large' }, budget: 1 });
  assert.equal(heldTwo.authorship.refs['docs/docs'].complete, true);
  assert.equal(heldTwo.authorship.refs['docs/docs'].sha, 'large');
  assert.deepEqual(heldTwo.authorship.refs['docs/docs'].files['docs/end.md'], ['codex']);
  assert.equal(paths.filter(p => p.startsWith('commits/')).length, 4, 'one read per file page, not per document');
});

test('the API file cap remains partial and later direct edits keep advancing', async () => {
  const main = { sha: 'old', complete: true, files: {}, walk: { base: 'old', sha: 'large', next: 2, processed: 0, total: 1,
    commits: [{ sha: 'large', parents: [{}] }], files: {} }, scan: { sha: 'large', next: 30, seen: 2900,
    files: [], parents: [{}], message: message('claude') } };
  const capped = await A.refresh({ req: async () => ({ parents: [{}], commit: { message: message('claude') },
    files: Array.from({ length: 100 }, (_, i) => ({ filename: `docs/${i}.md`, status: 'modified' })) }) },
  'large', { version: 1, main, refs: {} }, { budget: 1 });
  assert.equal(capped.authorship.main.sha, 'large');
  assert.equal(capped.authorship.main.complete, false, 'an empty next API page would not establish full coverage');
  const advanced = await A.refresh({ req: async p => p.startsWith('compare/')
    ? { status: 'ahead', total_commits: 1, commits: [{ sha: 'later', parents: [{}] }] }
    : { parents: [{}], commit: { message: message('codex') }, files: [{ filename: 'docs/later.md', status: 'added' }] } },
  'later', capped.authorship, { budget: 2 });
  assert.equal(advanced.authorship.main.sha, 'later');
  assert.equal(advanced.authorship.main.complete, false);
  assert.deepEqual(advanced.authorship.main.files['docs/later.md'], ['codex']);
});

test('a bounded main walk pins its comparison across parallel histories until the target is covered', async () => {
  const compared = [];
  const gh = { async req(p) {
    if (p.startsWith('compare/')) {
      compared.push(p);
      return { status: 'ahead', total_commits: 3, commits: p.endsWith('page=1')
        ? [{ sha: 'sibling-a', parents: [{}] }, { sha: 'sibling-b', parents: [{}] }]
        : [{ sha: 'joined', parents: [{}, {}] }] };
    }
    return { parents: [{}], commit: { message: message(p.includes('sibling-a') ? 'claude' : 'gemini') },
      files: [{ filename: 'docs/shared.md', status: 'added' }] };
  } };
  const prev = { version: 1, main: { sha: 'old', complete: true, files: {} }, refs: {} };
  const one = await A.refresh(gh, 'joined', prev, { budget: 2 });
  assert.equal(one.authorship.main.sha, 'old');
  const two = await A.refresh(gh, 'joined', one.authorship, { budget: 1 });
  assert.equal(two.authorship.main.sha, 'old');
  const three = await A.refresh(gh, 'joined', two.authorship, { budget: 1 });
  assert.equal(three.authorship.main.sha, 'joined');
  assert.deepEqual(three.authorship.main.files['docs/shared.md'], ['claude', 'gemini']);
  assert.deepEqual(compared, ['compare/old...joined?per_page=6&page=1', 'compare/old...joined?per_page=6&page=2']);
});

test('a main walk goes to the head on its own allowance, and the held branches keep theirs', async () => {
  const edited = { c59: 'docs/last.md', held: 'docs/held.md' };
  const over = (total, ahead = total) => new (fakeGH({ answers: {
    'compare/old...new': ({ query }) => ({ status: 'ahead', total_commits: total, ahead_by: ahead,
      commits: Array.from({ length: total }, (_, i) => ({ sha: 'c' + i, parents: [{}] })).slice((query.page - 1) * 6).slice(0, 6) }),
    'compare/new...held': { status: 'ahead', total_commits: 1, commits: [{ sha: 'held', parents: [{}] }] },
    'commits/*': ({ path }) => ({ parents: [{}], commit: { message: message('codex') },
      files: [{ filename: edited[path.split('/')[1]] || 'state/a.json', status: 'modified' }] }),
  } }).GH)({ repo: 'me/tools' });
  const prev = { version: 1, main: { sha: 'old', complete: true, files: {} }, refs: {} };
  const { calls, authorship: { main, refs } } = await A.refresh(over(60), 'new', prev, { refs: { 'docs/docs': 'held' }, budget: 2, walkBudget: 70 });
  assert.deepEqual(main, { sha: 'new', complete: true, files: { 'docs/last.md': ['codex'] } });
  assert.deepEqual([refs['docs/docs'].sha, refs['docs/docs'].files], ['held', { 'docs/held.md': ['codex'] }]);
  assert.equal(calls, 72, 'ten comparison pages and sixty commits, then the held branch');
  const cut = await A.refresh(over(12, 20), 'new', prev);
  assert.deepEqual([cut.authorship.main.sha, cut.authorship.main.complete], ['new', false], 'twelve listed of twenty is not the whole history');
});

test('local Git seeding covers documents alone, preserves Unicode rename lineage and fresh counts', () => {
  const repo = scratchRepo();
  repo.commit('Create\n\n' + message('claude'), { 'docs/old name.md': 'one two three\n', 'docs/figure.png': 'binary' });
  repo.git('mv', 'docs/old name.md', 'docs/日本語.md');
  const sha = repo.commit('Rename\n\n' + message('codex', 'gemini'));
  const registry = put(scratch('registry-'), { 'state/docs.json': { repos: { 'me/tools': { sha, words: 3, dirs: {} } } } });
  const { main } = seed(registry, { checkout: () => repo.dir }).updates['me/tools'];
  assert.deepEqual(main.files, { 'README.md': ['unknown'], 'docs/old name.md': ['claude', 'codex', 'gemini'], 'docs/日本語.md': ['claude', 'codex', 'gemini'] });
  assert.equal(main.complete, true);
  const folded = fold({ generatedAt: 'new crawl', repos: { 'me/tools': { sha: 'newer', words: 9, pending: 2 } } }, { 'me/tools': { main } });
  assert.deepEqual(folded, { generatedAt: 'new crawl', repos: { 'me/tools': { sha: 'newer', words: 9, pending: 2, authorship: { main } } } });
});

test('--write keeps the branches\' evidence and the file\'s one line a folder', () => {
  const win = runLib({}, 'lib/kits/file-index.js', 'lib/kits/doc-index.js'), D = win.DocIndex;
  const main = { sha: 'old', complete: true, files: {} }, refs = { 'docs/x': { sha: 'held1', base: 'old', complete: true, files: {} } };
  // No checkout of it is found, so what is written is the file folded on nothing.
  const doc = { generatedAt: 't', repos: { 'me/nowhere': { sha: 's', docs: 1, words: 3, pending: 0, authorship: { version: 1, main, refs }, dirs: { docs: { 'a.md': [3, 'b1'] } } } } };
  const registry = put(scratch('registry-'), { 'state/docs.json': D.serialize(doc) });
  const log = console.log;
  console.log = () => {};
  try { seedDocs(['--registry', registry, '--write']); } finally { console.log = log; }
  assert.equal(readFileSync(registry + '/state/docs.json', 'utf8'), D.serialize(doc));
  const next = { version: 1, main: { ...main, sha: 'new' }, refs: {} };
  assert.deepEqual(fold(doc, { 'me/nowhere': next }).repos['me/nowhere'].authorship, { ...next, refs });
});

test('a walk that cannot go on keeps why and since when, until it can', async () => {
  const prev = { version: 1, main: { sha: 'old', complete: true, files: {} }, refs: {} };
  const stuck = { req: async () => ({ status: 'diverged', total_commits: 0, commits: [] }) };
  const one = (await A.refresh(stuck, 'new', prev)).authorship, two = (await A.refresh(stuck, 'new', one)).authorship;
  assert.equal(one.main.stopped.why, 'authorship baseline is not an ancestor');
  assert.deepEqual(two, one, 'the same reason is no change to store');
  const on = (await A.refresh({ req: async () => ({ status: 'ahead', total_commits: 0, commits: [] }) }, 'new', two)).authorship;
  assert.deepEqual([on.main.sha, on.main.stopped], ['new', undefined]);
});
