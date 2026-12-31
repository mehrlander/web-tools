// The Stage's working set on the shared fake GitHub: what arrives and under
// what name, the deposit, an errand sent from its card, the block copied out,
// the link, and what each says when a read fails. stage.test.mjs holds the rest.

import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, mount, tick, until, deckGeometry } from './bootstrap.mjs';
import { STAGE_FILES, openStageParts } from './stage-source.mjs';
import { fakeGH } from './fake-gh.mjs';

const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
const document = window.document;
const commits = [], clips = [], said = [];
let refuseCopy = false;
const gh = fakeGH({
  files: {},
  methods: {
    async commitFiles(files, opts) { commits.push({ repo: this.repo, ref: this.ref, files, ...opts }); return { sha: 'c0ffee1234' }; },
    async recentFiles() { return this.req('commits?per_page=1').then(() => []); },
  },
  answers: { commits: [] },
});
window.GH = gh.GH;
window.io = { save: () => {} };
deckGeometry(window);
let urls = 0;
window.URL.createObjectURL = () => 'blob:' + (++urls);
window.URL.revokeObjectURL = () => {};
const Alpine = await startAlpine(window, [
  'lib/alpine-bundle.js', 'lib/kits/url-params.js', 'lib/kits/gz-payload.js', 'lib/kits/errands.js',
  'lib/kits/text-diff.js', 'lib/kits/git-change.js', 'lib/kits/swipe-deck.js', 'lib/kits/subject-channel.js',
  'lib/alpineComponents/path-picker.js', 'lib/alpineComponents/viewer.js', 'lib/alpineComponents/drag-splitter.js',
  ...STAGE_FILES,
]);
window.copy.text = async (t) => { if (refuseCopy) return false; clips.push(t); return true; };
Alpine.store('toast', (icon, text) => { said.push(text); });
const store = Alpine.store('browser');
store.gh = new gh.GH({ token: 't', repo: 'me/open' });
store.repo = 'me/open';
window.__app = { REGISTRY_REPO: 'me/registry', estateRepos: [] };
gh.files['mehrlander/web-tools:bookmarklets/courier-stage.js'] = 'javascript:0';
const { el, data } = await mount(window, 'stager');
await openStageParts(data);
const IN = window.StageIntake;
const local = (name, text) => IN.textItem(name, text);
const names = () => store.stage.map((it) => it.path || it.name).join(' ');
const decode = (f) => Buffer.from(f.content, 'base64').toString();
const errand = (o) => ({ ...window.Errands.normalize({ id: 'e1', note: 'n', dest: 'me/dest:res', ...o },
  { repo: 'me/registry', res: 'errands/results', name: 'e1.json' }), message: '', busy: false, armed: false, outcome: null });

beforeEach(async () => {
  data._cmpDrop(); data._rDrop();
  Object.assign(data, { errands: [], destSpec: '', sendStatus: '', compareKey: '', _cmpPair: null, noteId: null, noteDraft: '', trees: {}, treeErrs: {}, addScope: null, addQ: '', addTab: 'recent', _cache: {}, _inboxCache: {} });
  for (const k of Object.keys(gh.files)) if (!k.startsWith('mehrlander/')) delete gh.files[k];
  window.__app.estateRepos = [];
  store.stage = []; store.stageOffers = []; store.stageFocus = '';
  refuseCopy = false;
  await tick(2);
  commits.length = clips.length = said.length = gh.requests.length = 0;
});

// A DataTransfer is empty once its event has ended, which is the first await.
const transfer = ({ files = [], texts = {} }) => {
  const dt = { files, types: [...(files.length ? ['Files'] : []), ...Object.keys(texts)], getData: (t) => texts[t === 'text' ? 'text/plain' : t] || '' };
  setTimeout(() => { dt.files = []; dt.types = []; dt.getData = () => ''; }, 0);
  return dt;
};
const file = (name, type, body = name) => new window.File([body], name, { type });

test('a file dropped on the Stage lands although the app reads it first', async () => {
  window.__app.takeCorrespondenceFile = async (f) => { await f.arrayBuffer(); await tick(2); return false; };
  try { await data.onPageDrop({ dataTransfer: transfer({ files: [file('notes.txt', 'text/plain')] }) }); }
  finally { delete window.__app.takeCorrespondenceFile; }
  assert.equal(names(), 'notes.txt');
});

