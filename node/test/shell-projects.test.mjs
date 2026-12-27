// The sidebar Repos index's PROJECT rows: a repo carrying several workspaces
// declares them in its manifest's `projects` field, and the shell renders them
// indented under the repo's row.
// This holds the halves that could drift apart silently: the normalizer
// (repoProjects: string/object entries, junk dropped), the
// PROJECT VIEW a row opens (goProject, its deep link, the README read), and the
// markup wiring for both sidebar lists, the estate's nested one and the repo's
// own.
//
// The shell's app() lives inline in app/index.html, so the test evaluates the
// plain <script> block against stubs via the shared shell.mjs
// harness (see its header for the tactic and its provenance).

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { page, makeShell } from './shell.mjs';
import { drawPart, drawn, SIDEBAR, PROJECT } from './shell-draw.mjs';
import { fakeGH } from './fake-gh.mjs';
import { makeWindow, runLib, until, withMarkdown } from './bootstrap.mjs';
import { marked } from 'marked';
import createDOMPurify from 'dompurify';

// A shell on me/home, whose manifest is `config`, with a second repo of the
// estate beside it. `set` puts it on the view the case draws.
const TWO = { path: 'projects/a', label: 'Two A' };
function shellOn(config, set = () => {}) {
  const made = makeShell({ browserStore: { repo: 'me/home', ref: '', defaultRef: 'main', repoObj: null, config } });
  const { shell } = made;
  Object.assign(shell, {
    syncUrl: () => {}, refreshProjectPane: () => {},
    estateConfigs: { 'me/home': config, 'me/two': { projects: [TWO] } },
    estateRepos: [{ repo: 'me/home', short: 'home', priv: null }, { repo: 'me/two', short: 'two', priv: true }],
    projectIconSrc: (repo, p) => (p.icon ? 'data:' + repo + ':' + p.icon : ''),
  });
  set(shell);
  return made;
}
const inEstate = (shell) => { shell.view = 'docs'; };
const inRepo = (shell) => { shell.view = 'files'; };
const TWO_PROJECTS = { projects: [{ path: 'projects/a', label: 'Alpha', icon: 'a.svg' }, { path: 'projects/b', label: 'Beta' }] };
const named = (nodes) => nodes.map((n) => n.textContent.replace(/\s+/g, ' ').trim());

test('repoProjects: absent, non-array, or empty config yields no rows', () => {
  const { shell } = makeShell();
  shell.estateConfigs = {};
  assert.deepEqual(shell.repoProjects('mehrlander/home'), []);
  shell.estateConfigs = { 'mehrlander/home': { estate: true } };
  assert.deepEqual(shell.repoProjects('mehrlander/home'), []);
  shell.estateConfigs = { 'mehrlander/home': { projects: 'projects/budget-drs' } };
  assert.deepEqual(shell.repoProjects('mehrlander/home'), [], 'a bare string field is not a list');
});

test('repoProjects: string and object entries normalize to {path, label, inbox, powershellOutpost}', () => {
  const { shell } = makeShell();
  shell.estateConfigs = {
    'mehrlander/home': {
      projects: [
        'news',
        { path: 'projects/budget-drs' },
        // A `ph-` icon is kept as given: the rows draw it as that glyph.
        { path: 'projects/budget-wa/', label: 'WA budget', icon: 'ph-bank' },
      ],
    },
  };
  assert.deepEqual(shell.repoProjects('mehrlander/home'), [
    { path: 'news', label: 'news', landing: '', icon: '', inbox: null, powershellOutpost: '' },
    { path: 'projects/budget-drs', label: 'budget-drs', landing: '', icon: '', inbox: null, powershellOutpost: '' },
    { path: 'projects/budget-wa', label: 'WA budget', landing: '', icon: 'ph-bank', inbox: null, powershellOutpost: '' },
  ]);
});

test('repoProjects: a landing is kept as a root-relative path, junk reads as undeclared', () => {
  const { shell } = makeShell();
  shell.estateConfigs = {
    'mehrlander/home': {
      projects: [
        { path: 'projects/a', landing: 'projects/a/app/view/app.html' },
        { path: 'projects/b', landing: '/projects/b/index.html/' },  // stray slashes trimmed
        { path: 'projects/c', landing: '' },
        { path: 'projects/d', landing: 42 },
        { path: 'projects/e' },
      ],
    },
  };
  assert.deepEqual(shell.repoProjects('mehrlander/home').map(p => p.landing), [
    'projects/a/app/view/app.html',
    'projects/b/index.html',
    '', '', '',
  ]);
});

test('repoProjects: junk entries drop instead of throwing', () => {
  const { shell } = makeShell();
  shell.estateConfigs = {
    'mehrlander/home': { projects: [null, 42, {}, { path: '' }, { label: 'no path' }, 'ok'] },
  };
  assert.deepEqual(shell.repoProjects('mehrlander/home'),
    [{ path: 'ok', label: 'ok', landing: '', icon: '', inbox: null, powershellOutpost: '' }]);
});

// The workspace's own tray, and the reason it is DECLARED rather than derived:
// an inbox is a write target and a wrong guess files a deposit into a plausible folder
// nothing drains. The parser is the page's own, window.RepoAddress.
test('repoProjects: an inbox parses in the repo-level grammar, and stays optional', () => {
  const { shell } = makeShell();
  shell.estateConfigs = {
    'mehrlander/home': {
      projects: [
        { path: 'projects/wps', inbox: 'projects/wps/dump' },
        { path: 'projects/b', inbox: '@drop:incoming' },
        { path: 'projects/c', inbox: 'mehrlander/other@v2:tray' },
        { path: 'projects/d' },
        { path: 'projects/e', inbox: 42 },
      ],
    },
  };
  assert.deepEqual(shell.repoProjects('mehrlander/home').map(p => p.inbox), [
    { repo: 'mehrlander/home', ref: '', dir: 'projects/wps/dump' },
    { repo: 'mehrlander/home', ref: 'drop', dir: 'incoming' },
    { repo: 'mehrlander/other', ref: 'v2', dir: 'tray' },
    null,
    null,
  ]);
});

test('openProject switches the repo, then opens the project view', async () => {
  const { shell, browserStore } = makeShell({ browserStore: { repo: '' } });
  const calls = [];
  shell.ensureBrowser = async (repo) => { calls.push(['ensure', repo]); browserStore.repo = repo; };
  shell.syncUrl = () => {};
  await shell.openProject('mehrlander/home', { path: 'projects/budget-drs' });
  assert.deepEqual(calls, [['ensure', 'mehrlander/home']]);
  assert.equal(shell.view, 'project');
  assert.equal(shell.projectPath, 'projects/budget-drs');
});

test('openProject does not navigate when the repo switch failed', async () => {
  const { shell } = makeShell({ browserStore: { repo: 'mehrlander/web-tools' } });
  const calls = [];
  shell.ensureBrowser = async () => { calls.push('ensure'); /* pickByName failed; repo unchanged */ };
  shell.syncUrl = () => {};
  await shell.openProject('mehrlander/home', { path: 'projects/budget-drs' });
  assert.deepEqual(calls, ['ensure'], 'a failed switch must not open a project in the wrong repo');
  assert.notEqual(shell.view, 'project');
});

test('goProject sets the view and normalizes the path, and the pane reads the README', () => {
  const { shell } = makeShell({ browserStore: { repo: 'mehrlander/home' } });
  const reads = [];
  shell.syncUrl = () => {};
  shell.loadProjectReadme = async () => { reads.push(shell.projectPath); };
  shell.goProject('projects/budget-wa/');
  shell.refreshProjectPane();
  assert.equal(shell.view, 'project');
  assert.equal(shell.projectPath, 'projects/budget-wa', 'a trailing slash is trimmed');
  assert.deepEqual(reads, ['projects/budget-wa']);
  // An empty path is not a destination.
  shell.goProject('');
  assert.equal(shell.projectPath, 'projects/budget-wa');
});

test('the open project resolves to its declared entry, or a derived one', () => {
  const { shell } = makeShell({ browserStore: { repo: 'mehrlander/home' } });
  shell.estateConfigs = {
    'mehrlander/home': { projects: [{ path: 'projects/a', label: 'Alpha' }] },
  };
  shell.syncUrl = () => {};
  shell.loadProjectReadme = async () => {};
  shell.goProject('projects/a');
  assert.deepEqual(shell.project, { path: 'projects/a', label: 'Alpha', landing: '', icon: '', inbox: null, powershellOutpost: '' });
  // A deep link may name a workspace the manifest has not caught up with; the
  // view still opens, on the conventions the path itself implies.
  shell.goProject('projects/unlisted');
  assert.deepEqual(shell.project, { path: 'projects/unlisted', label: 'unlisted', landing: '', icon: '', inbox: null, powershellOutpost: '' });
});

