// alpineComponents/path-picker.js — logic-level tests for the tap-through
// path selector: descent by choose(), crumb jumps, file picks (emit and stay
// open), dir mode (folder-as-target, files naming their folder), and the lazy
// root loading that lets a caller offer every repo a token can see. There is no
// text input by design. Most tests inject the tree directly; the lazy ones use a
// fake GH that counts calls. No network, no pixels.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, tick, until } from './bootstrap.mjs';

const { window, problems } = makeWindow({
  html: `<!doctype html><html><body>
    <div id="pf" x-data="pathPicker({ mode: 'file' })"></div>
    <div id="pd" x-data="pathPicker({ mode: 'dir' })"></div>
  </body></html>`,
});

const Alpine = await startAlpine(window, [
  'lib/alpine-bundle.js',
  'lib/alpineComponents/path-picker.js',
]);

// The tree a real ensureTree() would build from two roots: a repo node whose
// name carries its own '/', folders with children, files without.
const TREE = () => [{
  name: 'me/open', kind: 'repo', repo: 'me/open', ref: '',
  children: [
    { name: 'lib', kind: 'folder', children: [
      { name: 'a.js', kind: 'file' },
      { name: 'b.js', kind: 'file' },
    ]},
    { name: 'README.md', kind: 'file' },
  ],
}, {
  name: 'other/lib@dev', kind: 'repo', repo: 'other/lib', ref: 'dev',
  children: [{ name: 'src', kind: 'folder', children: [{ name: 'x.js', kind: 'file' }] }],
}];

const file = Alpine.$data(window.document.getElementById('pf'));
const dir = Alpine.$data(window.document.getElementById('pd'));
for (const d of [file, dir]) { d.tree = TREE(); d._loaded = true; }
const plain_ = (v) => JSON.parse(JSON.stringify(v));

const picks = [];
window.document.getElementById('pf').addEventListener('path-pick', e => picks.push(plain_(e.detail)));
window.document.getElementById('pd').addEventListener('path-pick', e => picks.push(plain_(e.detail)));

const byName = (d, name) => d.children().find(n => n.name === name);

test('mounts with no startup warnings or errors', () => {
  assert.deepEqual(problems, []);
});

test('children() lists roots at the top, folders before files inside a repo', () => {
  file.scope = [];
  // The repo as GitHub lists it, in path order.
  file.tree[0].children = file.buildTree(['README.md', 'lib/a.js', 'lib/b.js'].map(path => ({ type: 'blob', path })));
  assert.deepEqual(plain_(file.children().map(n => n.name)), ['me/open', 'other/lib@dev']);
  file.choose(byName(file, 'me/open'));
  assert.deepEqual(plain_(file.children().map(n => n.name)), ['lib', 'README.md']);
});

test('choosing folders descends; jump and up walk back', () => {
  file.scope = []; file.open = true;
  file.choose(byName(file, 'me/open'));
  file.choose(byName(file, 'lib'));
  assert.deepEqual(plain_(file.scope.map(n => n.name)), ['me/open', 'lib']);
  file.up();
  assert.deepEqual(plain_(file.scope.map(n => n.name)), ['me/open']);
  file.jump(0);
  assert.equal(file.scope.length, 0);
});

test('file mode: choosing a file emits repo/ref/path, labels, and stays open', () => {
  picks.length = 0;
  file.scope = []; file.open = true;
  file.choose(byName(file, 'me/open'));
  file.choose(byName(file, 'lib'));
  file.choose(byName(file, 'b.js'));
  assert.deepEqual(plain_(picks), [{ repo: 'me/open', ref: '', path: 'lib/b.js' }]);
  assert.equal(file.open, true, 'stays open for the next grab');
  assert.equal(file.label, 'lib/b.js');
});

