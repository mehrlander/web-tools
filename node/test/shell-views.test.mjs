// The two views the shell mounts in its own scope: a project
// (lib/alpineComponents/project-view.js) and a repository's front page
// (repo-front.js). Mounted here over the real shell, which holds what the address says:
// what each one reads as its tab is shown, and what the shell sees of it.
// shell-projects.test.mjs and shell-repos.test.mjs hold what they draw.

import test from 'node:test';
import assert from 'node:assert/strict';
import { marked } from 'marked';
import createDOMPurify from 'dompurify';
import { makeWindow, readerSees, runLib, startAlpine, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';
import { shellScript, SHELL_VIEWS } from './shell.mjs';

const { window, problems } = makeWindow({ url: 'https://localhost/web-tools/app/' });
Object.assign(window, { marked, DOMPurify: createDOMPurify(window), GuideRender: { needMarked: async () => {} } });
let answers = {};
const gh = fakeGH({ files: { 'me/home:README.md': () => answers.front ?? '# home\n\nThe front', 'me/home:projects/a/README.md': () => answers.a ?? '# Alpha\n\nWhat A is',
  'me/home:projects/b/README.md': '# Beta', 'me/home:projects/a/docs/one.md': 'The first document' } });
window.GH = gh.GH;
const Alpine = await startAlpine(window, ['lib/kits/url-params.js', 'lib/kits/repo-address.js', 'lib/kits/csv.js', 'lib/kits/search-groups.js', 'lib/kits/src-doc.js', 'lib/kits/md-doc.js',
  'lib/kits/repo-mark.js', 'lib/kits/page-thumbs.js', 'lib/kits/repo-doc.js', ...SHELL_VIEWS.map((f) => 'lib/' + f)]);
for (const name of ['gallery', 'fileBrowser']) Alpine.data(name, () => ({}));
const store = Alpine.store('browser', { repo: 'me/home', ref: 'main', defaultRef: 'main', repoObj: null, gh: new gh.GH({ repo: 'me/home', ref: 'main' }),
  config: { projects: [{ path: 'projects/a', label: 'Alpha' }, { path: 'projects/b', label: 'Beta' }] } }) ?? Alpine.store('browser');
Alpine.store('toast', () => {});
// own way: the page's own script, which is no file of lib/
const app = new window.Function(shellScript() + '\n;return app;')();
const read = (re) => gh.reads.filter((r) => re.test(r)).length;
async function open(view, set) {
  gh.reads.length = 0; answers = {};
  const shell = window.__app = Alpine.reactive(Object.assign(app(), { $nextTick: Alpine.nextTick, syncUrl() {}, view, ...set }));
  store.ref = 'main';
  const el = window.document.createElement('div'), root = Alpine.addScopeToNode(el, shell);
  el.innerHTML = `<div x-data="${view === 'project' ? 'projectView' : 'repoFront'}()"></div>`;
  window.document.body.append(el);
  // own way: a view in the scope of the shell the case made
  Alpine.initTree(el);
  const data = Alpine.$data(el.firstElementChild);
  return { shell, data, sees: () => readerSees(el), done() { root(); Alpine.destroyTree(el); el.remove(); } };
}

test('a project reads its README as its Overview is shown, and again at another ref', async () => {
  const v = await open('project', { projectPath: 'projects/a' });
  try {
    await until(() => /What A is/.test(v.sees()), 'the README');
    assert.equal(read(/README/), 1);
    v.shell.goProjectTab('files');
    v.shell.goProjectTab('overview');
    await until(() => /What A is/.test(v.sees()));
    assert.equal(read(/README/), 1, 'the one it has stands');
    store.ref = 'claude/x';
    await until(() => read(/README/) === 2, 'the README at the other ref');
    v.shell.goProject('projects/b');
    await until(() => read(/projects\/b\/README/) === 1, 'the other project');
  } finally { v.done(); }
});

test('a README that did not read is asked for again at the next tap on its tab', async () => {
  const v = await open('project', { projectPath: 'projects/a' });
  try {
    v.data.texts.project = {};
    answers.a = 403;
    store.ref = 'claude/y';
    await until(() => /README\.md did not read/.test(v.sees()), 'the reason');
    answers.a = undefined;
    v.shell.goProjectTab('overview');
    await until(() => /What A is/.test(v.sees()), 'the README');
  } finally { v.done(); }
});

test('Docs reads its list and its document when it is shown, and the address follows the one picked', async () => {
  const v = await open('project', { projectPath: 'projects/a', projectTab: 'files' });
  try {
    assert.equal(gh.reads.length, 0, 'Files draws its own tree');
    v.shell.goProjectTab('docs');
    await until(() => /docs\s*1/.test(v.sees()), 'the list, its folder closed');
    v.data.openProjectDoc('docs/one.md');
    assert.equal(v.shell.projectDocSel, 'docs/one.md', 'the shell, which stamps the address, holds it');
    await until(() => /The first document/.test(v.sees()), 'the document');
    v.data.projectDocsQ = 'one';
    v.shell.goProject('projects/b', 'docs');
    await until(() => v.data.projectDocsQ === '', 'a filter is its project\'s');
  } finally { v.done(); }
});

test('a front page reads its README while Overview is on screen, and not under another view or tab', async () => {
  const v = await open('landing', { landingTab: 'files' });
  try {
    assert.equal(read(/README/), 0);
    v.shell.goLandingTab('overview');
    await until(() => /The front/.test(v.sees()), 'the README');
    v.shell.view = 'docs';
    store.ref = 'claude/x';
    await new Promise((r) => Alpine.nextTick(r));
    assert.equal(read(/README/), 1, 'nothing is read behind another view');
    v.shell.view = 'landing';
    await until(() => read(/README/) === 2, 'the README at the ref now open');
  } finally { v.done(); }
  assert.deepEqual(problems, []);
});