test('repoProjects prefers the OPEN repo\'s live manifest over the estate cache', () => {
  const { shell, browserStore } = makeShell({ browserStore: { repo: 'mehrlander/home' } });
  shell.estateConfigs = { 'mehrlander/home': { projects: ['stale'] } };
  browserStore.config = { projects: ['live'] };
  assert.deepEqual(shell.repoProjects('mehrlander/home').map(p => p.path), ['live'],
    'inside a repo the manifest at the browsed ref wins over the main-derived cache');
  // Any other repo still reads the cache, which is all there is for one you are
  // not standing in.
  shell.estateConfigs['mehrlander/other'] = { projects: ['cached'] };
  assert.deepEqual(shell.repoProjects('mehrlander/other').map(p => p.path), ['cached']);
});

// A document the shell draws, over the real parser: the README of projects/a.
const { window: dom } = makeWindow();
Object.assign(dom, { marked, DOMPurify: createDOMPurify(dom) });
runLib(dom, 'lib/kits/repo-address.js', 'lib/kits/src-doc.js', 'lib/kits/md-doc.js');
function readerOf(files, over = {}) {
  const { GH, reads: calls } = fakeGH({ files }), store = { repo: 'me/home', ref: 'main', defaultRef: 'main', gh: new GH({ repo: 'me/home', ref: 'main' }), config: null, ...over };
  const notes = [], made = makeShell({ browserStore: store, dom: dom.document, win: {
    mdDoc: dom.mdDoc, markdownHtml: dom.markdownHtml, GuideRender: { needMarked: async () => {} }, __note: (e, { why }) => notes.push(why) } });
  made.win.GH = GH;
  made.shell.projectPath = 'projects/a';
  const box = dom.document.createElement('article');
  return { ...made, store, notes, calls, draw: () => { box.innerHTML = made.shell.texts.project.html; return box; } };
}

test('a relative link in a README names its file on GitHub, and a tap opens it here', async () => {
  const { shell, draw } = readerOf({ 'me/home:projects/a/README.md': ['[one](rules.csv)', '[two](lenses/x.md#top)', '[three](proposals/)',
    '[four](../text/README.md)', '[five](https://example.com/a)', '[six](../../../../escape.md)', '[seven](#the-end)', '# The end'].join('\n\n') });
  await shell.loadProjectReadme();
  const links = [...draw().querySelectorAll('a')], opened = [];
  assert.deepEqual(links.slice(0, 5).map((a) => a.getAttribute('href')), [
    'https://github.com/me/home/blob/main/projects/a/rules.csv',
    'https://github.com/me/home/blob/main/projects/a/lenses/x.md#top',
    'https://github.com/me/home/tree/main/projects/a/proposals',
    'https://github.com/me/home/blob/main/projects/text/README.md', 'https://example.com/a']);
  shell.openFile = (p) => opened.push(['file', p]);
  shell.openFolder = (p) => opened.push(['folder', p]);
  const click = (a, over) => { let prevented = false; shell.followDocLink({ target: a, currentTarget: draw(), preventDefault: () => { prevented = true; }, ...over }); return prevented; };
  // own way: which heading was scrolled to is what is asked
  dom.Element.prototype.scrollIntoView = function () { opened.push(['heading', this.textContent]); };
  assert.deepEqual(links.map((a) => click(a)), [true, true, true, true, false, false, true]);
  assert.deepEqual(opened, [['file', 'projects/a/rules.csv'], ['file', 'projects/a/lenses/x.md'], ['folder', 'projects/a/proposals'],
    ['file', 'projects/text/README.md'], ['heading', 'The end']]);
  assert.equal(click(links[0], { ctrlKey: true }), false, 'a new tab is the browser\'s');
});

test('a README that did not read says so and is asked for again; one that is not there does not', async () => {
  let answer = 403;
  const { shell, notes, calls, draw } = readerOf({ 'me/home:projects/a/README.md': () => answer });
  await shell.loadProjectReadme();
  assert.match(shell.texts.project.error, /README\.md did not read: .*403/);
  assert.equal(notes.length, 1);
  answer = '# A\n\nHello';
  await shell.loadProjectReadme();
  assert.match(draw().textContent, /Hello/);
  const read = calls.length;
  await shell.loadProjectReadme();
  assert.equal(calls.length, read, 'and not again once it is here');
  const none = readerOf({});
  await none.shell.loadProjectReadme();
  assert.deepEqual([none.shell.texts.project.error, none.shell.texts.project.html, none.notes], ['', '', []]);
});

test('a README that arrives after another project was opened is dropped', async () => {
  let arrive;
  const { shell, draw } = readerOf({ 'me/home:projects/a/README.md': () => new Promise((r) => { arrive = () => r('from A'); }), 'me/home:projects/b/README.md': 'from B' });
  const first = shell.loadProjectReadme();
  await until(() => arrive);
  shell.projectPath = 'projects/b';
  await shell.loadProjectReadme();
  arrive();
  await first;
  assert.equal(draw().textContent.trim(), 'from B');
});

test('projectGithubUrl points at the folder, at the ref a row tap would browse', () => {
  // The real link builder, so the encoding contract is exercised rather than
  // restated: lib/kits/github-links.js only assigns onto window.
  const win = {};
  new Function('window', readFileSync(path.join(repoRoot, 'lib/kits/github-links.js'), 'utf8'))(win);
  const { shell, browserStore } = makeShell({
    win, browserStore: { repo: 'mehrlander/web-tools', ref: 'main', defaultRef: 'main' },
  });
  const p = { path: 'projects/budget-wa' };
  // A repo you are not browsing: no ref to name, so HEAD.
  assert.equal(shell.projectGithubUrl('example/notes', p),
    'https://github.com/example/notes/tree/HEAD/projects/budget-wa');
  // The open repo, off its default branch: the browsed ref is stamped.
  browserStore.ref = 'claude/some-branch';
  assert.equal(shell.projectGithubUrl('mehrlander/web-tools', p),
    'https://github.com/mehrlander/web-tools/tree/claude/some-branch/projects/budget-wa');
  // The browsed ref belongs to the open repo only; another repo's row still
  // names no ref.
  assert.equal(shell.projectGithubUrl('example/notes', p),
    'https://github.com/example/notes/tree/HEAD/projects/budget-wa');
});

test('a project deep-links as ?repo&view=project&project=', () => {
  const { shell, history } = makeShell({
    browserStore: { repo: 'mehrlander/home', ref: 'main', defaultRef: 'main' },
  });
  const stamped = [];
  history.pushState = (a, b, url) => stamped.push(url);
  history.replaceState = (a, b, url) => stamped.push(url);
  shell.loadProjectReadme = async () => {};
  shell.goProject('projects/budget-wa');
  const last = stamped.at(-1);
  assert.match(last, /view=project/);
  // `/` is written plain, as the address grammar's own separator (syncUrl).
  assert.match(last, /project=projects\/budget-wa/);
  assert.match(last, /repo=mehrlander\/home/);
  // Leaving the view drops both keys rather than stranding them on the next URL.
  shell.view = 'landing';
  shell.syncUrl();
  assert.doesNotMatch(stamped.at(-1), /view=project|project=/);
});

test('parseUrl reads the project back off a deep link', () => {
  const { shell } = makeShell({
    search: '?repo=mehrlander/home&view=project&project=projects/budget-wa',
  });
  const url = shell.parseUrl();
  assert.equal(url.view, 'project');
  assert.equal(url.project, 'projects/budget-wa');
  assert.equal(url.repo, 'mehrlander/home');
});

test('a project row under its repo in the Repos index opens that repo\'s project, and draws its icon', async () => {
  const made = shellOn(TWO_PROJECTS, inEstate);
  const opened = [];
  made.shell.openProject = (repo, p) => opened.push([repo, p.path]);
  const { seen, press } = await drawPart(SIDEBAR, made);
  // Two repos declare projects/a, and each keeps its row.
  const rows = seen('button[data-title-tip*=": projects/"]');
  assert.deepEqual(named(rows), ['Alpha', 'Beta', 'Two A']);
  for (const row of rows) await press(row);
  assert.deepEqual(opened, [['me/home', 'projects/a'], ['me/home', 'projects/b'], ['me/two', 'projects/a']]);
  assert.equal(seen('img')[0].getAttribute('src'), 'data:me/home:a.svg', 'the project\'s own icon');
  assert.equal(rows[0].querySelector('i').style.display, 'none');
  assert.ok(rows[1].querySelector('i').classList.contains('ph-kanban'), 'the stock glyph where a project has no picture');
  assert.equal(rows[1].querySelector('img').style.display, 'none');
});