test('dir mode: dirSpec is null at the top, a spec inside a repo', () => {
  dir.scope = [];
  assert.equal(dir.dirSpec(), null);
  dir.choose(byName(dir, 'other/lib@dev'));
  dir.choose(byName(dir, 'src'));
  assert.deepEqual(plain_(dir.dirSpec()), { repo: 'other/lib', ref: 'dev', dir: 'src', spec: 'other/lib@dev:src' });
});

test('dir mode: choosing a file picks its containing folder and closes', () => {
  picks.length = 0;
  dir.scope = []; dir.open = true;
  dir.choose(byName(dir, 'other/lib@dev'));
  dir.choose(byName(dir, 'src'));
  dir.choose(byName(dir, 'x.js'));
  assert.deepEqual(plain_(picks), [{ repo: 'other/lib', ref: 'dev', dir: 'src', spec: 'other/lib@dev:src' }]);
  assert.equal(dir.open, false);
  assert.equal(dir.label, 'other/lib@dev:src');
});

test('dir mode: pickDir commits the bare repo root as owner/repo', () => {
  picks.length = 0;
  dir.scope = []; dir.open = true;
  dir.choose(byName(dir, 'me/open'));
  dir.pickDir();
  assert.deepEqual(plain_(picks), [{ repo: 'me/open', ref: '', dir: '', spec: 'me/open' }]);
});

// ---- lazy roots: the tree loads on entry, not at first open ---------------

// A GH stand-in that records every tree request, so "how many calls did showing
// the root list cost" is an assertion rather than a guess.
//
// The roots fixtures hang off globalThis rather than window: Alpine is imported
// into the Node realm, so its expression evaluator closes over globalThis, while
// the component files run in the jsdom window realm.
const treeCalls = [];
class CountingGH {
  constructor(conf = {}) { this.token = conf.token || ''; this.repo = conf.repo || ''; this.ref = ''; }
  async req(path) {
    treeCalls.push({ repo: this.repo, path });
    if (this.repo === 'me/broken') throw new Error('GitHub Error 404');
    return {
      truncated: false,
      tree: [
        { type: 'tree', path: 'src' },
        { type: 'blob', path: 'src/main.js' },
        { type: 'blob', path: 'LICENSE' },
      ],
    };
  }
}

// A picker with these options, added to the page: its element and its data.
function mountPicker(options) {
  const host = window.document.createElement('div');
  host.setAttribute('x-data', `pathPicker(${options})`);
  window.document.body.appendChild(host);
  Alpine.initTree(host);
  return { host, d: Alpine.$data(host) };
}

test('listing many roots costs no tree calls until one is entered', async () => {
  globalThis.ROOTS_MANY = Array.from({ length: 40 }, (_, i) => ({ repo: 'me/r' + i, ref: '' }));
  const { d } = mountPicker("{ mode: 'file', roots: () => ROOTS_MANY }");
  Alpine.store('browser').gh = new CountingGH({ token: 't', repo: 'me/open' });
  treeCalls.length = 0;

  await d.ensureTree();
  assert.equal(d.tree.length, 40, 'every root is listed');
  assert.equal(treeCalls.length, 0, 'showing the list must not fetch 40 trees');
  assert.equal(d.tree[0].children, null, 'an unentered repo is marked unloaded');

  await d.choose(d.tree[3]);
  assert.equal(treeCalls.length, 1, 'entering one repo costs exactly one call');
  assert.equal(treeCalls[0].repo, 'me/r3');
  assert.deepEqual(plain_(d.children().map(n => n.name)), ['src', 'LICENSE']);

  // Re-entering is free: the children are cached on the node.
  d.jump(0);
  await d.choose(d.tree[3]);
  assert.equal(treeCalls.length, 1, 're-entering a loaded repo refetches nothing');
});