test('several files pasted together are all staged, and each has its pill', async () => {
  await IN.takePaste(transfer({ files: [file('one.md', 'text/markdown'), file('two.md', 'text/markdown')] }));
  assert.equal(names(), 'one.md two.md');
  assert.equal(data.offers.map((o) => o.name).join(' '), 'one.md two.md');
});

test('two pastes of one day keep two names, and the same text is staged once', () => {
  const day = new Date().toISOString().slice(0, 10);
  IN.take({ text: 'first' }); IN.take({ text: 'second' }); IN.take({ text: 'first' });
  assert.equal(names(), day + '-paste.txt ' + day + '-paste-2.txt');
});

test('Base64 tapped twice makes one file, and a pill unticked and ticked is the same file', async () => {
  await IN.takePaste(transfer({ texts: { 'text/plain': 'some words' } }));
  const src = data.offers[0];
  await data.runAction(src, { id: 'base64', label: 'Base64' });
  await data.runAction(src, { id: 'base64', label: 'Base64' });
  assert.equal(data.localItems.length, 2);
  const pill = data.offers.find((o) => o.label === 'base64');
  await data.toggleFlavor(pill);
  assert.equal(data.flavorStaged(pill), false);
  await data.toggleFlavor(pill);
  assert.equal(data.flavorStaged(pill), true, 'staged under its own name again');
});

test('a decoded picture unticked and ticked again comes back with its bytes', async () => {
  const png = [0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4, 5, 6, 7, 8, 0xff, 0xfe, 0, 1];
  await IN.takePaste(transfer({ texts: { 'text/plain': Buffer.from(png).toString('base64') } }));
  await data.runAction(data.offers[0], { id: 'unbase64', label: 'Decoded' });
  const pill = data.offers.find((o) => o.label === 'decoded');
  await data.toggleFlavor(pill); await data.toggleFlavor(pill);
  assert.deepEqual([...data.localItems.find((it) => it.name === pill.name).bytes], png);
});

test('a copied link gives two pills of two names', async () => {
  await IN.takePaste(transfer({ texts: { 'text/plain': 'https://a.example/x', 'text/uri-list': 'https://a.example/x' } }));
  assert.equal(new Set(data.offers.map((o) => o.name)).size, 2);
});

test('an address given twice in one paste is staged once', () => {
  IN.take({ text: 'o/r:a.md\no/r:a.md' });
  assert.equal(names(), 'a.md');
});

test('a note being typed is kept when another row\'s bubble is tapped', () => {
  store.stage = [local('a.md', 'a'), local('b.md', 'b')];
  data.startNote(data.items[0]); data.noteDraft = 'about a';
  data.startNote(data.items[1]);
  assert.match(store.stage.find((it) => it.noteFor)?.text || '', /about a/);
});

test('an errand\'s card sends its own files, and closes on what that send did', async () => {
  gh.files['me/open:res/unrelated.md'] = 'mine';
  data.errands = [errand()];
  store.stage = [{ repo: 'me/open', ref: '', path: 'res/unrelated.md' }, local('answer.md', 'the answer'), { ...local('other.md', 'x'), errand: 'e2' }];
  const e = data.errands[0];
  await data.completeErrand(e);
  assert.equal(data.errandOkLabel(e), 'Tap again: send 1 to me/dest:res');
  await data.completeErrand(e);
  assert.equal(commits.flatMap((c) => c.files.map((f) => f.path)).join(' '), 'res/answer.md');
  assert.equal(gh.writes.at(-1).path, 'errands/results/e1.json');
  assert.equal(data.sendArmed, false, 'the Send button keeps its two taps');
});

test('an errand whose destination cannot be read stays open', async () => {
  const before = gh.writes.length;
  data.errands = [errand({ dest: 'nowhere' })];
  store.stage = [local('answer.md', 'the answer')];
  const e = data.errands[0];
  await data.completeErrand(e); await data.completeErrand(e);
  assert.equal(commits.length + gh.writes.length - before, 0);
  assert.match(said.at(-1), /names no repository/);
});

test('a signed errand result pasted before the Stage was opened leads to its errand', async () => {
  gh.files['me/registry@background:errands/requests/late.json'] = { id: 'late', note: 'n', dest: 'me/dest:d' };
  const was = data.errandFromStore; data.errandFromStore = () => {};   // the bench this file keeps open would take it first
  store.stageErrand = 'late';
  const m = await mount(window, 'stager');
  try { await until(() => m.data.errandShown?.id === 'late', 'its card'); assert.deepEqual([m.data.errandFocus, m.data.errandsOpen], ['late', true]); }
  finally { m.done(); data.errandFromStore = was; }
});

