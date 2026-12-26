// alpineComponents/estate.js — scope and adoption, on the Repos card.
//
// These were a third tab on the Map view until 2026-08-03. They are facts about
// a REPO, and a Repos card is where a repo is described, so the Map was showing
// a second grid of the same repos with different columns.
//
// The move also settles a real bug the Map's own tests were written around: the
// Map kept its own roster, which drifted from estate membership (a repo joined
// the estate and was never graded). That property is now structural rather than
// asserted: the cards ARE the roster, so there is no second list to disagree.
//
// The grade is READ, not probed. It rides the config cache the estate already
// loads, computed by the crawl that is standing in front of each repo anyway.
// The first cut of this fanned out three live reads per member on every estate
// load, which is what a Map tab costs when it becomes a dashboard: a tab is
// opened sometimes, a dashboard is the front door. What is worth holding instead is the part that could
// still rot, which is what a card claims about a repo it has not finished
// probing, and that a failing check stays visible rather than collapsing into a
// score.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, tick, until } from './bootstrap.mjs';
import { ESTATE_FILES, openEstateParts } from './estate-source.mjs';
import { fakeGH } from './fake-gh.mjs';

const CACHE = {
  generatedAt: '2026-08-03T12:00:00Z',
  repos: {
    'me/aligned': {
      config: { estate: true, scope: 'A private base. Holds content, not conventions.' },
      align: { repo: 'me/aligned', role: null, verdict: 'aligned', marketplace: true,
               plugins: ['portable'], conventionsWired: true, hasClaudeMd: true, hasConfig: true,
               hookEvents: ['SessionStart'], scope: 'A private base. Holds content, not conventions.' },
    },
    'me/bare': {
      config: { estate: true, scope: 'docs/SCOPE.md' },
      align: { repo: 'me/bare', role: null, verdict: 'unaligned', marketplace: false,
               plugins: [], conventionsWired: false, hasClaudeMd: false, hasConfig: true,
               hookEvents: [], scope: 'docs/SCOPE.md' },
    },
    'me/hub': {
      config: { estate: true },
      align: { repo: 'me/hub', role: 'hub', verdict: 'hub', plugins: [], hookEvents: [], scope: '' },
    },
    'me/ungraded': { config: { estate: true } },   // in the cache, never graded
  },
};

const { window } = makeWindow({
  html: `<!doctype html><html><body><div id="es" x-data="estate()"></div><div x-data="reposView()"></div></body></html>`,
});
window.TOKEN = 'tkn';
const gh = fakeGH({ answers: { '/user/repos': [] } });
window.GH = gh.GH;
window.__app = {
  REGISTRY_REPO: 'me/registry', DEFAULT_REPO: 'me/tools', quickLinks: [],
  hasToken: () => true, _authState: 'auth', refreshConfigCache() {}, refreshActivity() {},
};

const Alpine = await startAlpine(window, [
  'lib/alpine-bundle.js',
  'lib/kits/surface.js',
  ...ESTATE_FILES, 'lib/alpineComponents/repos-view.js', 'lib/alpineComponents/repo-folders.js',
]);
const data = Alpine.$data(window.document.getElementById('es'));
await openEstateParts(data);
// The Repos grid is its own component, mounted inside the estate.
const repos = await until(() => Alpine.$data(window.document.querySelector('[x-data^="reposView"]')), 'the Repos pane mounts');
data.readAdoption(CACHE);

test('a scope is either the repo telling its own story, or pointing at where it told it', () => {
  assert.equal(repos.scopeIsFile('docs/SCOPE.md'), true);
  assert.equal(repos.scopeIsFile('projects/x/SCOPE.md'), true);
  assert.equal(repos.scopeIsFile('A private orchestration base. Holds content, not conventions.'), false);
  assert.equal(repos.scopeText({ scope: 'A private base.' }), 'A private base.');
  assert.equal(repos.scopeText({ scope: 'docs/SCOPE.md' }), '', 'a file pointer is not inline text');
  assert.equal(repos.scopeFile({ scope: 'docs/SCOPE.md' }), 'docs/SCOPE.md');
  assert.equal(repos.scopeFile({ scope: 'A private base.' }), '', 'prose is not a path');
  assert.equal(repos.scopeFileGh({ repo: 'me/x', scope: 'docs/SCOPE.md' }),
    'https://github.com/me/x/blob/HEAD/docs/SCOPE.md');
});