test('a starting repository opens lazily without locking out the repository list or resetting on reopen', async () => {
  let startReads = 0;
  globalThis.START_REPO = () => { startReads++; return 'me/current'; };
  globalThis.START_ROOTS = async () => [
    { repo: 'me/other', ref: 'trunk' },
    { repo: 'me/current', ref: 'main' },
    { repo: 'me/last', ref: 'HEAD' },
  ];
  globalThis.START_GH = new CountingGH({ token: 't' });
  treeCalls.length = 0;
  const { d } = mountPicker("{ trigger: false, roots: () => START_ROOTS(), gh: () => START_GH, startRepo: () => START_REPO() }");
  await tick();
  assert.equal(d.open, false);
  assert.equal(d.tree.length, 0, 'mounting the closed picker does not list or read trees');
  assert.equal(treeCalls.length, 0);
  assert.equal(startReads, 0, 'the initial repository is resolved on first open');
  d.toggle();
  await until(() => d.scope[0]?.repo === 'me/current' && !d.loading, 'the requested starting repository');
  assert.equal(d.tree.length, 3);
  assert.equal(d.scope[0], d.tree[1], 'the starting repo is matched by name rather than its position');
  assert.equal(d.scope[0].ref, 'main');
  assert.equal(d.floor, 0, 'the starting repository is not a navigation floor');
  assert.equal(startReads, 1);
  assert.deepEqual(treeCalls, [{ repo: 'me/current', path: 'git/trees/main?recursive=1' }]);
  assert.equal(d.tree[0].children, null, 'other repositories remain unread');
  assert.equal(d.tree[2].children, null);
  assert.deepEqual(plain_(d.children().map(n => n.name)), ['src', 'LICENSE']);
  await d.choose(byName(d, 'src'));
  d.toggle(); d.toggle();
  await tick();
  assert.deepEqual(plain_(d.scope.map(n => n.name)), ['me/current@main', 'src'], 'reopening keeps the browsed folder');
  assert.equal(treeCalls.length, 1, 'reopening does not load the starting repository again');
  assert.equal(startReads, 1);
  d.up(); d.up();
  assert.equal(d.scope.length, 0, 'Up still reaches the repository list');
  assert.deepEqual(plain_(d.children().map(n => n.repo)), ['me/other', 'me/current', 'me/last']);
  await d.choose(d.tree[0]);
  assert.deepEqual(treeCalls[1], { repo: 'me/other', path: 'git/trees/trunk?recursive=1' });
});

test('an unmatched starting repository leaves the repository list without reading trees', async () => {
  globalThis.START_GH = new CountingGH({ token: 't' });
  const { d } = mountPicker("{ roots: () => ['me/other'], gh: () => START_GH, startRepo: 'me/missing' }");
  await tick();
  treeCalls.length = 0;
  d.toggle();
  await until(() => d.tree.length === 1, 'the repository list without a starting match');
  assert.equal(d.scope.length, 0);
  assert.equal(d.floor, 0);
  assert.equal(d.error, '');
  assert.equal(treeCalls.length, 0);
});

test('an async roots function is awaited', async () => {
  globalThis.ROOTS_ASYNC = async () => {
    await new Promise(r => setTimeout(r, 1));
    return ['me/from-a-promise'];
  };
  const { d } = mountPicker("{ mode: 'file', roots: () => ROOTS_ASYNC() }");
  Alpine.store('browser').gh = new CountingGH({ token: 't', repo: 'me/open' });
  await d.ensureTree();
  assert.deepEqual(plain_(d.tree.map(n => n.name)), ['me/from-a-promise']);
});

test('a roots function that throws leaves a stated error, not a blank panel', async () => {
  globalThis.ROOTS_BAD = async () => { throw new Error('401 bad token'); };
  const { d } = mountPicker("{ mode: 'file', roots: () => ROOTS_BAD() }");
  Alpine.store('browser').gh = new CountingGH({ token: '', repo: 'me/open' });
  await d.ensureTree();
  assert.match(d.error, /Could not list repositories.*401 bad token/);
  assert.deepEqual(plain_(d.tree), []);
});