test('the repo sidebar lists the open repo\'s projects, lights the open one, and the pane shows its README', async () => {
  const made = shellOn(TWO_PROJECTS, inRepo);
  const side = await drawPart(SIDEBAR, made);
  const rows = side.seen('button[data-title-tip^="projects/"]');
  assert.deepEqual(named(rows), ['Alpha', 'Beta']);
  assert.equal(rows[0].querySelector('img').getAttribute('src'), 'data:me/home:a.svg');
  assert.ok(rows[1].querySelector('i').classList.contains('ph-kanban'));
  const at = () => rows.map((r) => r.classList.contains('text-primary'));
  assert.deepEqual(at(), [false, false]);
  await side.press(rows[1]);
  assert.equal(made.shell.projectPath, 'projects/b');
  assert.deepEqual(at(), [false, true], 'the open project\'s row is lit');
  const pane = await drawPart(PROJECT, made);
  pane.app.texts.project = { html: '<p>Beta reads</p>' };
  await drawn();
  assert.match(pane.text(), /Beta reads/);
  pane.app.view = 'files';
  await drawn();
  assert.equal(pane.text(), '', 'another view puts the pane away');
});

test('the estate card\'s entry carries neither pins nor projects', () => {
  // The estate card dropped its pins and projects bands on 2026-07-31: two
  // bands of static navigation sat above the only row reporting live state
  // (branches, stranded, open PRs), and a card answers "does this repo need
  // me?", which a list that reads the same every day cannot help answer. Both
  // are one sidebar tap away. Asserted as an absence so a later change has to
  // be deliberate about putting them back.
  const made = {};
  const read = (f) => readFileSync(path.join(repoRoot, 'lib/alpineComponents', f), 'utf8');
  new Function('document', 'Alpine', 'window', read('estate.js'))(
    { addEventListener: (type, run) => run() }, { data: (name, build) => { made[name] = build; } }, runLib(withMarkdown({}), 'lib/kits/repo-mark.js'));
  const entry = made.estate().entryFor('me/home', { note: 'The home repo', pins: ['pinned.md'], projects: ['projects/a'] });
  assert.equal(entry.note, 'The home repo');
  assert.doesNotMatch(JSON.stringify(entry), /pinned\.md|projects\/a/);

  // The live row is what the space was cleared for; losing it silently would
  // make the removal a net loss.
  assert.match(read('repos-view.js'), /cardActivity\(e\.repo\)/, 'the card no longer reports branch activity');
});

test('a landing is the App tab, rendered through toss-render at the browsed ref, and the Overview stays the README', () => {
  const { shell, browserStore } = makeShell({
    browserStore: { repo: 'mehrlander/home', ref: 'main', defaultRef: 'main' },
  });
  browserStore.config = { projects: [{ path: 'projects/a', landing: 'projects/a/app.html' }, { path: 'projects/plain' }] };
  shell.syncUrl = () => {};
  const reads = [];
  shell.loadProjectReadme = async () => reads.push('readme');
  shell.loadProjectDocs = async () => reads.push('docs');
  shell.goProject('projects/a');
  shell.refreshProjectPane();
  assert.equal(shell.projectTab, 'overview');
  assert.deepEqual(reads, ['readme'], 'the Overview is the README even where a landing is declared');
  shell.goProjectTab('app');
  shell.refreshProjectPane();
  assert.deepEqual(reads, ['readme'], 'the App tab reads nothing itself: its frame loads the page');
  assert.equal(shell.projectLandingUrl, '../pages/toss-render.html#gh=mehrlander/home:projects/a/app.html');
  // Off the default branch the landing follows the browsed ref, like
  // projectGithubUrl: inside a repo the honest list is the one on the ref you
  // are standing on, and its landing is too.
  browserStore.ref = 'claude/b';
  assert.equal(shell.projectLandingUrl, '../pages/toss-render.html#gh=mehrlander/home@claude/b:projects/a/app.html');
  // The tabs load only what they render: Docs fetches its listing, Pages
  // fetches nothing (a pure derivation off the manifest already in hand).
  shell.goProjectTab('docs');
  shell.refreshProjectPane();
  assert.deepEqual(reads, ['readme', 'docs']);
  browserStore.config.pages = [{ path: 'projects/a/one.html' }];
  shell.goProjectTab('pages');
  shell.refreshProjectPane();
  assert.deepEqual(reads, ['readme', 'docs']);
  browserStore.config.pages = [];
  shell.refreshProjectPane();
  assert.deepEqual(reads, ['readme', 'docs', 'readme'], 'with no page to show, Pages is the Overview');
  // App exists only where a landing is declared; asked of another workspace it draws the Overview.
  shell.goProject('projects/plain', 'app');
  assert.equal(shell.projectPane, 'overview');
});

test('a landing in another repo is a qualified address, rendered at its own repo and ref', () => {
  const { shell, browserStore } = makeShell({
    browserStore: { repo: 'mehrlander/home', ref: 'claude/b', defaultRef: 'main' },
  });
  const lab = 'mehrlander/web-tools:pages/text-lab.html';
  browserStore.config = {
    projects: [{ path: 'projects/text', landing: lab }],
    pages: [{ path: lab, project: 'projects/text' },
            { path: lab, project: 'projects/text', query: 'pane=runs' }],
  };
  shell.syncUrl = () => {};
  shell.loadProjectReadme = async () => {};
  shell.goProject('projects/text', 'app');
  assert.equal(shell.projectPane, 'app');
  // The browsed ref is this repo's, so it does not ride onto another repo's page.
  assert.equal(shell.projectLandingUrl, '../pages/toss-render.html#gh=' + lab);
  // The bare landing gets no card in Pages, as for a landing in the same repo; a route into it does.
  assert.deepEqual(shell.projectPages.map(c => c.key), [lab + '?pane=runs']);
  browserStore.config.projects[0].landing = 'mehrlander/web-tools@v2:pages/text-lab.html';
  assert.equal(shell.projectLandingUrl, '../pages/toss-render.html#gh=mehrlander/web-tools@v2:pages/text-lab.html');
});