test('the errands heading opens and closes its list, and a card stands after the row it belongs to', async () => {
  const root = window.document, was = data.errandsOpen;
  data.errands = ['one', 'two', 'three'].map((id) => errand({ id, title: 'Errand ' + id }));
  data.errandsOpen = false;
  const fold = root.querySelector('[data-errands-fold]'), body = root.querySelector('[data-errands-body]');
  const shut = () => /@max-\[42rem\]:hidden/.test(body.className);
  await until(shut, 'a narrow stage showing the heading alone');
  fold.click();
  await until(() => !shut(), 'the list');
  assert.equal(data.errandsOpen, true);
  assert.equal(fold.getAttribute('aria-expanded'), 'true');
  const rows = await until(() => { const all = [...body.querySelectorAll('[role=option]')]; return all.length === 3 && all; }, 'a row each');
  rows[1].click();
  await until(() => /Errand two/.test(body.querySelector('[data-part=detail]')?.textContent), 'its card');
  const order = (e) => +e.style.order;
  assert.ok(order(rows[1]) < order(body.querySelector('[data-part=detail]')) && order(body.querySelector('[data-part=detail]')) < order(rows[2]));
  data.errands = []; data.errandsOpen = was;
});

test('files that would land on one path are not sent', async () => {
  store.stage = [{ repo: 'me/a', ref: '', path: 'x.md' }, { repo: 'me/b', ref: '', path: 'x.md' }];
  data.destSpec = 'me/dest:d';
  await data.send(); await data.send();
  assert.equal(commits.length, 0);
  assert.match(said.at(-1), /two staged files would land on d\/x\.md/);
});

test('a dropped file is sent as the bytes it came in', async () => {
  IN.take({ bytes: new Uint8Array([0xef, 0xbb, 0xbf, 0x68, 0x69]), name: 'x.ps1', size: 5 });
  data.destSpec = 'me/dest:d';
  await data.send(); await data.send();
  assert.equal(Buffer.from(commits[0].files[0].content, 'base64').toString('hex'), 'efbbbf6869');
});

test('an inbox that did not read stops the send, and a missing manifest does not', async () => {
  store.stage = [local('a.md', 'a')];
  data.destSpec = 'me/dest';
  gh.files['me/dest:.web-tools.json'] = 500;
  await data.send(); await data.send();
  assert.equal(commits.length, 0);
  assert.match(said.at(-1), /Nothing was sent: me\/dest names its inbox/);
  delete gh.files['me/dest:.web-tools.json'];
  await data.send(); await data.send();
  assert.equal(commits[0].files[0].path, 'a.md');
});

test('a file that could not be read is named where the send reports', async () => {
  gh.files['me/a:gone.md'] = 403;
  store.stage = [local('a.md', 'a'), { repo: 'me/a', ref: '', path: 'gone.md' }];
  data.destSpec = 'me/dest:d';
  await data.send(); await data.send();
  assert.match(data.sendStatus, /^1\/2 copied to me\/dest:d in c0ffee1; not read: d\/gone\.md$/);
});

test('the block copied out is the set as it stands, and names what did not read', async () => {
  gh.files['me/a:r.md'] = 'repo text'; gh.files['me/a:gone.md'] = 500;
  store.stage = [local('old.md', 'draft'), { repo: 'me/a', ref: '', path: 'r.md' }];
  await until(() => !data.bundleBusy && data._cache['me/a:r.md'], 'the first read');
  data.startNote(data.localItems[0]); data.noteDraft = 'FIRST'; data.commitNote();
  data.startNote(data.localItems[0]); data.noteDraft = 'SECOND'; data.commitNote();
  data.startRename(data.localItems[0]); data.renameDraft = 'new.md'; data.commitRename();
  await data.copyBundle();
  assert.match(clips[0], /=== \(local\) new\.md ===\ndraft/);
  assert.match(clips[0], /SECOND/); assert.doesNotMatch(clips[0], /FIRST|old\.md/);
  store.stage = [...store.stage, { repo: 'me/a', ref: '', path: 'gone.md' }];
  await data.copyBundle();
  assert.ok(said.includes('Copied 3 files as text'), said.join('\n'));
  assert.match(said.at(-1), /^1 file could not be read: a:gone\.md|gone\.md/);
  gh.files['me/a:gone.md'] = 'back';
  await data.copyBundle();
  assert.match(clips.at(-1), /gone\.md ===\nback/, 'a failed read is asked for again');
});

