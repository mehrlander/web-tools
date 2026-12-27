// Projects and research share repository declarations, including auth and refresh.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { makeWindow, mount, readerSees, startAlpine, tick, repoRoot, until, STATE_FILES } from './bootstrap.mjs';
import { marked } from 'marked';
import { MAP_FILES, mapScope } from './map-source.mjs';

const { window, problems } = makeWindow();
// A declaration outside web-tools-private is ignored with one console warning
// per repository (Programs.rows); the fixture holds some on purpose, so
// those warnings are checked on their own and set aside here.
const strayWarning = ([level, msg]) => level === 'warn' && /^Programs: \S+ declares programs/.test(msg);
const unexpected = () => problems.filter(p => !strayWarning(p));
const Alpine = await startAlpine(window, ['lib/kits/csv.js', 'lib/kits/panel-tip.js', 'lib/vanilla-bundle.js', 'lib/kits/research-parts.js', ...STATE_FILES, 'lib/kits/work-declarations.js',
  'lib/kits/programs.js', ...MAP_FILES]);
window.__app = Alpine.reactive({ mapTab: 'research', _authState: 'public',
  hasToken(){ return this._authState === 'auth'; } });
window.history.replaceState({}, '', '?view=map&tab=research&use=codex/research-preview');
window.TOKEN = '';
window.marked = marked;
// Every program is declared in web-tools-private (Programs.HOME).
const hub = 'mehrlander/web-tools', home = 'mehrlander/home', priv = 'mehrlander/web-tools-private';
const account = (path, label, kind = 'probe') => ({ path, label, kind });
const manifests = {
  [hub]: { research: [account('research/excel/README.md', 'Excel findings')], tracker: 'tracker/board.md',
    programs: [{ name: 'ignored', label: 'Declared outside web-tools-private' }] },
  [priv]: { estate: true, tracker: 'tracker/board.md', programs: [{ name: 'surfacing', label: 'Surfacing', icon: 'ph-megaphone', path: 'programs/surfacing',
      governs: ['docs/CONVERSATION.md', 'python/showing.py'], measures: ['owner/private@background:state/closings.json'],
      reviewers: ['portable:owner-proxy'], views: ['?view=map&tab=showing'] }, { label: 'unnamed' }] },
  [home]: { estate: true, projects: [
    { path: 'projects/text', label: 'Text', tracker: false },
    { path: 'projects/text/nested', label: 'Nested', tracker: 'boards/text.md' },
    'projects/budget',
  ], research: [
    { ...account('projects/text/probes/README.md', 'Text findings'), lifecycle: 'maintaining' },
    account('projects/text/nested/research/README.md', 'Nested findings'),
    account('projects/budget/research/reports/README.md', 'Outside reports', 'exploration'),
    account('projects/text/studies/README.md', '<b>A study</b>'),
  ] },
  'mehrlander/outside': { estate: false, research: [account('research/README.md', 'Excluded')] },
  'mehrlander/gone': null,
};
// A program page's reads: the commits that touched each watched path (one
// shared by both, so the page joins them by sha), and the notes store.
const commit = (sha, date, message) => ({ sha, html_url: 'https://github.com/' + hub + '/commit/' + sha,
  commit: { message, committer: { date } } });
const commits = {
  'docs/CONVERSATION.md': [commit('c3c3c3c3c3', '2026-11-10T12:00:00Z', 'Both files at once\n\nBody'), commit('c1c1c1c1c1', '2026-11-01T12:00:00Z', 'The oldest')],
  'python/showing.py': [commit('c3c3c3c3c3', '2026-11-10T12:00:00Z', 'Both files at once\n\nBody'), commit('c2c2c2c2c2', '2026-11-05T12:00:00Z', 'The middle one')],
};
const charterAbout = hub + ':programs/surfacing/README.md';
// A charter whose Plots table the page lists: links resolve from the charter's
// folder, code stays code, and the table under Measures is not read.
const charterMd = ['# Surfacing', '', 'The charter, *rendered*.', '', '## Plots', '',
  '| Plot | Covers |', '| --- | --- |',
  '| Reply | what a reply hands over, in [`CONVERSATION.md`](../../docs/CONVERSATION.md) |',
  '| Showing | the link, from `showing.py` and the [Map](https://example.com/?view=map) |', '',
  '## Measures', '', '| Area | Measure |', '| --- | --- |', '| Reply | closings |', ''].join('\n');