test('the FAB busts out of a project landing embed', () => {
  const { shell, browserStore } = makeShell({
    browserStore: { repo: 'mehrlander/home', ref: 'main', defaultRef: 'main' },
  });
  browserStore.config = { projects: [{ path: 'projects/a', label: 'Alpha', landing: 'projects/a/app.html' }] };
  shell.view = 'project';
  shell.projectPath = 'projects/a';
  shell.projectTab = 'app';
  const acts = shell.actions;
  assert.equal(acts.length, 1);
  assert.equal(acts[0].label, 'Open Alpha landing full-page');
  assert.match(acts[0].run().nav, /toss-render\.html#gh=mehrlander\/home:projects\/a\/app\.html$/);
  // The other tabs are not an embed, the README Overview included, so there is nothing to bust out of.
  shell.projectTab = 'overview';
  assert.deepEqual(shell.actions, []);
  shell.projectTab = 'docs';
  assert.deepEqual(shell.actions, []);
});


test('projectPages is the workspace slice of the repo catalog, derived not declared', () => {
  const { shell, browserStore } = makeShell({
    browserStore: { repo: 'example/notes', ref: 'main', defaultRef: 'main' },
  });
  browserStore.config = {
    projects: ['projects/budget-drs'],
    pages: [
      { path: 'projects/budget-drs/app/view/app.html', title: 'Budget DRS', note: 'Fiscal explorer.' },
      { path: 'projects/budget-wa/dashboard/index.html', title: 'Another workspace' },
      { path: 'chron/blog/index.html', title: 'Claimed', project: 'projects/budget-drs' },
      { path: 'mehrlander/web-tools:pages/links.html', title: 'Cross-repo, unclaimed' },
      null, { title: 'no path' },
    ],
  };
  shell.syncUrl = () => {};
  shell.loadProjectReadme = async () => {};
  shell.goProject('projects/budget-drs');
  const items = shell.projectPages;
  // In-folder by prefix, plus the explicit `project` claim; a sibling
  // workspace's page and an unclaimed cross-repo page stay out.
  assert.deepEqual(items.map(i => i.label), ['Budget DRS', 'Claimed']);
  assert.equal(items[0].live,
    '../pages/toss-render.html#gh=example/notes:projects/budget-drs/app/view/app.html');
  assert.equal(items[0].code,
    'https://github.com/example/notes/blob/main/projects/budget-drs/app/view/app.html');
  // Browsing off the default branch, the tiles follow the ref like the rest of
  // the project view.
  browserStore.ref = 'claude/branch';
  assert.equal(shell.projectPages[0].live,
    '../pages/toss-render.html#gh=example/notes@claude/branch:projects/budget-drs/app/view/app.html');
});

test('a route into the project\'s landing is a card that opens the App tab there, and the landing itself is not', () => {
  const { shell, browserStore } = makeShell({
    browserStore: { repo: 'mehrlander/home', ref: 'main', defaultRef: 'main' },
  });
  const APP = 'projects/budget-drs/app/view/app.html';
  browserStore.config = {
    projects: [{ path: 'projects/budget-drs', landing: APP }],
    pages: [
      { path: APP, title: 'Budget DRS', appView: true },
      { path: APP, query: 'view=submittal', title: 'Submittal' },
      { path: APP, query: '?view=spend&tab=acfr', title: 'Spend: ACFR' },
      { path: 'projects/budget-drs/cem/cem.html', query: 'tab=q9', title: 'CEM' },
    ],
  };
  shell.syncUrl = () => {};
  shell.loadProjectReadme = async () => {};
  shell.goProject('projects/budget-drs', 'pages');
  const items = shell.projectPages;
  assert.deepEqual(items.map(i => i.label), ['Submittal', 'Spend: ACFR', 'CEM'],
    'the landing with no query is the App tab already, so it is no card');
  assert.deepEqual(items.map(i => i.route), ['view=submittal', 'view=spend&tab=acfr', null],
    'a query on the landing is a route; a query on another page is only that page\'s address');
  assert.equal(new Set(items.map(i => i.key)).size, 3, 'one page, several cards, distinct keys');
  assert.equal(items[1].live, '../pages/toss-render.html#gh=mehrlander/home:' + APP + '?view=spend&tab=acfr');
  assert.equal(items[2].live, '../pages/toss-render.html#gh=mehrlander/home:projects/budget-drs/cem/cem.html?tab=q9');
  assert.equal(items[1].thumb, 'thumbs/mehrlander/home/projects/budget-drs/app/view/app@view-spend-tab-acfr.png');
  assert.equal(items[2].thumb, '', 'only a route card reads a cached shot; a page keeps its live preview');

  shell.openProjectApp('?view=spend&tab=acfr');
  assert.equal(shell.projectPane, 'app');
  assert.equal(shell.projectLandingUrl, '../pages/toss-render.html#gh=mehrlander/home:' + APP + '?view=spend&tab=acfr');
  const q = shell.deepLinkParams(new URLSearchParams());
  assert.equal(q.get('tab'), 'app');
  assert.equal(q.get('item'), 'view=spend&tab=acfr', 'the route rides the address as &item=');
  assert.equal(new URLSearchParams(shell.projectAppHref('view=submittal').split('?')[1]).get('item'), 'view=submittal');

  shell.openProjectApp('');
  assert.equal(shell.projectLandingUrl, '../pages/toss-render.html#gh=mehrlander/home:' + APP, 'the App tab is the app\'s front');
  assert.equal(shell.deepLinkParams(new URLSearchParams()).get('item'), null);

  shell.goProject('projects/budget-drs', 'app', 'view=submittal');
  assert.equal(shell.projectAppRoute, 'view=submittal', 'a cold link lands on its route');
  shell.goProject('projects/other', 'app');
  assert.equal(shell.projectAppRoute, '', 'another project starts at its own front');
});

test('a route card takes a plain click in place and leaves a modified one to its link', async () => {
  const landing = 'projects/a/app.html';
  const made = shellOn({ projects: [{ path: 'projects/a', landing }], pages: [{ path: landing, project: 'projects/a', query: 'view=card' }] },
    (s) => { s.view = 'project'; s.projectPath = 'projects/a'; s.projectTab = 'pages'; });
  const { shell } = made;
  const opened = [];
  shell.openProjectApp = (r) => opened.push(r);
  let prevented = 0;
  const ev = (mods = {}) => ({ preventDefault: () => { prevented++; }, ...mods });
  shell.followProjectRoute(ev(), 'view=a');
  shell.followProjectRoute(ev({ metaKey: true }), 'view=b');
  shell.followProjectRoute(ev({ ctrlKey: true }), 'view=c');
  assert.deepEqual(opened, ['view=a']);
  assert.equal(prevented, 1);
  const { press } = await drawPart(PROJECT, made);
  await press('[data-project-route]');
  assert.deepEqual(opened, ['view=a', 'view=card'], 'the card opens its route');
});

test('the repo Pages gallery gives a page query its own tile, and never defaults an app to live', async () => {
  const { shell, gallery, browserStore, win } = makeShell({
    browserStore: { repo: 'mehrlander/home', ref: 'main', defaultRef: 'main' },
  });
  const APP = 'projects/budget-drs/app/view/app.html';
  browserStore.config = {
    projects: [{ path: 'projects/budget-drs', landing: APP }],
    pages: [
      { path: APP, title: 'Budget DRS' },
      { path: APP, query: 'view=submittal', title: 'Submittal' },
      { path: 'tools/map.html', title: 'Map' },
    ],
  };
  win.__app = shell;
  shell.configAt = 'mehrlander/home@main';
  await gallery.load();
  const items = gallery.groups[0].items;
  assert.deepEqual(items.map(i => i.view), ['shot', 'shot', 'live'],
    'an app with no cached shot opens on the missing-shot face; a page stays live');
  assert.deepEqual(items.map(i => i.shotMissing), [true, true, false]);
  assert.equal(items[1].href, '../pages/toss-render.html#gh=mehrlander/home:' + APP + '?view=submittal');
  assert.equal(new Set(items.map(i => i.href)).size, 3, 'the tiles key on href, so a route is its own tile');
});

test('a page\'s screenshot is kept under its path, a route into it under its query too', () => {
  const { pathOf } = runLib({}, 'lib/kits/page-thumbs.js').PageThumbs;
  assert.deepEqual([['a/b.html', ''], ['a/app.html', 'view=spend&tab=acfr'], ['a/app.htm', '?View=Fund'], ['x.html', '&&']].map(([p, q]) => pathOf('o/r', p, q)),
    ['thumbs/o/r/a/b.png', 'thumbs/o/r/a/app@view-spend-tab-acfr.png', 'thumbs/o/r/a/app@view-fund.png', 'thumbs/o/r/x.png']);
});

test('groupProjectDocs: root leads, folders alphabetical, READMEs lead their folder', () => {
  const { shell } = makeShell();
  const groups = shell.groupProjectDocs([
    'submittal/plan.md', 'README.md', 'submittal/README.md', 'app/notes.md',
    'DOCS.md', 'submittal/checklist.md',
  ]);
  assert.deepEqual(groups.map(g => g.dir), ['', 'app', 'submittal']);
  assert.deepEqual(groups[0].files.map(f => f.name), ['README.md', 'DOCS.md']);
  assert.deepEqual(groups[2].files.map(f => f.rel),
    ['submittal/README.md', 'submittal/checklist.md', 'submittal/plan.md']);
});

const treeOf = (...paths) => Object.fromEntries(paths.map((p) => ['me/home:' + p, '# ' + p]));

test('loadProjectDocs lists the workspace\'s markdown, and says when the list failed or was cut short', async () => {
  const files = treeOf('projects/a/README.md', 'projects/a/DOCS.md', 'projects/a/notes/x.md', 'projects/a/app.html',
    'projects/ab/decoy.md', 'other/y.md');
  const { shell, store } = readerOf(files);
  await shell.loadProjectDocs();
  assert.deepEqual(shell.projectDocs.map(g => g.dir), ['', 'notes']);
  assert.equal(shell.projectDocsCount, 3);
  assert.deepEqual([shell.projectDocsLoading, shell.projectDocsErr, shell.projectDocsCut], [false, '', false]);
  assert.match(shell.texts.map.html, /projects\/a\/DOCS\.md/, 'the workspace\'s own map stands beside the list');
  // The filter narrows by full relative path, dropping emptied groups.
  shell.projectDocsQ = 'notes';
  assert.deepEqual(shell.projectDocsGroups.map(g => g.dir), ['notes']);

  const failed = readerOf(files), req = failed.store.gh.req.bind(failed.store.gh);
  failed.store.gh.req = async () => { throw Object.assign(new Error('nope'), { status: 403 }); };
  await failed.shell.loadProjectDocs();
  assert.equal(failed.shell.projectDocs, null, 'a failed tree read must stay distinct from an empty workspace');
  assert.deepEqual([failed.shell.projectDocsLoading, failed.shell.projectDocsErr, failed.notes.length], [false, 'GitHub refused the read (403)', 1]);
  failed.store.gh.req = async (...a) => ({ ...await req(...a), truncated: true });
  await failed.shell.loadProjectDocs();
  assert.deepEqual([failed.shell.projectDocsCount, failed.shell.projectDocsErr, failed.shell.projectDocsCut], [3, '', true], 'asked again, and a partial list says so');
});

test('loadProjectDocs leads with docs/README.md and counts source packages instead of listing them', async () => {
  // The four-slot rule puts a workspace's documentation map at docs/README.md;
  // DOCS.md is the older name and stays honoured when it is the only one.
  const { shell } = readerOf(treeOf('projects/a/README.md', 'projects/a/DOCS.md', 'projects/a/docs/README.md',
    'projects/a/data/source/2026-06-01-pull/README.md', 'projects/a/data/source/2026-06-01-pull/ACFR_2024.md',
    'projects/a/submittal/source-docs/2026-07-01-forms/README.md', 'projects/a/data/design/SCHEMA.md'));
  await shell.loadProjectDocs();
  assert.match(shell.texts.map.html, /docs\/README\.md/, 'docs/README.md wins over DOCS.md as the curated lead');
  assert.equal(shell.projectDocsCount, 4, 'source-package documents are not listed');
  assert.equal(shell.projectDocsSourced, 3, 'but they are counted');
  assert.deepEqual(shell.projectDocs.map(g => g.dir), ['', 'data/design', 'docs']);
  assert.equal(shell.isSourcePackageDoc('data/source/x/README.md'), true);
  assert.equal(shell.isSourcePackageDoc('cem/source-docs/x.md'), true);
  assert.equal(shell.isSourcePackageDoc('data/sources.md'), false);
});

test('a doc opens in the reader beside the tree, and its path rides as &item=', () => {
  const { shell } = makeShell({ browserStore: { repo: 'mehrlander/home', ref: 'main', defaultRef: 'main' } });
  shell.syncUrl = () => {};
  shell.goProject('projects/a', 'docs');
  shell.openProjectDoc('notes/x.md');
  shell.openProjectDoc('');
  assert.equal(shell.projectDocSel, 'notes/x.md');
  const p = shell.deepLinkParams(new URLSearchParams());
  assert.equal(p.get('tab'), 'docs');
  assert.equal(p.get('item'), 'projects/a/notes/x.md');
  // An address restores it, and another workspace starts with nothing open.
  shell.goProject('projects/b', 'docs');
  assert.equal(shell.projectDocSel, '');
  shell.goProject('projects/a', 'docs', 'projects/a/notes/x.md');
  assert.equal(shell.projectDocSel, 'notes/x.md');
  shell.closeProjectDoc();
  assert.equal(shell.deepLinkParams(new URLSearchParams()).get('item'), null);
});

test('Docs nests the listing into a tree, counts rolled up, folders first and closed', () => {
  const { shell } = makeShell();
  const f = (rel) => ({ rel, name: rel.split('/').pop() });
  shell.projectDocs = [
    { dir: '', files: [f('README.md')] },
    { dir: 'app', files: [f('app/README.md')] },
    { dir: 'app/view', files: [f('app/view/a.md'), f('app/view/b.md')] },
    { dir: 'docs', files: [f('docs/x.md')] },
  ];
  const show = () => shell.projectDocsRows.map(r => '  '.repeat(r.depth)
    + (r.kind === 'dir' ? r.name + '/ ' + r.n + (r.open ? '' : ' (closed)') : r.name));
  assert.deepEqual(show(), ['app/ 3 (closed)', 'docs/ 1 (closed)', 'README.md'], 'folders lead, closed, with their counts');
  shell.toggleProjectDocsDir('app', false);
  const view = shell.projectDocsRows.find(r => r.dir === 'app/view');
  shell.toggleProjectDocsDir(view.dir, view.open);
  assert.deepEqual(show(), ['app/ 3', '  view/ 2', '    a.md', '    b.md', '  README.md', 'docs/ 1 (closed)', 'README.md'], 'a tap opens a folder and it stays open');
  const app = shell.projectDocsRows.find(r => r.dir === 'app');
  shell.toggleProjectDocsDir(app.dir, app.open);
  assert.deepEqual(show(), ['app/ 3 (closed)', 'docs/ 1 (closed)', 'README.md']);
  shell.projectDocsQ = 'b.md';
  assert.deepEqual(show(), ['app/ 1', '  view/ 1', '    b.md'], 'a filter opens every folder holding a match');
});


test('a non-default pill rides the deep link as &tab=, and boot routes it back', () => {
  const { shell, history } = makeShell({
    browserStore: { repo: 'mehrlander/home', ref: 'main', defaultRef: 'main' },
  });
  const stamped = [];
  history.pushState = (a, b, url) => stamped.push(url);
  history.replaceState = (a, b, url) => stamped.push(url);
  shell.loadProjectReadme = async () => {};
  shell.loadProjectDocs = async () => {};
  shell.goProject('projects/budget-wa', 'docs');
  assert.match(stamped.at(-1), /tab=docs/);
  // Overview is the default, so it stamps no tab; an unknown tab collapses to
  // it rather than stranding the pane.
  shell.goProjectTab('overview');
  assert.doesNotMatch(stamped.at(-1), /tab=/);
  shell.goProject('projects/budget-wa', 'bogus');
  assert.equal(shell.projectTab, 'overview');

  const { shell: s2 } = makeShell({
    search: '?repo=mehrlander/home&view=project&project=projects/budget-wa&tab=docs',
  });
  assert.equal(s2.parseUrl().tab, 'docs');
  // Boot and popstate share one dispatch through the VIEWS table, so handing
  // the tab over with the project is the project row's job rather than a line
  // copied into two chains. The row also declares `when`, so an address naming
  // no project falls through to the landing instead of opening an empty pane.
  s2.loadProjectReadme = async () => {};
  s2.loadProjectDocs = async () => {};
  const row = s2.routeFor('project');
  assert.equal(row.when({ project: '' }), false, 'a project-less address still routes here');
  row.open.call(s2, s2.parseUrl());
  assert.equal(s2.projectPath, 'projects/budget-wa');
  assert.equal(s2.projectTab, 'docs', 'the project row does not route the tab off the URL');
});

test('every tab and mode of the project pane can be pressed, and draws what it names', async () => {
  const landing = 'projects/a/app.html';
  const made = shellOn({
    projects: [{ path: 'projects/a', label: 'Alpha', icon: 'a.svg', landing, powershellOutpost: 'projects/a/outpost.json' }, 'projects/b'],
    pages: [{ path: 'projects/a/one.html', title: 'One' }],
  }, (s) => { s.view = 'project'; s.projectPath = 'projects/a'; });
  const { shell } = made;
  const { app, args, store, $, $$, seen, press } = await drawPart(PROJECT, made);
  const tab = (name) => seen('[role=tab]').find((b) => b.textContent.trim().startsWith(name));
  const tabs = () => named(seen('[role=tab]')).map((name) => name.replace(/ \d+$/, ''));
  assert.deepEqual(tabs(), ['App', 'Overview', 'Outpost', 'Pages', 'Files']);
  assert.equal(seen('[data-project-switch] img')[0].getAttribute('src'), 'data:me/home:a.svg', 'the mark is the project\'s icon');

  await press(tab('Outpost'));
  assert.equal(shell.projectPane, 'outpost');
  await press(tab('Pages'));
  assert.equal(shell.projectPane, 'pages');
  assert.deepEqual(named(seen('[data-part=title]')), ['One']);
  await press(tab('Files'));
  assert.equal(args.fileBrowser.dir, 'projects/a', 'the browser starts in the project\'s folder');
  await press(seen('[data-files-mode] button').find((b) => b.textContent.trim().startsWith('Docs')));
  assert.equal(shell.projectTab, 'docs');
  await press(tab('Overview'));
  assert.equal(shell.projectPane, 'overview');

  // The App tab opens the landing at its front, unless the app takes the window.
  app.projectAppRoute = 'view=x';
  await press('[data-project-app]');
  assert.equal(shell.projectAppRoute, '');
  assert.equal($('[data-project-app]').getAttribute('aria-selected'), 'true');
  assert.equal($('iframe[data-pattern=host]').getAttribute('src'), shell.projectLandingUrl);
  app.fullAppKeys = ['me/home:' + landing];
  await drawn();
  assert.equal($('iframe[data-pattern=host]'), null, 'a full app is not framed');

  // The docs tree, and the reader beside it.
  app.projectDocs = shell.groupProjectDocs(['x.md', 'notes/y.md']);
  app.texts.map = { html: '<p>The curated lead</p>' };
  app.projectTab = 'docs';
  await drawn();
  const articles = () => $$('[data-part=detail] article').filter((a) => a.style.display !== 'none').map((a) => a.textContent);
  assert.deepEqual(articles(), ['The curated lead']);
  await press(seen('[data-part=item]').find((b) => b.textContent.trim() === 'x'));
  assert.equal(shell.projectDocSel, 'x.md');
  app.texts.doc = { html: '<p>The doc itself</p>' };
  await drawn();
  assert.deepEqual(articles(), ['The doc itself']);

  // No outpost, no landing and no pages: none of the three tabs, and an address
  // that names Pages draws the Overview.
  app.goProject('projects/b', 'pages');
  await drawn();
  assert.deepEqual(tabs(), ['Overview', 'Files']);
  assert.equal(tab('Overview').getAttribute('aria-selected'), 'true');
  assert.equal($('[data-project-app]'), null);

  // Where the catalog names one route of the app for the project, the App tab opens
  // that, and Pages, which would hold the same one door, is not shown.
  store.config.pages = [{ path: landing, query: 'view=a', project: 'projects/a', title: 'Alpha' }];
  app.goProject('projects/a');
  await drawn();
  assert.deepEqual(tabs(), ['App', 'Overview', 'Outpost', 'Files']);
  await press('[data-project-app]');
  assert.equal(shell.projectAppRoute, 'view=a');
  // An address that names that hidden Pages draws the Overview too, with its tab lit.
  app.goProject('projects/a', 'pages');
  await drawn();
  assert.equal(tab('Overview').getAttribute('aria-selected'), 'true');
});

test('repoProjects carries a project\'s icon root-relative, with or without a landing', () => {
  const { shell } = makeShell();
  const rows = shell.repoProjects('a/b', { projects: [
    { path: 'x', landing: '/x/app.html', icon: '/x/icon.svg' },
    { path: 'y', icon: ' y/icon.svg ' },
    { path: 'z', icon: 'ph-newspaper' },
    { path: 'w', icon: 7 },
    { path: 'v', landingIcon: 'v/icon.svg' },
  ] });
  assert.deepEqual(rows.map(r => r.icon), ['x/icon.svg', 'y/icon.svg', 'ph-newspaper', '', ''],
    'a file path loses its leading slash, a glyph is kept, junk and the retired landingIcon read as none');
});

test('a project\'s icon is read once per repo@ref, and a glyph or no icon draws the stock mark', async () => {
  const { shell, store, calls } = readerOf({ 'me/home:x/icon.svg': '<svg/>' });
  const p = { path: 'x', icon: 'x/icon.svg' }, src = (icon = p) => shell.projectIconSrc('me/home', icon);
  assert.deepEqual([src(), src()], ['', ''], 'nothing to draw before the read lands');
  await until(() => src());
  assert.equal(src(), 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent('<svg/>'));
  assert.equal(calls.length, 1, 'three renders asked, one read went out');
  store.ref = 'claude/branch';
  assert.equal(src(), '', 'another ref is another file');
  await until(() => calls.length === 2);
  const gone = { path: 'g', icon: 'gone.svg' };
  src(gone);
  await until(() => calls.length === 3);
  await until(() => src() && src(gone) === '', 'a read that found none draws the glyph');
  assert.equal(calls.length, 3, 'and is not repeated');
  assert.equal(src({ path: 'z', icon: 'ph-newspaper' }), '');
  assert.equal(shell.projectGlyph({ icon: 'ph-newspaper' }), 'ph-newspaper');
  assert.equal(shell.projectGlyph({ icon: 'z/icon.svg' }), 'ph-kanban');
  assert.equal(shell.projectGlyph({ icon: '' }), 'ph-kanban');
});

test('a README whose title repeats the project name loses that title', () => {
  const { shell } = makeShell();
  assert.equal(shell.dropRepeatedTitle('<h1 id="wps">wps</h1>\n<p>Body</p>', 'wps'), '<p>Body</p>');
  assert.equal(shell.dropRepeatedTitle('<h1>Budget <code>DRS</code></h1><p>x</p>', 'budget drs'), '<p>x</p>');
  assert.equal(shell.dropRepeatedTitle('<h1>Something else</h1><p>x</p>', 'wps'), '<h1>Something else</h1><p>x</p>');
  assert.equal(shell.dropRepeatedTitle('<p>No title</p>', 'wps'), '<p>No title</p>');
});


test('the two sidebar project lists are sized the same', async () => {
  // The estate's nested rows and the repo sidebar's section are written twice
  // in the page. Both hang off one rule and carry the same row, colours apart.
  const shape = (el) => [...el.classList].filter((c) => !/^(text-(base-content|primary)|font-)/.test(c)).sort();
  const shapes = [];
  for (const [set, row] of [[inEstate, 'button[data-title-tip*=": projects/"]'], [inRepo, 'button[data-title-tip^="projects/"]']]) {
    const [button] = (await drawPart(SIDEBAR, shellOn(TWO_PROJECTS, set))).seen(row);
    shapes.push({ row: shape(button), block: shape(button.parentElement.parentElement) });
  }
  assert.deepEqual(shapes[0], shapes[1]);
  assert.ok(shapes[0].block.includes('border-l'), 'the rows no longer hang off a rule');
  assert.ok(!shapes[0].block.includes('-mt-1'), 'the project block pulls up again');
});

// ── The PowerShell outpost view, which fills the Overview where one is declared ────────
// A workspace whose manifest entry names an outpost.json opens on that view in
// its Overview tab. Declared, never derived, since the view writes to the
// ledger that file names. Its selected file rides the address as &item= and
// takes a page-wide paste or drop the way an open Files result does.

test('repoProjects: `powershellOutpost` is carried root-relative, and only when declared', () => {
  const { shell } = makeShell();
  shell.estateConfigs = { 'mehrlander/home': { projects: [
    { path: 'projects/wps', powershellOutpost: '/projects/wps/data/outpost.json/' },
    { path: 'projects/a', powershellOutpost: 7 },
    { path: 'projects/b' },
  ] } };
  assert.deepEqual(shell.repoProjects('mehrlander/home').map(p => p.powershellOutpost),
    ['projects/wps/data/outpost.json', '', '']);
});

test('goProject: a declaring workspace has an Outpost tab, and its item stamps', () => {
  const { shell, browserStore, win } = makeShell({ browserStore: { repo: 'mehrlander/home', ref: 'main', defaultRef: 'main' } });
  shell.estateConfigs = { 'mehrlander/home': { projects: [{ path: 'projects/wps', powershellOutpost: 'projects/wps/data/outpost.json' }] } };
  shell.refreshProjectPane = () => {};
  shell.goProject('projects/wps', 'outpost', 'projects/wps/app/Modules/Forms/Forms.psm1');
  assert.equal(shell.projectTab, 'outpost');
  assert.equal(shell.powershellOutpostItem, 'projects/wps/app/Modules/Forms/Forms.psm1');
  const p = shell.deepLinkParams(new URLSearchParams());
  assert.equal(p.get('view'), 'project');
  assert.equal(p.get('tab'), 'outpost');
  assert.equal(p.get('item'), 'projects/wps/app/Modules/Forms/Forms.psm1');
  // The view's file is the page-wide correspondence target, at the browsed ref
  // when it is not the default, and only for a file the comparison can take.
  shell.view = 'project';
  win.FileCorrespondence = { applies: t => /\.(ps1|psm1|xaml)$/.test(t.path) };
  assert.deepEqual(shell.selectedCorrespondence, { repo: 'mehrlander/home', path: 'projects/wps/app/Modules/Forms/Forms.psm1', ref: '' });
  browserStore.ref = 'feat/x';
  assert.equal(shell.selectedCorrespondence.ref, 'feat/x');
  shell.powershellOutpostItem = 'projects/wps/app/Modules/ISE/Tools/Buttons.xml';
  assert.equal(shell.selectedCorrespondence, null, 'an XML tool file is not a comparison target');
  shell.powershellOutpostItem = 'projects/wps/app/Modules/Forms/Forms.psm1';
  // The README Overview is not the outpost view, so a paste there names no file.
  shell.projectTab = 'overview';
  assert.equal(shell.selectedCorrespondence, null);
  // Leaving for another workspace clears the item; a bare tab stamps none.
  shell.goProject('projects/other', 'docs');
  assert.equal(shell.powershellOutpostItem, '');
  assert.equal(shell.deepLinkParams(new URLSearchParams()).get('item'), null);
  // Switching tabs within the workspace keeps the item out of the stamp, so
  // a Docs link does not carry one.
  shell.goProject('projects/wps', 'outpost', 'x.ps1');
  shell.goProjectTab('docs');
  assert.equal(shell.deepLinkParams(new URLSearchParams()).get('item'), null);
  // A workspace that declares no outpost has no Outpost tab: asking for one
  // draws the Overview, and the paste target follows what is drawn.
  shell.estateConfigs = { 'mehrlander/home': { projects: [{ path: 'projects/plain' }] } };
  shell.goProject('projects/plain', 'outpost', 'projects/plain/x.ps1');
  assert.equal(shell.projectPane, 'overview');
  assert.equal(shell.selectedCorrespondence, null);
});

// The selected file's own tab rides beneath its &item= as &itemtab=. The view
// decides which tabs a file has, so the shell carries the word a link used
// and whatever the view writes back, and drops it with the file it belongs to.
test('the Outpost file\'s tab rides as &itemtab= beside its item, and leaves with it', () => {
  const file = 'projects/wps/app/Modules/ISE/Tools/Links.ps1';
  const { shell } = makeShell({
    search: '?repo=mehrlander/home&view=project&project=projects/wps&tab=outpost&item=' + file + '&itemtab=shipped',
    browserStore: { repo: 'mehrlander/home', ref: 'main', defaultRef: 'main' } });
  shell.estateConfigs = { 'mehrlander/home': { projects: [{ path: 'projects/wps', powershellOutpost: 'projects/wps/data/outpost.json' }] } };
  shell.refreshProjectPane = () => {};
  const stamped = () => shell.deepLinkParams(new URLSearchParams('item=stale&itemtab=stale'));
  // Boot and popstate share the project row, which hands the tab over with the item.
  shell.routeFor('project').open.call(shell, shell.parseUrl());
  assert.equal(shell.powershellOutpostItem, file);
  assert.equal(shell.powershellOutpostTab, 'shipped');
  assert.equal(stamped().get('itemtab'), 'shipped', 'the address keeps the word the link used');
  // The view names the tab a reader picks, and '' for the one the file opens on by itself.
  shell.powershellOutpostTab = 'code';
  assert.equal(stamped().get('itemtab'), 'code');
  shell.powershellOutpostTab = '';
  assert.equal(stamped().get('itemtab'), null, 'the default stays out of the address');
  assert.equal(stamped().get('item'), file);
  // An address naming the file alone, as Back reaches, clears a tab held from the one before.
  shell.powershellOutpostTab = 'outline';
  shell.goProject('projects/wps', 'outpost', file);
  assert.equal(shell.powershellOutpostTab, '');
  // The tab belongs to the file: no file, another pill, another view or another workspace carries none.
  shell.powershellOutpostTab = 'code';
  shell.powershellOutpostItem = '';
  assert.equal(stamped().get('itemtab'), null);
  shell.powershellOutpostItem = file;
  shell.goProjectTab('docs');
  assert.equal(stamped().get('itemtab'), null);
  shell.view = 'map';
  assert.equal(stamped().get('itemtab'), null);
  shell.goProject('projects/other', 'docs');
  assert.equal(shell.powershellOutpostTab, '');
});

// A cold link names the tab before the manifest that declares it has been
// read. Checked against the manifest at that moment, &tab=outpost fell back to
// the Overview for good; kept as asked, it is drawn once the manifest arrives.
test('a cold link to Outpost or App is drawn once the manifest declares it', () => {
  const { shell, browserStore } = makeShell({ browserStore: { repo: 'mehrlander/home', ref: 'main', defaultRef: 'main' } });
  shell.syncUrl = () => {};
  const reads = [];
  shell.loadProjectReadme = async () => reads.push('readme');
  shell.goProject('projects/wps', 'outpost', 'projects/wps/app/Profile.ps1');
  shell.refreshProjectPane();
  assert.equal(shell.projectTab, 'outpost', 'the request is kept');
  assert.equal(shell.projectPane, 'overview', 'nothing declares the outpost yet');
  assert.deepEqual(reads, ['readme'], 'the Overview standing in has its README');
  browserStore.config = { projects: [
    { path: 'projects/wps', powershellOutpost: 'projects/wps/data/outpost.json' },
    { path: 'projects/budget-drs', landing: 'projects/budget-drs/app/view/app.html' },
  ] };
  assert.equal(shell.projectPane, 'outpost');
  assert.equal(shell.deepLinkParams(new URLSearchParams()).get('item'), 'projects/wps/app/Profile.ps1');
  browserStore.config = null;
  shell.goProject('projects/budget-drs', 'app');
  assert.equal(shell.projectPane, 'overview');
  browserStore.config = { projects: [{ path: 'projects/budget-drs', landing: 'projects/budget-drs/app/view/app.html' }] };
  assert.equal(shell.projectPane, 'app');
});


test('the Overview reads the README in every workspace, and the Outpost tab reads none', () => {
  const { shell, browserStore } = makeShell({
    browserStore: { repo: 'mehrlander/home', ref: 'main', defaultRef: 'main' },
  });
  browserStore.config = { projects: [
    { path: 'projects/wps', powershellOutpost: 'projects/wps/data/outpost.json' },
    { path: 'projects/plain' },
  ] };
  shell.syncUrl = () => {};
  const reads = [];
  shell.loadProjectReadme = async () => reads.push('readme');
  shell.goProject('projects/wps');
  shell.refreshProjectPane();
  assert.equal(shell.projectTab, 'overview');
  assert.deepEqual(reads, ['readme'], 'a declared outpost no longer takes the Overview');
  shell.goProjectTab('outpost');
  shell.refreshProjectPane();
  assert.deepEqual(reads, ['readme'], 'the outpost view reads its own manifest');
  shell.goProject('projects/plain');
  shell.refreshProjectPane();
  assert.deepEqual(reads, ['readme', 'readme']);
});


test('the drop target follows the outpost view to its Outpost tab', () => {
  const { shell, browserStore, win } = makeShell({ browserStore: { repo: 'mehrlander/home', ref: 'main', defaultRef: 'main' } });
  shell.estateConfigs = { 'mehrlander/home': { projects: [
    { path: 'projects/wps', powershellOutpost: 'projects/wps/data/outpost.json' },
    { path: 'projects/plain' },
  ] } };
  shell.refreshProjectPane = () => {};
  win.FileCorrespondence = { applies: () => true };
  shell.view = 'project';
  shell.goProject('projects/wps', 'outpost', 'projects/wps/app/Modules/Forms/Forms.psm1');
  assert.equal(shell.selectedCorrespondence?.path, 'projects/wps/app/Modules/Forms/Forms.psm1',
    'the Outpost tab takes a page-wide drop');
  shell.goProjectTab('overview');
  assert.equal(shell.selectedCorrespondence, null, 'the README Overview claims no drop');
  // A workspace with no manifest has no PowerShell outpost selection to compare
  // against, even with an item set, or its README would silently claim every
  // drop on the page.
  shell.goProject('projects/plain', 'outpost', 'projects/plain/x.ps1');
  assert.equal(shell.selectedCorrespondence, null);
});

test('the outpost view is the Outpost tab in the pane, mounted again for another workspace or ref', async () => {
  const outpost = (path) => ({ path, powershellOutpost: path + '/outpost.json' });
  const made = shellOn({ projects: [outpost('projects/a'), outpost('projects/b')] },
    (s) => { s.view = 'project'; s.projectPath = 'projects/a'; s.projectTab = 'outpost'; });
  const { app, args, store, seen, text } = await drawPart(PROJECT, made);
  app.texts.project = { html: '<p>The README</p>' };
  const view = () => seen('[x-data^="powershellOutpostView"]')[0];
  const first = view();
  assert.equal(args.powershellOutpostView.powershellOutpost, 'projects/a/outpost.json');
  assert.doesNotMatch(text(), /The README/);
  app.projectPath = 'projects/b';
  await drawn();
  const second = view();
  assert.notEqual(second, first, 'another workspace');
  assert.equal(args.powershellOutpostView.powershellOutpost, 'projects/b/outpost.json');
  store.ref = 'claude/x';
  await drawn();
  assert.notEqual(view(), second, 'another ref');
  app.projectTab = 'overview';
  await drawn();
  assert.equal(view(), undefined);
  assert.match(text(), /The README/, 'the Overview is the README whatever else the workspace declares');
  assert.match(page, /gh\.load\('kits\/powershell-outpost\.js'\)/, 'the kit rides the boot chain so the pre-build reaches it');
});


test('sidebar items keep their in-app actions without GitHub shortcuts', async () => {
  const github = (part) => part.el.querySelector('.ph-github-logo, a[href*="github.com"]');
  const calls = [];
  const spy = (shell) => {
    for (const name of ['openPinned', 'openFile']) shell[name] = (what) => calls.push([name, what]);
    shell.toggleRepoMenu = (repo, ev, kind) => calls.push(['menu', repo, kind]);
  };
  const estate = shellOn(TWO_PROJECTS, inEstate);
  spy(estate.shell);
  const index = await drawPart(SIDEBAR, estate);
  await index.press('button[data-title-tip="me/two"]');
  await index.press('button[data-title-tip$="Actions for two"]');
  assert.equal(github(index), null);
  const repo = shellOn(TWO_PROJECTS, (s) => {
    inRepo(s);
    s.accountRepoNames = ['me/home', 'me/home-store'];
    s.estateConfigs['me/home'].estate = true;
    s.recent = [{ path: 'docs/x.md', age: '1d' }];
  });
  spy(repo.shell);
  const inside = await drawPart(SIDEBAR, repo);
  await inside.press('[data-satellites-section] [data-title-tip^="me/home-store"]');
  await inside.press(inside.seen('button').find((b) => b.textContent.includes('x.md')));
  assert.equal(github(inside), null);
  assert.deepEqual(calls, [['openPinned', 'me/two'], ['menu', 'me/two', 'actions'], ['openPinned', 'me/home-store'], ['openFile', 'docs/x.md']]);
});


// ── The project switcher on the Project view's mark ─────────────────────────
test('the project mark opens the repo\'s projects in the shared menu, the open one marked', () => {
  const { shell, win } = makeShell({ browserStore: { repo: 'mehrlander/home', ref: 'main', defaultRef: 'main' } });
  shell.estateConfigs = { 'mehrlander/home': { projects: [{ path: 'news' }, { path: 'projects/budget-drs', label: 'budget-drs' }, { path: 'projects/wps' }] } };
  shell.refreshProjectPane = () => {};
  shell.goProject('projects/budget-drs', 'docs');
  shell.menuRepo = 'mehrlander/home'; shell.menuKind = 'projects';
  // The kit does the encoding (github-links.test.mjs covers it); the menu only
  // has to hand it the open project's repo and folder.
  win.GithubLinks = { pathUrl: (repo, p, ref) => `https://github.com/${repo}/tree/${ref || 'main'}/${p}` };
  const items = shell.repoMenuItems;
  delete win.GithubLinks;
  assert.deepEqual(items.map(i => i.label), ['home', 'news', 'budget-drs', 'wps', 'budget-drs on GitHub'],
    'the repo, its projects, then the open project\'s folder on GitHub');
  assert.equal(items.at(-1).external, true);
  assert.match(items.at(-1).url, /github\.com\/mehrlander\/home\/tree\/.*projects\/budget-drs/);
  assert.equal(items[0].head, true);
  assert.deepEqual(items.filter(i => i.current).map(i => i.label), ['budget-drs']);
  // Each project row carries its own mark, the open one included: its label
  // in primary marks it, so the check that used to replace its glyph is gone.
  assert.deepEqual(items.slice(1, 4).map(i => i.icon), ['ph-kanban', 'ph-kanban', 'ph-kanban']);
  assert.deepEqual(items.slice(1, 4).map(i => i.img), ['', '', ''], 'no icon declared, no picture');
  items.find(i => i.label === 'wps').run();
  assert.equal(shell.projectPath, 'projects/wps');
  assert.equal(shell.projectTab, 'docs', 'a tab every project has is kept');
  shell.goProject('projects/wps', 'outpost');
  shell.repoMenuItems.find(i => i.label === 'news').run();
  assert.equal(shell.projectTab, 'overview', 'a tab the next project may lack falls back to its Overview');
});

test('the project mark opens the switcher of the repo\'s projects', async () => {
  const made = shellOn(TWO_PROJECTS, (s) => { s.view = 'project'; s.projectPath = 'projects/a'; });
  const asked = [];
  made.shell.toggleRepoMenu = (repo, from, kind) => asked.push([repo, from.hasAttribute('data-project-switch'), kind]);
  const { press } = await drawPart(PROJECT, made);
  await press('[data-project-switch]');
  assert.deepEqual(asked, [['me/home', true, 'projects']]);
});

// ── The sidebar's Programs, and the program mark's switcher ─────────────────
test('programs keep their plot buttons in the row without a disclosure or a charter fetch', async () => {
  const plots = [{ name: 'Runs', icon: 'ph-timer' }, { name: 'Rules' }];
  const made = shellOn({}, (s) => {
    inEstate(s);
    s.estateConfigs[PRIV] = { programs: [{ name: 'testing', label: 'Testing', path: 'programs/testing', charter: 'c.md', areas: plots }] };
  });
  const { shell, win } = made;
  withPrograms(win);
  window.Programs = win.Programs;
  // own way: the case is about a client that must never be called
  win.GH = class { constructor() { assert.fail('the row read a charter'); } };
  const went = [];
  shell.goProgram = (name, tab, plot) => went.push([name, plot]);
  const { $, seen, press } = await drawPart(SIDEBAR, made);
  const row = $('[data-sidebar-program="testing"]'), buttons = seen('[data-sidebar-plot]');
  assert.deepEqual(buttons.map((b) => [b.getAttribute('aria-label'), b.getAttribute('data-title-tip')]), [['Runs', 'Runs'], ['Rules', 'Rules']]);
  assert.ok(buttons[0].querySelector('i').classList.contains('ph-timer'), 'the icon of the plot tile');
  await press(buttons[1]);
  await press(row.querySelector('button'));
  assert.deepEqual(went, [['testing', 'Rules'], ['testing', '']]);
  assert.equal(row.querySelector('[aria-expanded]'), null);
  // The row is compact, with full-size text and the other sidebar actions' target width.
  const has = (el, ...classes) => classes.forEach((c) => assert.ok(el.classList.contains(c), c));
  has(row.querySelector('button'), 'h-7', 'text-base');
  has(buttons[0], 'wt-row-btn', 'h-6');
  has(buttons[0].querySelector('i'), 'text-xs');
});
// The sidebar and Program view both read window.Programs
// (lib/kits/programs.js). Every program is declared in web-tools-private
// (Programs.HOME), which is private, so signed out the list is empty.
const withPrograms = (win) => new Function('window',
  readFileSync(path.join(repoRoot, 'lib/kits/programs.js'), 'utf8'))(win);
const PRIV = 'mehrlander/web-tools-private';
const hubManifest = { programs: [
  { name: 'sessions', label: 'Sessions', icon: 'ph-chats', path: 'programs/sessions' },
  { name: 'testing', label: 'Testing', path: 'programs/testing' }, { label: 'unnamed' }] };

test('the sidebar lists web-tools-private\'s programs alone, from the config cache or the open repo', () => {
  const { shell, win } = makeShell({ browserStore: { repo: 'mehrlander/web-tools', ref: '', defaultRef: 'main', config: hubManifest } });
  assert.deepEqual(shell.sidebarPrograms, [], 'without window.Programs there is nothing to read them with');
  withPrograms(win);
  assert.deepEqual(shell.sidebarPrograms, [], 'a manifest outside web-tools-private declares no program');
  shell.estateConfigs = { 'mehrlander/web-tools': hubManifest, [PRIV]: hubManifest,
    'mehrlander/home': { estate: true, programs: [{ name: 'budget', path: 'b' }] } };
  shell.estateRepos = [{ repo: 'mehrlander/home' }, { repo: 'mehrlander/web-tools' }, { repo: PRIV }];
  assert.deepEqual(shell.sidebarPrograms.map(p => p.key), [PRIV + ':sessions', PRIV + ':testing'],
    'the keys keep their repo:name form');
  assert.equal(shell.sidebarProgramKey, '', 'no program is open');
  shell.syncUrl = () => {};
  shell.goProgram('testing');
  assert.equal(shell.sidebarProgramKey, PRIV + ':testing', 'the open program\'s row is marked');
  assert.equal(shell.showSidebar, true);
  shell.estateConfigs = {};
  const open = makeShell({ browserStore: { repo: PRIV, ref: '', defaultRef: 'main', config: hubManifest } });
  withPrograms(open.win);
  assert.deepEqual(open.shell.sidebarPrograms.map(p => p.name), ['sessions', 'testing'], 'the open web-tools-private\'s manifest');
});

test('the program mark opens every program in the shared menu, the open one marked', () => {
  const { shell, win } = makeShell({ browserStore: { repo: PRIV, ref: '', defaultRef: 'main', config: hubManifest } });
  withPrograms(win);
  shell.syncUrl = () => {};
  shell.goProgram('sessions', 'changes');
  shell.menuRepo = PRIV; shell.menuKind = 'programs';
  const items = shell.repoMenuItems;
  assert.deepEqual(items.map(i => i.label), ['Sessions', 'Testing'],
    'only the programs: no row for the Map\'s list, none for GitHub');
  assert.ok(items.every(i => !i.external && typeof i.run === 'function'), 'every row opens a program here');
  assert.deepEqual(items.filter(i => i.current).map(i => i.label), ['Sessions']);
  items.find(i => i.label === 'Testing').run();
  assert.equal(shell.programName, 'testing');
  assert.equal(shell.programTab, 'changes', 'the switcher keeps the tab in view');
});

test('a mark that did not read is noted, and one the hub does not keep is not', async () => {
  const { shell, notes, win } = readerOf({ 'mehrlander/web-tools:docs/favicons/repos/a.svg': 403, 'mehrlander/web-tools:docs/favicons/repos/c.svg': '<svg/>' });
  const jobs = [];
  win.__job = (name, o, run) => { jobs.push(name); return run(); };
  for (const name of ['a', 'b', 'c']) shell.repoMarkSrc('mehrlander/' + name);
  await until(() => jobs.length === 3 && shell.repoMarkSrc('mehrlander/c') && notes.length);
  assert.deepEqual([jobs, notes.length, shell.repoMarkSrc('mehrlander/a')], [Array(3).fill('Icons and marks'), 1, '']);
});