test('a repo whose tree fails reads as empty and says why', async () => {
  const { d } = mountPicker("{ mode: 'file', roots: () => ['me/broken'] }");
  Alpine.store('browser').gh = new CountingGH({ token: 't', repo: 'me/open' });
  await d.ensureTree();
  await d.choose(d.tree[0]);
  assert.deepEqual(plain_(d.children()), [], 'an unreadable repo is empty, not null');
  assert.match(d.error, /Could not read me\/broken/);
  assert.equal(d.loading, false, 'the spinner is cleared on failure');
});

test('a failed repo\'s message goes when another repo is entered, and the failed one is read again', async () => {
  let up = false;
  class FlakyGH extends CountingGH {
    req(...a) { return this.repo === 'me/broken' && up ? Promise.resolve({ tree: [{ path: 'now.md', type: 'blob' }] }) : super.req(...a); }
  }
  const { d } = mountPicker("{ mode: 'file', roots: () => ['me/broken', 'me/open'] }");
  Alpine.store('browser').gh = new FlakyGH({ token: 't', repo: 'me/open' });
  await d.ensureTree();
  const [broken, open] = d.tree;
  for (const label of ['on its first load', 'when it is already loaded']) {
    await d.choose(broken);
    assert.match(d.error, /Could not read me\/broken/);
    d.up();
    await d.choose(open);
    assert.equal(d.error, '', 'the good repo shows no failure ' + label);
    d.up();
  }
  up = true;
  await d.choose(broken);
  assert.equal(d.error, '');
  assert.deepEqual(plain_(d.children().map(n => n.name)), ['now.md']);
});

test('a list that could not be read is asked for again, a cut-short tree is said of its own repo, and a second press enters once', async () => {
  let up = false, go;
  globalThis.ROOTS_LATER = async () => { if (!up) throw new Error('offline'); return ['me/big', 'me/small']; };
  // own way: the suite's stand-in, its answer held back so a repository can be pressed twice
  class SlowGH extends CountingGH {
    async req(...a) { const r = await super.req(...a); if (this.repo === 'me/big') await new Promise((ok) => { go = ok; }); return { ...r, truncated: this.repo === 'me/big' }; }
  }
  Alpine.store('browser').gh = new SlowGH({ token: 't', repo: 'me/open' });
  const { host, d } = mountPicker("{ roots: () => ROOTS_LATER() }");
  const cut = () => host.querySelector('[x-show*="truncated"]').style.display !== 'none';
  d.toggle(); await until(() => /offline/.test(d.error), 'the failure');
  up = true;
  d.toggle(); d.toggle(); await until(() => d.tree.length === 2, 'the list on the next opening');
  assert.equal(d.error, '');
  const first = d.choose(d.tree[0]);
  await until(() => go, 'the read'); d.choose(d.tree[0]); d.commitActive();
  go(); await first;
  assert.deepEqual(plain_(d.scope.map((n) => n.name)), ['me/big']);
  await until(cut, 'the warning');
  d.up(); await d.choose(d.tree[1]);
  await until(() => !cut(), 'no warning on the other');
});

// ---- host-driven filtering: the pieces a field drives --------------------

test('setQuery filters the current level and keeps a row active', () => {
  file.scope = []; file.setQuery('');
  file.choose(byName(file, 'me/open'));
  assert.deepEqual(plain_(file.matches().map(n => n.name)), ['lib', 'README.md']);

  file.setQuery('read');
  assert.deepEqual(plain_(file.matches().map(n => n.name)), ['README.md']);
  assert.equal(file.active, 0, 'the top match is always the active row');

  file.setQuery('zzz');
  assert.deepEqual(plain_(file.matches()), [], 'no match is an empty list, not everything');
  file.setQuery('');
});