const notes = [
  { id: 'n1', at: '2026-11-02T10:00:00Z', author: 'owner', about: charterAbout, text: 'The first note' },
  { id: 'n2', at: '2026-11-03T10:00:00Z', author: 'claude', about: charterAbout + '#scope', text: 'On a section' },
  { id: 'n3', at: '2026-11-04T10:00:00Z', author: 'owner', about: 'note:n1', text: 'A reply' },
  { id: 'n4', at: '2026-11-05T10:00:00Z', author: 'owner', about: hub + ':docs/APP.md', text: 'Another file' },
];
const asked = [], failures = new Set();
let heldHub, homeRef = 'main';
window.GH = class {
  static FRESH = { cache: 'no-store' };
  static refFor(repo){ return repo === home ? homeRef : repo === hub ? 'codex/research-preview' : 'main'; }
  constructor(opts){ this.opts = opts; }
  async req(url){
    asked.push({ ...this.opts, file: url });
    if (url.startsWith('commits?')) return commits[new URLSearchParams(url.slice(8)).get('path')] || [];
    const paths = this.opts.repo === home ? ['projects/text/probes/README.md', 'projects/text/probes/probes.csv',
      'projects/text/probes/view.html', 'projects/text/probes/run.py', 'projects/text/other.md'] : [];
    return { tree: paths.map(path => ({ path, type: 'blob' })) };
  }
  async get(file, opts){
    asked.push({ ...this.opts, file, cache: opts?.cache });
    if (file === '.web-tools.json') {
      if (this.opts.repo === hub && heldHub) { const pending = heldHub; heldHub = null; return pending; }
      if (failures.has(this.opts.repo)) throw new Error('Temporary failure');
      return { text: JSON.stringify(manifests[this.opts.repo]) };
    }
    if (file === 'programs/surfacing/README.md') return { text: charterMd };
    if (file === 'programs/plain/README.md') return { text: '# Plain\n\nA charter with [no areas](../../docs/APP.md).\n\n## Measures\n\n| A | B |\n| --- | --- |\n| x | y |\n' };
    if (file === 'notes/notes.jsonl' && this.opts.repo === 'mehrlander/web-tools-private')
      return { text: notes.map(n => JSON.stringify(n)).join('\n') + '\n' };
    if (file === 'state/configs.json') return { text: JSON.stringify({ repos:
      Object.fromEntries(Object.entries({ ...manifests, [hub]: { research: [] } })
        .map(([repo, config]) => [repo, { config }])) }) };
    return { text: readFileSync(path.join(repoRoot, file), 'utf8') };
  }
};
const { el } = await mount(window, 'map()');
const data = await mapScope(el, Alpine, tick);
async function settled(){
  await tick(3);
  await until(() => !data.workLoading, 'the declarations to settle');
  await tick();
}
await settled();

test('public deep link reads the selected hub revision without private requests', () => {
  assert.deepEqual(unexpected(), []);
  assert.equal(data.researchRows.length, 1);
  assert.equal(data.researchRows[0].ref, 'codex/research-preview');
  assert.ok(!asked.some(a => a.file === 'state/configs.json'));
  assert.match(el.querySelector('[data-map-research]').textContent, /Excel findings/);
});

test('auth arrival includes declared member research and preserves the live hub', async () => {
  window.TOKEN = 'fixture-token'; window.__app._authState = 'auth';
  await settled();
  assert.deepEqual([...data.workSources.map(s => s.repo)], [hub, home, priv]);
  assert.equal(data.researchAccounts.length, 5);
  assert.equal(data.researchAccounts[0].label, 'Excel findings');
  assert.ok(asked.filter(a => a.file === 'state/configs.json').every(a =>
    a.repo === 'mehrlander/web-tools-private' && a.ref === 'main' && a.cache === 'no-store'));
  assert.equal(el.querySelector('[data-map-research] b'), null, 'labels render as text');
});

// Tracker tasks were retired on 2026-12-09. A `tracker` key another repo's
// .web-tools.json still carries is ignored, not an error.
test('a leftover tracker key is ignored, and research belongs to the nearest project', () => {
  const rows = data.workRows.filter(r => r.repo === home);
  assert.deepEqual([...rows.map(r => 'tracker' in r)], [false, false, false, false]);
  assert.deepEqual([...rows.slice(1, 3).map(r => r.probes + r.explorations)], [2, 1]);
});

test('a folder account lists the files beside its write-up by kind', async () => {
  await data.loadResearchTrees();
  const text = data.researchAccounts.find(r => r.label === 'Text findings');
  assert.deepEqual([...data.researchParts(text).map(p => p.key + ':' + p.files.length)], ['pages:1', 'data:1', 'scripts:1']);
  assert.deepEqual([...data.researchParts(data.researchAccounts.find(r => r.label === 'Excel findings'))], []);
  assert.equal(data.researchDate({ path: 'research/2026-11-16-x/README.md' }), '2026-11-16');
  const was = data.openFileDeck; let deck;
  data.openFileDeck = (rows, at) => { deck = rows[at]; };
  data.openResearchAccount(text);
  data.openFileDeck = was;
  assert.deepEqual([deck.subject, deck.path], ['Text findings', home + '@main:projects/text/probes/README.md'], 'its title opens it under its label');
  // A probe's card links its page, at the version the view runs at.
  assert.equal(data.probeHref(text), '../pages/toss-render.html#gh=' + hub + '@codex/research-preview:pages/probe.html?src='
    + encodeURIComponent(home + ':projects/text/probes/README.md'));
});