test('a scope is a file only when the whole string is the path, and padding is trimmed', () => {
  assert.equal(repos.scopeIsFile('See the notes in docs/SCOPE.md'), false);
  assert.equal(repos.scopeText({ scope: 'See the notes in docs/SCOPE.md' }), 'See the notes in docs/SCOPE.md');
  assert.equal(repos.scopeFile({ scope: 'See the notes in docs/SCOPE.md' }), '');
  assert.equal(repos.scopeIsFile(' docs/SCOPE.md '), true);
  assert.equal(repos.scopeFile({ scope: ' docs/SCOPE.md ' }), 'docs/SCOPE.md');
});

test('the grade comes out of the cache, with no reads of its own', () => {
  gh.requests.length = 0;
  const a = repos.adopt({ repo: 'me/aligned' });
  assert.ok(a, 'no row for a graded repo');
  assert.equal(a.verdict, 'aligned');
  assert.equal(a.scope, 'A private base. Holds content, not conventions.');
  const cls = ['me/aligned', 'me/bare', 'me/hub'].map(repo => repos.verdictCls(repos.adopt({ repo })));
  assert.equal(new Set(cls).size, 3, 'each verdict has a badge of its own: ' + cls);
  assert.notEqual(cls[0], repos.verdictCls(null), 'and an aligned one is not drawn as ungraded');
  assert.equal(repos.scopeFile(repos.adopt({ repo: 'me/bare' })), 'docs/SCOPE.md');
  assert.equal(repos.adoptChips({ repo: 'me/aligned' }).length, 4);
  assert.deepEqual(gh.requests, []);
});

test('the chips show every check, including the failing ones', () => {
  const chips = repos.adoptChips({ repo: 'me/bare' });
  assert.deepEqual([...chips].map(c => c.label), ['marketplace', 'plugins', 'conventions', 'config']);
  // A failing check is the next step, which is why it stays visible rather than
  // collapsing into a score.
  assert.equal(chips.find(c => c.label === 'config').on, true);
  assert.equal(chips.find(c => c.label === 'marketplace').on, false);
  assert.equal(chips.find(c => c.label === 'conventions').on, false);
  assert.equal(repos.adoptMissing({ repo: 'me/bare' }), 'marketplace, plugins, conventions', 'the card names the missing parts');
});

test('the hub carries a role, not a grade', () => {
  assert.equal(repos.adopt({ repo: 'me/hub' }).role, 'hub');
  assert.deepEqual([...repos.adoptChips({ repo: 'me/hub' })], [],
    'grading the hub against its own set says nothing');
});

test('ungraded is not the same as failing', () => {
  // A repo the crawl has not reached yet, and one that is not in the cache at
  // all, must both claim nothing. Rendering them as four failing checks would
  // report a cold cache as an estate that has adopted nothing.
  for (const repo of ['me/ungraded', 'me/never-heard-of']) {
    assert.equal(repos.adopt({ repo }), null, repo);
    assert.deepEqual([...repos.adoptChips({ repo })], [], repo);
    assert.equal(repos.scopeOf({ repo }), '', repo);
  }
});

test('a cache with no repos leaves every card silent rather than red', () => {
  data.readAdoption({ repos: {} });
  assert.deepEqual({ ...data.adoptRows }, {});
  assert.equal(repos.adopt({ repo: 'me/aligned' }), null);
  data.readAdoption(CACHE);
});

await tick(1);