test('ranking is exact, then prefix, then substring, containers first', () => {
  const d = file;
  d.scope = []; d.setQuery('');
  d.tree = [
    { name: 'zz-ab', kind: 'folder', children: [] },
    { name: 'ab', kind: 'file' },
    { name: 'abc', kind: 'file' },
    { name: 'ab-dir', kind: 'folder', children: [] },
    { name: 'nope', kind: 'file' },
  ];
  d.setQuery('ab');
  assert.deepEqual(plain_(d.matches().map(n => n.name)),
    ['ab', 'ab-dir', 'abc', 'zz-ab'],
    'exact first, then prefix with the folder ahead of the file, then substring');
  d.tree = TREE(); d.scope = []; d.setQuery('');
});

test('a query typed as the displayed name ranks exact, and matching ignores case', () => {
  file.scope = []; file.setQuery('');
  file.choose(byName(file, 'me/open'));
  file.children().unshift({ name: 'README.md.bak', kind: 'file' });
  file.setQuery('README.md');
  assert.deepEqual(plain_(file.matches().map(n => n.name)), ['README.md', 'README.md.bak']);
  file.setQuery('Readme');
  assert.ok(plain_(file.matches().map(n => n.name)).includes('README.md'));
  file.tree = TREE(); file.scope = []; file.setQuery('');
});

test('move wraps in both directions and survives an empty list', () => {
  file.scope = []; file.setQuery('');
  const n = file.matches().length;
  assert.ok(n >= 2, 'need at least two roots for this to mean anything');
  assert.equal(file.active, 0);
  file.move(1);
  assert.equal(file.active, 1);
  file.move(-1);
  assert.equal(file.active, 0);
  file.move(-1);
  assert.equal(file.active, n - 1, 'up from the top wraps to the bottom');
  file.move(1);
  assert.equal(file.active, 0, 'down from the bottom wraps to the top');

  file.setQuery('no-such-thing');
  file.move(1);
  assert.equal(file.active, 0, 'an empty list leaves the active row at zero');
  file.setQuery('');
});

test('commitActive descends a container and emits a file', () => {
  picks.length = 0;
  file.scope = []; file.open = true; file.setQuery('');

  // The active row is a repo: committing descends rather than emitting.
  file.setQuery('open');
  assert.equal(file.matches()[file.active].name, 'me/open');
  assert.equal(file.commitActive(), true);
  assert.deepEqual(plain_(file.scope.map(n => n.name)), ['me/open']);
  assert.deepEqual(picks, [], 'descending is not a pick');
  assert.equal(file.query, '', 'a new level starts unfiltered');

  // Now a file: committing emits it. The match is case-insensitive.
  file.setQuery('readme');
  assert.equal(file.matches()[file.active].name, 'README.md');
  assert.equal(file.commitActive(), true);
  assert.deepEqual(plain_(picks), [{ repo: 'me/open', ref: '', path: 'README.md' }]);

  // And a folder deeper in: committing descends again, no pick emitted.
  file.jump(1);
  file.setQuery('lib');
  assert.equal(file.commitActive(), true);
  assert.deepEqual(plain_(file.scope.map(n => n.name)), ['me/open', 'lib']);
  assert.equal(picks.length, 1, 'descending still is not a pick');
});

test('commitActive on an empty list is a no-op that reports itself', () => {
  file.scope = []; file.setQuery('nothing matches this');
  assert.equal(file.commitActive(), false);
  file.setQuery('');
});

test('walking back up clears the filter with the level', () => {
  file.scope = []; file.setQuery('');
  file.choose(byName(file, 'me/open'));
  file.setQuery('read');
  assert.equal(file.query, 'read');
  file.up();
  assert.equal(file.query, '', 'a stale query must not keep filtering the level above');
  assert.equal(file.active, 0);
});

test('descending announces itself so a host can clear its own field', () => {
  const seen = [];
  const host = window.document.getElementById('pf');
  const onDescend = e => seen.push(e.detail.scope);
  host.addEventListener('path-descend', onDescend);
  file.scope = []; file.setQuery('');
  file.choose(byName(file, 'me/open'));
  file.choose(byName(file, 'lib'));
  host.removeEventListener('path-descend', onDescend);
  assert.deepEqual(plain_(seen), [['me/open'], ['me/open', 'lib']]);
});