test('a declared lifecycle rides on the account, and an unknown one invalidates it', () => {
  assert.equal(data.researchAccounts.find(r => r.label === 'Text findings').lifecycle, 'maintaining');
  const entry = { path: 'research/x.md', label: 'X', kind: 'probe' };
  assert.ok(data.validResearchEntry(entry));
  for (const lifecycle of ['planning', 'investigating', 'concluded', 'maintaining', 'revising']) assert.ok(data.validResearchEntry({ ...entry, lifecycle }));
  assert.ok(!data.validResearchEntry({ ...entry, lifecycle: 'finished' }));
});

test('a repository on the registry hidden list leaves research, its strip and projects', async () => {
  window.__app.estateHidden = [home];
  try {
    await tick();
    assert.deepEqual([...data.workSources.map(s => s.repo)], [hub, home, priv], 'the read is unchanged');
    assert.deepEqual([...data.researchAccounts.map(r => r.repo)], [hub]);
    assert.ok(!data.researchRepoItems.some(i => i.key === home));
    assert.ok(!data.workRows.some(r => r.repo === home));
  } finally { window.__app.estateHidden = []; }
  await tick();
  assert.equal(data.researchAccounts.length, 5);
});

test('an exploration count opens the Exploration tab on that project, and filters without moving files', () => {
  data.showProjectResearch(data.workRows.filter(r => r.repo === home && r.kind === 'project')[2], 'exploration');
  assert.equal(data.mapTab, 'exploration');
  assert.deepEqual([...data.researchRows.map(r => r.label)], ['Outside reports']);
  data.researchQ = 'absent'; assert.equal(data.researchRows.length, 0);
  data.researchQ = ''; data.researchProject = ''; data.researchRepo = ''; data.setTab('research');
});

test('Projects lists each repository as a workspace with its projects and the parts each has', async () => {
  const rows = data.workRows, at = key => rows.find(r => r.key === key);
  assert.deepEqual([...rows.map(r => r.kind)], ['repo', 'repo', 'project', 'project', 'project', 'repo']);
  const held = r => r.probes + r.explorations;
  assert.equal(held(at(home)), data.researchAccounts.filter(r => r.repo === home).length, 'a repository counts its projects\' research too');
  assert.equal(held(at(home + ':projects/text')), 2);
  assert.ok(rows.every(r => data.workParts(r).every(p => p.n && (p.href || p.kind || p.k === 'projects'))), 'every part but the project count opens something');
  assert.ok(rows.every(r => !('tracker' in r)), 'a leftover tracker key reaches no row');
  data.workQ = 'nested';
  assert.deepEqual([...data.workRows.map(r => r.key)], [home, home + ':projects/text/nested'], 'a match keeps its repository as heading');
  data.workQ = '';
});

test('a workspace shows the app it has once, and an inbox by its file count only where the folder is there', () => {
  const parts = row => data.workParts({ projects: 0, probes: 0, explorations: 0, ref: 'main', path: '', kind: 'repo', key: row.repo, ...row }).map(p => p.n);
  assert.deepEqual([...parts({ repo: hub })], ['App'], 'the hub is the app');
  const page = data.workAppPage({ repo: home, config: { pages: [{ path: 'x.html', appView: true }, { path: 'app/index.html', appView: true }] } });
  assert.equal(page, home + ':app/index.html');
  assert.equal(new URL(data.workAppHref(page)).searchParams.get('app'), page);
  const box = { repo: home, inbox: 'dump' }, at = home + '@main:dump';
  assert.deepEqual([...parts(box)], ['Inbox'], 'not read yet');
  data.workInboxes[at] = 2; assert.deepEqual([...parts(box)], ['Inbox 2']);
  data.workInboxes[at] = null; assert.deepEqual([...parts(box)], []);
  delete data.workInboxes[at];
});

test('a research count opens a list of as many accounts', () => {
  for (const row of data.workRows) for (const [kind, n] of [['probe', row.probes], ['exploration', row.explorations]]) {
    if (!n) continue;
    data.showProjectResearch(row, kind);
    assert.equal(data.researchRows.length, n, row.key + ' ' + kind);
  }
  data.researchProject = ''; data.researchRepo = ''; data.setTab('research');
});