test('a copy the browser refused is said, and nothing shows a check', async () => {
  store.stage = [local('a.md', 'a')];
  refuseCopy = true;
  await data.copyLink();
  assert.equal(said.at(-1), 'Copy failed');
  assert.equal(data.linkCopied, false);
});

test('a comparison that fails says why on its slide', async () => {
  store.stage = [local('a.md', 'a'), { local: true, id: 9001, name: 'z.zip', path: 'z.zip', isText: false, bytes: new Uint8Array([1]), size: 1 }];
  await data.readerAt(0, 'diff');
  await until(() => /Could not compare them: z\.zip is binary/.test(data._cmpDeck?.el.textContent), 'the reason');
  assert.match(data._cmpDeck.el.textContent, /not compared/);
  assert.ok(!said.length, 'and no toast for the neighbour nobody asked for');
});

test('changing the view while a neighbour loads draws that comparison once', async () => {
  let free; const held = new Promise((r) => { free = r; });
  gh.files['me/a:slow.md'] = async () => { await held; return 'slow'; };
  store.stage = [local('a.md', 'a'), local('b.md', 'b'), { repo: 'me/a', ref: '', path: 'slow.md' }];
  await data.readerAt(0, 'diff');
  data.setCmpView(data.cmpView === 'patch' ? 'split' : 'patch');
  data.setCmpView('unified');
  free();
  await until(() => data._cmpDiffs[1]?.rows && data._cmpDiffs[0]?.rows, 'both comparisons');
  await tick();
  const bars = [...data._cmpDeck.el.querySelectorAll('[data-title-tip="Compare against another staged file"]')];
  assert.equal(bars.length, 2, 'one bar on each of the two slides built');
});

test('a comparison that ends late leaves the one opened after it alone', async () => {
  store.stage = [local('a.md', 'a'), local('b.md', 'b'), local('c.md', 'c')];
  await data.readerAt(0, 'diff');
  await until(() => data._cmpDiffs[0]?.rows, 'the first comparison');
  const first = data._cmpDeck;
  data._cmpDeck = null;                     // Back was pressed, and its close is on the way
  await data.openCompare(0);
  await until(() => data._cmpDiffs[0]?.rows, 'the second');
  first.drop();
  assert.ok(data._cmpDeck && data._cmpDiffs[0]?.rows, 'it keeps its deck and what it drew');
  data._cmpDrop();
});

test('Browse reads the branch a target names, once, and waits for its own tree only', async () => {
  gh.files['me/open@dev:only-on-dev.md'] = 'x'; gh.files['me/open@HEAD:main.md'] = 'x';
  store.config = { stage: { targets: ['me/open@dev:inbox'] } };
  try {
    data.addTab = 'browse';
    assert.equal(new Set(data.addRows().map((r) => r.key)).size, 2, 'the repository and its branch are two rows');
    const [a, b] = [data.enter('me/open', 'dev', ''), data.loadTree('me/open', 'dev')];
    data.loadTree('me/open');
    assert.equal(data.addEmpty, '', 'not "This folder is empty." while it loads');
    await Promise.all([a, b]);
    assert.equal(data.addRows().map((r) => r.path).join(' '), 'only-on-dev.md');
    assert.equal(gh.requests.filter((r) => r.path === 'git/trees/dev').length, 1);
  } finally { store.config = null; }
});

test('Search ranks every match before it cuts, and says how many there are', async () => {
  for (let i = 0; i < 400; i++) gh.files['me/open@HEAD:a/readme-' + i + '.md'] = 'x';
  gh.files['me/b@HEAD:readme'] = 'x'; gh.files['me/b@HEAD:0-readme.md'] = 'x';
  window.__app.estateRepos = [{ repo: 'me/b' }];
  data.addTab = 'search'; data.addQ = 'readme';
  await data.loadAllTrees();
  assert.equal(data.addRows()[0].path, 'readme');
  await until(() => /100 of 402/.test(el.textContent), 'the total');
});