// ---- inline and based: the Files views (alpineComponents/file-browser.js) ----

class DeepGH {
  constructor(conf = {}) { this.token = conf.token || ''; this.repo = conf.repo || ''; this.ref = ''; }
  async req(path) {
    treeCalls.push({ repo: this.repo, path });
    return { truncated: false, tree: [
      { type: 'blob', path: 'README.md' },
      { type: 'tree', path: 'projects' },
      { type: 'tree', path: 'projects/wps' },
      { type: 'tree', path: 'projects/wps/app' },
      { type: 'blob', path: 'projects/wps/app/Profile.ps1' },
      { type: 'blob', path: 'projects/wps/README.md' },
      { type: 'tree', path: 'projects/other' },
      { type: 'blob', path: 'projects/other/x.md' },
    ] };
  }
}

test('a based, inline picker opens on its folder and never climbs out of it', async () => {
  Alpine.store('browser').gh = new DeepGH({ token: 't', repo: 'me/home' });
  const { host, d } = mountPicker("{ inline: true, trigger: false, base: { repo: 'me/home', ref: 'dev', dir: 'projects/wps/' }, startRepo: 'me/home' }");
  await until(() => d.floor !== 0, 'the picker opens on its base');
  assert.equal(d.open, true, 'inline is open from the start, with no opener');
  assert.deepEqual(plain_(d.scope.map(n => n.name)), ['me/home@dev', 'projects', 'wps']);
  assert.equal(d.floor, 3);
  assert.deepEqual(plain_(d.children().map(n => n.name)), ['app', 'README.md']);
  d.up(); d.jump(0);
  assert.deepEqual(plain_(d.scope.map(n => n.name)), ['me/home@dev', 'projects', 'wps'], 'Up and the crumbs stop at the base');
  await d.choose(d.children().find(n => n.name === 'app'));
  const picked = [];
  host.addEventListener('path-pick', e => picked.push(plain_(e.detail)));
  await d.choose(d.children().find(n => n.name === 'Profile.ps1'));
  assert.deepEqual(picked, [{ repo: 'me/home', ref: 'dev', path: 'projects/wps/app/Profile.ps1' }]);
  assert.equal(d.picked, 'projects/wps/app/Profile.ps1', 'the picked file is marked in the list');
  assert.equal(d.pathOf({ name: 'Profile.ps1' }), 'projects/wps/app/Profile.ps1');
  await tick();
  const visible = el => el.style.display === 'none' ? ''
    : el.children.length ? [...el.children].map(visible).join('') : el.textContent.trim();
  const crumbs = [...host.querySelectorAll('nav[aria-label="Current path"] > span')].map(visible).filter(Boolean);
  assert.deepEqual(crumbs, ['wps', '/app'], 'the crumbs begin at the base');
  assert.equal(host.querySelector('[aria-label="Close"]').style.display, 'none', 'inline has no close button');
});

test('a start folder under the base opens there, with the crumbs above it walkable', async () => {
  Alpine.store('browser').gh = new DeepGH({ token: 't', repo: 'me/home' });
  const { d } = mountPicker("{ inline: true, trigger: false, base: { repo: 'me/home', dir: '' }, start: 'projects/wps/app' }");
  await until(() => d.scope.length === 4, 'the picker opens on its start folder');
  assert.deepEqual(plain_(d.scope.map(n => n.name)), ['me/home', 'projects', 'wps', 'app']);
  assert.equal(d.floor, 1, 'the floor is the repo root, not the start');
  d.jump(0);
  assert.deepEqual(plain_(d.scope.map(n => n.name)), ['me/home']);
  // A base folder the tree lacks says so rather than posing as the root.
  const { d: b } = mountPicker("{ inline: true, trigger: false, base: { repo: 'me/home', dir: 'projects/gone' } }");
  await until(() => b.error, 'the missing folder is reported');
  assert.match(b.error, /No folder projects\/gone in me\/home/);
});