test('Map keeps program declarations for agent ownership without a Programs tab', () => {
  const rows = data.programRows;
  assert.deepEqual([...rows.map(p => p.key)], [priv + ':surfacing'],
    'a program without a name is not a row, and one declared outside web-tools-private is not read');
  const p = rows[0];
  assert.deepEqual([...p.watches.map(w => w.repo + ':' + w.path)], [priv + ':docs/CONVERSATION.md', priv + ':python/showing.py'],
    '`governs` read as the alias of `watches`, each path in the declaring repo');
  assert.equal(data.drawsTab('programs'), false);
  assert.doesNotMatch(readerSees(el), /\bPrograms\b|Surfacing/, 'and the page offers no list of them');
});

test('Docs omits research folders and declared studies while keeping neighboring documents', () => {
  assert.equal(data.isResearchDocument(home, 'projects/text/probes/run.md'), true);
  assert.equal(data.isResearchDocument(home, 'projects/text/studies/results.md'), true);
  assert.equal(data.isResearchDocument(home, 'projects/text/studies-other/README.md'), false);
  assert.equal(data.isResearchDocument(home, 'projects/text/README.md'), false);
});

test('a config refresh follows a selected repo revision and reports invalid declarations', async () => {
  homeRef = 'codex/home-preview';
  manifests[home].research.push(account('../outside.md', 'Invalid'));
  window.document.dispatchEvent(new window.Event('web-tools:configs-refreshed'));
  await settled();
  assert.match(data.workError, /invalid research declaration/);
  assert.equal(data.researchAccounts.length, 5);
  assert.ok(asked.some(a => a.repo === home && a.file === '.web-tools.json' && a.ref === homeRef));
  assert.equal(data.researchAccounts.find(a => a.repo === home).ref, homeRef);
  manifests[home].research.pop();
  for (const p of ['docs/report.md', 'research/../report.md', 'C:/report.md', 'research/\\report.md', '/report.md'])
    assert.equal(data.validResearchEntry(account(p, 'Invalid')), false, p);
});

test('failed source reads remain retryable, and a slow earlier request cannot overwrite a refresh', async () => {
  failures.add(hub); await data.loadWorkDeclarations(true);
  assert.match(data.workError, /Web Tools declarations unavailable/);
  failures.delete(hub); await data.loadWorkDeclarations();
  assert.equal(data.workError, '');
  let release;
  heldHub = new Promise(resolve => { release = resolve; });
  const older = data.loadWorkDeclarations(true);
  await data.refreshWorkDeclarations();
  release({ text: JSON.stringify({ research: [account('research/old.md', 'Obsolete')] }) });
  await older;
  assert.equal(data.researchAccounts[0].label, 'Excel findings');
});

// The Icons tab reads the declarations for its Projects and Programs families
// without being one of the tabs above, so a refresh must re-read what was asked
// for rather than what the open tab needs.
test('a config refresh re-reads declarations asked for from any tab', async () => {
  data.setTab('aims');
  await data.loadWorkDeclarations(true);
  asked.length = 0;
  window.document.dispatchEvent(new window.Event('web-tools:configs-refreshed'));
  await settled();
  assert.ok(asked.some(a => a.repo === home && a.file === '.web-tools.json'), 'the private repository is read again');
  assert.ok(data.workSources.some(s => s.repo === home));
});

test('signing out removes private research even while another tab is open', async () => {
  data.setTab('aims');
  window.TOKEN = ''; window.__app._authState = 'public';
  await settled();
  assert.deepEqual([...data.workSources.map(s => s.repo)], [hub]);
  data.setTab('research'); await settled();
  assert.deepEqual([...data.workSources.map(s => s.repo)], [hub]);
  assert.deepEqual(unexpected(), []);
});

test('the published hub accounts exist outside docs', () => {
  const config = JSON.parse(readFileSync(path.join(repoRoot, '.web-tools.json'), 'utf8'));
  for (const r of config.research) {
    assert.ok(data.validResearchEntry(r), r.path);
    assert.ok(existsSync(path.join(repoRoot, r.path)), r.path);
  }
});

test('switching tab groups tolerates a reveal queued for a removed subview', () => {
  assert.doesNotThrow(() => data.revealTab(window.document.createElement('button')));
});

test('a program declared outside web-tools-private is ignored with one console warning per repository', () => {
  const warned = problems.filter(strayWarning).map(([, msg]) => msg.split(' ')[1]);
  assert.ok(warned.length > 0, 'the fixture\'s stray declarations are warned about');
  assert.deepEqual([...new Set(warned)].sort(), ['mehrlander/web-tools'].filter(r => warned.includes(r)).sort());
  const before = problems.length;
  window.Programs.rows([{ repo: 'mehrlander/web-tools', config: { programs: [{ name: 'again' }] } }]);
  assert.equal(problems.length, before, 'a repository already warned about is not warned about again');
  assert.ok(warned.every(r => ['mehrlander/web-tools'].includes(r)), 'only repositories other than web-tools-private');
});