test('Recent says which commit list did not read', async () => {
  gh.answers.commits = 500;
  try { await data.loadRecent(true); assert.equal(data.addErr, 'Could not be read: open'); }
  finally { gh.answers.commits = []; }
  await data.loadRecent(true);
  assert.equal(data.addErr, '');
});

test('a link whose text cannot be read says so', async () => {
  await assert.rejects(window.StageLink.decodeLocals('not-a-payload'));
  window.location.hash = '#gz=not-a-payload';
  const m = await mount(window, 'stager');
  try { await until(() => said.some((t) => /text in this link could not be read/.test(t)), 'the reason'); }
  finally { m.done(); window.location.hash = ''; }
});

test('the ?stage= form gives the paths the fragment form gives', () => {
  const spec = 'stage=me/a:x%26y.md,c%2Cd.md&mode=diff', read = window.StageLink.read;
  const paths = (loc) => read(loc).items.map((it) => it.path).join(' | ');
  assert.equal(paths({ hash: '', search: '?' + spec }), 'x&y.md | c,d.md');
  assert.equal(paths({ hash: '#' + spec, search: '' }), 'x&y.md | c,d.md');
  assert.equal(paths({ hash: '', search: '?stage=me%2Fa%3Ax.md' }), 'x.md', 'and one a messenger encoded whole');
});

test('a ?stage= link reads the same encoded in part, and after the app has written its address', () => {
  const read = (search) => window.StageLink.read({ hash: '', search }).items.map(window.StageLink.fmtItem).join(' | ');
  assert.equal(read('?stage=me/a%40main:x.md;me%2Fb:y.md'), 'me/a@main:x.md | me/b:y.md');
  assert.equal(read('?stage=me/a@claude%2Fx:docs/a.md'), 'me/a@claude/x:docs/a.md');
  const written = window.UrlParams.text(new URLSearchParams('?view=stage&stage=me/a@main:x%26y.md,z.md;me/b:y.md'));
  assert.equal(read(written), 'me/a@main:x&y.md | me/a@main:z.md | me/b:y.md', 'a reload opens the same files');
});

test('code is drawn at half its indentation and a document as it is', async () => {
  const md = '1. one\n\n    - nested\n';
  store.stage = [local('a.md', md), local('b.py', 'def f():\n    return 1\n')];
  await data.readerAt(0);
  const shown = (n) => data._rViewer(n)?.fileContent ?? data._rViewer(n)?.content;
  await until(() => shown(0) && shown(1), 'both files');
  assert.equal(shown(0), md);
  assert.equal(shown(1), 'def f():\n  return 1\n');
});

test('a draft pull request that fails does not undo the word on the commit', async () => {
  data.gitChangeCreateBranch = data.gitChangeOpenDraftPr = true;
  const G = gh.GH.prototype, kit = window.GitChange, pull = G.createPull;
  window.GitChange = { ...kit, verifyEnvelope: async () => ({ valid: true }), inspectChange: async () => ({ changedFiles: [], objects: new Map() }) };
  G.createPull = async () => { throw new Error('Validation Failed'); };
  gh.answers['git/commits/base'] = { tree: { sha: 't' } };
  try {
    store.stage = [local('c.git-change.json', JSON.stringify({ schema: 'git-change/1', repository: 'me/open', proposed_branch: 'b', base: 'base', expected_tree: 't', payload: { data: 'x' }, commit: { subject: 's', message: 's' } }))];
    await tick(2);
    await data.executeGitChangeApply();
    assert.match(data.sendStatus, /^Committed c0ffee12 to b$/);
    assert.match(said.at(-1), /^Committed c0ffee12 to b, but the draft pull request could not be opened: Validation Failed$/);
    window.GitChange = null;
    await data.verifyGitChange();
    assert.equal(data.gitChangeVerified, 'unchecked');
  } finally { window.GitChange = kit; if (pull) G.createPull = pull; else delete G.createPull; delete gh.answers['git/commits/base']; }
});

test('a method that files its own result shows no script, and says where it runs', () => {
  const card = (method) => ({ run: { method } });
  for (const m of ['codex-errand', 'claude-errand', 'agent-ticket', 'lenovo-daemon', 'workflow-run'])
    assert.ok(!data.errandByHand(card(m)) && data.errandElsewhere(card(m)), m);
  for (const m of ['ise-f5', 'console-enter', 'computer-use', 'courier-bookmark']) assert.ok(data.errandByHand(card(m)) && !data.errandElsewhere(card(m)), m);
});
