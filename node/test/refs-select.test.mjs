// refs-select.test.mjs — the selection (docs/loader.md, "The selection"): a
// link names, for any repository a page reads, the ref to read it at, and the
// GH client follows it for reads while every write stays where it was.
//
// Three copies of the resolver exist, because three documents install it
// before any other code runs: lib/gh-api.js (a deployed page), the renderer's
// prelude (pages/toss-render.html) and the top-mode launcher
// (pages/scratch/toss-top-probe.html). They are lifted out here and held to one
// table of answers, and the four parsers of `refs=owner/repo@ref[:path]` to one
// grammar, so a link can never mean two things in two places.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { lift } from './lift.mjs';

const read = p => readFileSync(path.join(repoRoot, p), 'utf8');
const GHAPI = read('lib/gh-api.js'), RENDER = read('pages/toss-render.html'),
      LAUNCH = read('pages/scratch/toss-top-probe.html'), ENTRY = read('lib/entry.js'),
      STORE = read('lib/gh-store.js');

// Each copy as (E, I, repo, path, pathOnly) => ref.
const copies = {
  renderer: new Function(lift(RENDER, 'refForIn') + 'return refForIn;')(),
  launcher: new Function(lift(LAUNCH, 'refForIn') + 'return refForIn;')(),
  ghApi: (E, I, repo, p, pathOnly) => {
    const window = { __refs: E, __refsImplied: I };
    new Function('window', lift(GHAPI, 'window.__refFor'))(window);
    return window.__refFor(repo, p, pathOnly);
  },
};

const E = {
  'o/r': 'repo-br',
  'o/r:lib/': 'dir-br',
  'o/r:lib/kits/x.js': 'file-br',
  'o/r:pages/a.html': 'page-br',
  'o/other': 'other-br',
};
const I = { 'o/r': 'implied-r', 'o/implied-only': 'implied-only-br' };
const CASES = [
  // [repo, path, pathOnly, expected, why]
  ['o/r', 'lib/kits/x.js', false, 'file-br', 'a file entry beats its folder'],
  ['o/r', 'lib/kits/y.js', false, 'dir-br', 'a folder entry covers what is under it'],
  ['o/r', 'lib', false, 'repo-br', 'a folder entry does not cover the folder name without its slash'],
  ['o/r', '/lib/kits/x.js', false, 'file-br', 'a leading slash is ignored'],
  ['o/r', 'pages/a.html', false, 'page-br', 'a file entry'],
  ['o/r', 'pages/a.html.bak', false, 'repo-br', 'a file entry does not cover a longer name'],
  ['o/r', 'pages/b.html', false, 'repo-br', 'the repository entry for the rest'],
  ['o/r', '', false, 'repo-br', 'no path: the repository entry'],
  ['o/r', undefined, false, 'repo-br', 'an absent path reads as none'],
  ['o/r', 'pages/b.html', true, '', 'pathOnly answers path entries alone'],
  ['o/r', 'lib/a.js', true, 'dir-br', 'pathOnly still answers a folder entry'],
  ['o/other', 'x', false, 'other-br', 'another repository'],
  ['o/implied-only', 'x', false, 'implied-only-br', 'an implication answers where nothing was asked'],
  ['o/none', 'x', false, '', 'nothing selected, nothing implied'],
  ['o/r2', 'lib/kits/x.js', false, '', 'a repository whose name extends another is not it'],
];

for (const [name, fn] of Object.entries(copies)) {
  test(`the ${name} resolver answers the selection table`, () => {
    for (const [repo, p, pathOnly, want, why] of CASES) {
      assert.equal(fn(E, I, repo, p, pathOnly), want, `${repo} ${p} ${pathOnly}: ${why}`);
    }
  });
}

test('an explicit entry outranks an implied one for the same repository', () => {
  for (const fn of Object.values(copies)) {
    assert.equal(fn({ 'o/r': 'asked' }, { 'o/r': 'implied' }, 'o/r', 'x'), 'asked');
    assert.equal(fn({}, { 'o/r': 'implied' }, 'o/r', 'x'), 'implied');
  }
});

// ── the grammar ──────────────────────────────────────────────────────────────
// Four places read refs=: a deployed page (gh-api.js), the entry module, the
// renderer and the launcher. Each is run on the same values, since a copy that
// drifts is a link that means two things.
const VALUES = [
  'mehrlander/home@revised-records',
  'mehrlander/web-tools@claude/x-y:lib/alpineComponents/map.js',
  'mehrlander/web-tools@main:lib/',
  'o/r@sha123:/leading.js',
  'not-a-repo@x', 'o/r', 'o/r@', 'o/r/deep@x', 'o r/x@y',
];
const READ = {
  'mehrlander/home': 'revised-records',
  'mehrlander/web-tools:lib/alpineComponents/map.js': 'claude/x-y',
  'mehrlander/web-tools:lib/': 'main',
  'o/r:leading.js': 'sha123',
};
const QUERY = '?' + new URLSearchParams(VALUES.map((v) => ['refs', v]));
const parseRefs = new Function(lift(RENDER, 'parseRefs') + 'return parseRefs;')();
// The loop that fills E from refs=, from the two where it is not a function.
const fill = (src, q) => {
  const [loop] = src.match(/const E = \{\};\n( *)for \(const v of \w+\.getAll\('refs'\)\)[\s\S]*?\n\1\}/);
  return new Function('q', 'own', loop + 'return E;')(q, q);
};
test('the four refs= parsers share one grammar', async () => {
  const q = new URLSearchParams(QUERY);
  assert.deepEqual((await freshGhApi(QUERY)).window.__refs, READ, 'lib/gh-api.js');
  delete globalThis.window;
  assert.deepEqual(fill(ENTRY, q), READ, 'lib/entry.js');
  assert.deepEqual(fill(LAUNCH, q), READ, 'pages/scratch/toss-top-probe.html');
  assert.deepEqual(parseRefs(VALUES, {}), READ, 'pages/toss-render.html');
});

test('the grammar reads repository, file and folder entries, and a ref with slashes', () => {
  assert.deepEqual(parseRefs(['o/r@v1', 'o/r@a/b:x.js', 'o/r@a/b:lib/'], {}), { 'o/r': 'v1', 'o/r:x.js': 'a/b', 'o/r:lib/': 'a/b' });
  assert.deepEqual(parseRefs(['o/r@new'], { 'o/r': 'old', 'o/other': 'kept' }), { 'o/r': 'new', 'o/other': 'kept' }, 'over what it was given');
});

// ── which names a link may choose ────────────────────────────────────────────
// lib/own-version.js is asked by every reader of a version before anything of
// it runs (its header names them). Each reader is run here on the same names:
// refused ones spell a pull request, or climb to another account's repository.
const REFUSED = ['refs/pull/5/head', 'pull/5/head', 'refs/pull/5/merge', 'Refs/Pull/5/head', './pull/5/head', 'refs/./pull/5/head',
  'refs\\pull\\5\\head', 're\tfs/pull/5/head', 'refs%2Fpull%2F5%2Fhead', '../../someone/else/main', '.\t./.\t./someone/else/main',
  '%2e%2e/%2e%2e/someone/else/main', 'someone:main', 'main~0', 'main^2', 'main@{1}', 'main?x', 'main#x'];
const TAKEN = ['main', 'claude/x-y', 'v1.2.3', 'dependabot/npm_and_yarn/a-1.2', 'refs/heads/main', 'fix/pull-to-refresh', 'a.b_c+d'];
const { own, inAddress, runAt } = await import('../../lib/own-version.js');
const at = (search = '', hash = '') => { globalThis.location = { search, hash, pathname: '/p' }; };
test.afterEach(() => { delete globalThis.location; delete globalThis.window; delete globalThis.document; });
// The page body a refusal is written on.
const body = () => ({ removeAttribute() {}, replaceChildren(t) { this.says = t; } });

// Each reader as (name) => what it said when it refused, or '' when it went on.
const said = (p) => p.then(() => '', (e) => e.message);
const readers = {
  'the address of any page': (ref) => { at('?use=' + encodeURIComponent(ref)); return said(own()); },
  'the last of two values, which a renderer passes on': (ref) => { at('?use=main&use=' + encodeURIComponent(ref)); return said(own()); },
  'lib/entry.js': async (ref) => {
    const ran = [], search = '?use=' + encodeURIComponent(ref), document = { body: body() }, window = { document };
    at(search);
    const code = ENTRY.replace(/import\.meta\.url/g, "'https://x/lib/entry.js'").replace(/\bimport\(/g, 'import_(');
    // own way: entry.js is a module, and what it imports is answered here
    await said(new Function('window', 'location', 'import_', 'fetch', 'URL', `return (async () => {${code}})()`)(window, globalThis.location,
      async (u) => { if (u !== './own-version.js') ran.push(u); return { own }; }, async () => ({ ok: true, text: async () => '' }),
      Object.assign(function (u) { return new URL(u); }, { createObjectURL: () => 'blob:x', revokeObjectURL() {} })));
    assert.equal(ran.length, document.body.says ? 0 : 1, 'the library runs only where nothing was refused');
    return document.body.says || '';
  },
  'lib/gh-api.js': (ref) => said(freshGhApi('?refs=mehrlander/web-tools@' + encodeURIComponent(ref) + ':lib/a.js')),
  'a page with a pre-build': async (ref) => {
    at('?use=' + encodeURIComponent(ref));
    const real = globalThis.fetch;
    globalThis.fetch = async () => ({ ok: true, text: async () => '' });
    // Node imports no blob, so a bundle that would have run fails there.
    try { return (await said(runAt(ref, 'dist/web-tools.js'))).replace(/^.*blob:.*$/s, ''); } finally { globalThis.fetch = real; }
  },
  'pages/toss-render.html': (ref) => shown(`mehrlander/web-tools@${ref}:pages/x.html`),
  'the version a toss asks of the library': (ref) => shown('mehrlander/web-tools:pages/x.html', { 'mehrlander/web-tools': ref }),
  'a toss inside a toss': (ref) => shown(`mehrlander/web-tools@old:pages/toss-render.html#gh=${encodeURIComponent(`mehrlander/web-tools@${ref}:x.html`)}`),
  'the viewer a file is shown in': async (ref) => {
    at();
    const run = new Function('SELECTED', 'window', `const DATA_VIEWER_REPO = 'mehrlander/web-tools', dataRuntimes = new Map();
      ${REFUSAL}${lift(RENDER, 'dataRuntime').replace("import('https", "went('https")}return dataRuntime;`);
    const why = await said(run({}, {})(ref));
    return /went/.test(why) ? '' : why;
  },
  'pages/shortcuts.html': (ref) => {
    at();
    return said(new Function('REF', `const TOOLS = 'mehrlander/shortcut-tools', CATALOG = '', fetch = async () => ({ ok: true, text: async () => '{}' });
      let catalog; ${lift(read('pages/shortcuts.html'), 'loadCatalog').replace("import('../lib/own-version.js')", OWN)}return loadCatalog();`)(ref));
  },
  'pages/shortcut-edit.html': async (ref) => {
    at('?ref=' + encodeURIComponent(ref));
    let made;
    const Alpine = { data: (name, make) => { made = make(); } }, document = { addEventListener: (type, fn) => fn() };
    new Function('Alpine', 'document', 'location', 'fetch', inline('pages/shortcut-edit.html'))(Alpine, document, globalThis.location, async () => ({ ok: true, json: async () => [] }));
    await made.boot();
    return made.err;
  },
  'pages/launcher.html': async (ref) => {
    at('?use=' + encodeURIComponent(ref));
    const setup = new Function('window', 'location', 'fetch', inline('pages/launcher.html') + 'return launcherSetup();')({}, globalThis.location, async () => ({ ok: true, text: async () => 'theirs' }));
    await setup.fetchTemplate();
    assert.equal(setup.template, setup.templateError ? '' : 'theirs', 'no bookmarklet to copy where the version was refused');
    return setup.templateError;
  },
  'pages/scratch/toss-top-probe.html': async (ref) => {
    at('?gh=' + encodeURIComponent(`mehrlander/web-tools@${ref}:pages/x.html`));
    let wrote = false;
    const document = { body: {}, open() {}, close() {}, write() { wrote = true; } };
    await new AsyncFunction('document', 'location', 'fetch', inline('pages/scratch/toss-top-probe.html'))(document, globalThis.location, async () => ({ ok: true, text: async () => 'page' }));
    assert.equal(wrote, !document.body.textContent);
    return document.body.textContent || '';
  },
};
const AsyncFunction = (async () => {}).constructor;
// A page's one script, with own-version.js where it is on this disk.
const inline = (page) => read(page).match(/<script(?: type="module")?>\n([\s\S]*?)<\/script>\n/g).map((t) => t.replace(/^<script[^>]*>|<\/script>\n$/g, '')).at(-1)
  .replace(/import\('(?:\.\.\/)+lib\/own-version\.js'\)/, OWN);
const OWN = `import(${JSON.stringify(new URL('../../lib/own-version.js', import.meta.url).href)})`;
const REFUSAL = lift(RENDER, 'refusal').replace("import('../lib/own-version.js')", OWN);
// The toss renderer's showAddress: what it says in place of the page, or ''.
async function shown(addr, SELECTED = {}) {
  at();
  const says = [];
  const showAddress = new Function('says', 'SELECTED', `const OWNERS = ['mehrlander'], RAW_MEDIA = '', TOP = false, window = {}, DATA_VIEWER_REPO = 'mehrlander/web-tools';
    const refForIn = () => '', repoContentsUrl = () => 'u', ghHeaders = () => ({}), libRef = () => 'main', forcedWidth = 0;
    const read = async () => ({ ok: true }), readContents = async () => 'page', inlineRelativeDeps = async t => t;
    const turn = () => () => false, say = () => {}, note = () => {}, addressHtml = t => t, withLook = async t => t, setSubject = () => {}, showTrusted = () => says.push('');
    const showEmpty = m => says.push(m);
    ${lift(RENDER, 'ADDR_RE', 'parse', 'PIN_RE', 'splitPin')}${REFUSAL}${lift(RENDER, 'showAddress')}return showAddress;`)(says, SELECTED);
  await showAddress(addr);
  assert.equal(says.length, 1);
  return says[0];
}
// These read a ref up to its ':', so 'someone:main' is a ref and a path to them.
const COLON_ENDS = ['lib/gh-api.js', 'pages/toss-render.html', 'a toss inside a toss', 'pages/scratch/toss-top-probe.html'];
for (const [name, reader] of Object.entries(readers)) {
  test(`${name} refuses a name no branch, tag or commit has, and says so`, async () => {
    for (const ref of REFUSED) if (!ref.includes(':') || !COLON_ENDS.includes(name)) assert.match(await reader(ref), /was not opened[\s\S]*A pull request can hold anyone's code/, ref);
    for (const ref of TAKEN) assert.equal(await reader(ref), '', ref);
  });
}

test('a toss address names its page, its query and the address inside it', () => {
  assert.deepEqual(inAddress('o/r@claude/x@1014b18:pages/a.html?use=u&lib=l&refs=o/s@z:lib/#top'),
    [['o/r', '1014b18', 'claude/x'], ['mehrlander/web-tools', 'u'], ['mehrlander/web-tools', 'l'], ['o/s', 'z']]);
  assert.deepEqual(inAddress('o/r:pages/toss-render.html?lib=l#gh=o/s@in:x.html').filter((v) => v[1]).map((v) => v[1]), ['l', 'in']);
  assert.deepEqual(inAddress('o/r@b:pages/viewer.html#gh=o/s@in:x.html').map((v) => v[1]), ['b'], 'only a renderer opens the address inside');
});

test('the renderer this one replaced is not opened, at any version, nor by a toss inside a toss', async () => {
  const old = 'mehrlander/web-tools@claude/old:pages/render.html?repo=someone/else&page=x.html';
  for (const addr of [old, 'mehrlander/web-tools@old:pages/toss-render.html#gh=' + encodeURIComponent(old)])
    assert.match(await shown(addr), /was not opened[\s\S]*from any account/);
});

// ── whose commit it is ───────────────────────────────────────────────────────
// A commit's id says nothing of who wrote it, and GitHub serves one from any
// copy of the repository. GitHub's answers here are made up.
const HUB = 'mehrlander/web-tools', SHA = '1014b1897601', LABEL = 'claude/x';
const pr = (head, base = HUB) => ({ head: { repo: head && { full_name: head } }, base: { repo: { full_name: base } } });
// Asks own() about SHA as a link does. answers: path => a body, a status, or an
// error; what is not named is a 404. Returns what was said and what was asked.
async function ask(answers, { token = 'the-token', named = [HUB, SHA, LABEL], also = [], store = {}, opts } = {}) {
  at();
  globalThis.window = {};
  if (token) store.ghToken = token;
  const urls = [], was = [globalThis.fetch, Object.getOwnPropertyDescriptor(globalThis, 'localStorage')];
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } } });
  globalThis.fetch = async (url, { headers }) => {
    const path = decodeURIComponent(url.split(`/repos/${named[0]}/`)[1]).replace('?per_page=1', '');
    urls.push(path + (headers.Authorization ? '' : ' (no token)'));
    const a = typeof answers === 'function' ? answers(path, headers) : answers[path];
    if (a instanceof Error) throw a;
    return typeof a === 'object' ? { ok: true, status: 200, json: async () => a } : { ok: false, status: a || 404 };
  };
  try {
    const e = await own([...also, named], opts).then(() => null, (e) => e);
    return { said: e ? e.message : '', commit: e?.commit, urls, kept: Object.keys(JSON.parse(store['wt:ownVersions'] || '{}')), store };
  } finally {
    globalThis.fetch = was[0];
    if (was[1]) Object.defineProperty(globalThis, 'localStorage', was[1]); else delete globalThis.localStorage;
  }
}
const MAIN = `compare/main...${SHA}`, PULLS = `commits/${SHA}/pulls`, LINE = `compare/${LABEL}...${SHA}`;

test('a commit runs once GitHub says it is the repository\'s own, and is not asked about again', async () => {
  for (const [why, answers] of [['on main', { [MAIN]: { ahead_by: 0 } }], ['on the branch its link names', { [LINE]: { ahead_by: 0 } }],
    ['in a pull request of ours', { [PULLS]: [pr('someone/web-tools'), pr(HUB)] }],
    ['one yes, though the other questions fail', { [MAIN]: 503, [PULLS]: [pr(HUB)], [LINE]: new Error('Load failed') }]]) {
    const first = await ask(answers);
    assert.deepEqual([first.said, first.kept], ['', [`${HUB}@${SHA}`]], why);
    const later = await ask({}, { store: first.store });
    assert.deepEqual([later.said, later.urls], ['', []], why + ', opened again');
  }
});

test('a commit named twice is asked about once, with the branch either name gave', async () => {
  const got = await ask({ [LINE]: { ahead_by: 0 } }, { also: [[HUB, SHA]] });
  assert.equal(got.said, '');
  assert.deepEqual(got.urls.sort(), [LINE, MAIN, PULLS].sort());
});

test('a commit nobody vouches for does not run, and is asked about again', async () => {
  for (const [why, answers, named] of [
    ['GitHub knows nothing of it', {}],
    ['past main and its branch', { [MAIN]: { ahead_by: 2 }, [LINE]: { ahead_by: 1 }, [PULLS]: [] }],
    ['a stranger\'s pull request', { [PULLS]: [pr('someone/web-tools')] }],
    ['one whose copy is gone', { [PULLS]: [pr(null)] }],
    ['our branch merged in a stranger\'s copy', { [PULLS]: [pr(HUB, 'someone/web-tools')] }],
    ['an answer without the count', { [MAIN]: {}, [LINE]: {} }],
    ['a commit compared with itself', (p) => (p.startsWith('compare/main') ? { ahead_by: 1 } : p.startsWith('compare/') ? { ahead_by: 0 } : []), [HUB, SHA, SHA]],
    ['or by git\'s other name for it', (p) => (p.startsWith('compare/main') ? { ahead_by: 1 } : p.startsWith('compare/') ? { ahead_by: 0 } : []), [HUB, SHA, 'v1-g' + SHA]],
  ]) {
    const got = await ask(answers, { named });
    assert.match(got.said, /commit 1014b1897601 of mehrlander\/web-tools\. It is not on main[\s\S]*Anyone may have written it/, why);
    assert.deepEqual([got.commit, got.kept], [true, []], why);
  }
});

test('where GitHub does not answer the commit does not run, and the reader is told to reload', async () => {
  for (const [answers, why] of [[() => 503, /HTTP 503/], [() => 403, /HTTP 403/], [() => new Error('Load failed'), /Load failed/]]) {
    const got = await ask(answers);
    assert.match(got.said, /could not be asked[\s\S]*Reload to ask again/);
    assert.match(got.said, why);
    assert.deepEqual([got.commit, got.kept], [true, []]);
  }
});

test('a token GitHub turns away does not lock its reader out of a public commit', async () => {
  for (const status of [401, 403]) {
    const got = await ask((path, { Authorization }) => (Authorization ? status : path === MAIN ? { ahead_by: 0 } : 404));
    assert.equal(got.said, '');
    assert.ok(got.urls.includes(MAIN + ' (no token)'));
    const hidden = await ask((path, { Authorization }) => (Authorization ? status : 404));
    assert.match(hidden.said, new RegExp('could not be asked[\\s\\S]*HTTP ' + status), 'a private repository answers nobody then, which is no answer');
  }
});

test('nothing is asked without a token to take, unless the version does harm by itself, nor about a name', async () => {
  assert.deepEqual((await ask({}, { token: '' })).urls, []);
  assert.deepEqual((await ask({}, { token: '🎟 a ticket' })).urls, []);
  const always = await ask({}, { token: '', opts: { always: true } });
  assert.match(always.said, /Anyone may have written it/);
  const real = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: false, status: 404 });
  globalThis.window = {};
  try {
    for (const page of ['pages/shortcuts.html', 'pages/shortcut-edit.html'])
      assert.match(await readers[page](SHA), /Anyone may have written it/, page + ' hands over shortcuts to install, token or not');
  } finally { globalThis.fetch = real; }
  for (const ref of TAKEN) assert.deepEqual((await ask({}, { named: [HUB, ref] })).urls, [], ref);
  for (const ref of ['ABCDEF1', 'abc1', 'a'.repeat(40), 'v1.2-3-gabcdef1']) assert.ok((await ask({}, { named: [HUB, ref] })).commit, ref);
});

test('a toss draws a commit nobody vouched for as a payload, and says why', async () => {
  const drawn = async (error, later = false) => {
    const log = [];
    const showAddress = new Function('log', 'refusal', 'later', `const OWNERS = ['o'], RAW_MEDIA = '', TOP = true, window = {}, SELECTED = {};
      const refForIn = () => '', repoContentsUrl = () => 'u', libRef = () => 'main', forcedWidth = 0, param = () => 1, topHidden = () => ['gh'];
      const read = async () => ({ ok: true }), readContents = async () => 'page', inlineRelativeDeps = async t => t, addressHtml = t => t, withLook = async t => t;
      let over = false, tossLinkFn;
      const turn = () => () => over, note = () => {}, say = (t, busy) => { if (!busy) log.push(t); };
      const showTrusted = () => log.push('trusted'), writeTop = () => log.push('trusted'), topAddressInQuery = () => {}, setSubject = () => {};
      const showEmpty = () => log.push('panel'), showHtml = () => log.push('payload'), ask = refusal;
      refusal = async () => { const e = await ask(); over = later; return e; };
      ${lift(RENDER, 'ADDR_RE', 'parse', 'PIN_RE', 'splitPin', 'showAddress')}return showAddress;`)(log, async () => error, later);
    await showAddress(`o/r@${SHA}:a.html`);
    return log;
  };
  const commit = Object.assign(new Error('Why.'), { commit: true });
  assert.deepEqual(await drawn(null), ['trusted']);
  assert.deepEqual(await drawn(commit), ['payload', 'Why. The page is shown without it.']);
  assert.deepEqual(await drawn(new Error('A name.')), ['panel']);
  for (const e of [null, commit, new Error('A name.')]) assert.deepEqual(await drawn(e, true), [], 'nothing of it covers a page asked for since');
});

// ── a deployed page installs the selection from its own address ─────────────
async function freshGhApi(search) {
  // __consoleLogs set skips the console capture, which needs a real window.
  const w = { location: { search }, __consoleLogs: [] };
  globalThis.window = w; globalThis.location = w.location;
  try {
    const mod = await import('../../lib/gh-api.js?deployed=' + encodeURIComponent(search) + '&n=' + Math.random());
    return { GH: mod.default, window: w };
  } finally { delete globalThis.location; }
}

test('a deployed page reads refs= and ?use= into window.__refs', async () => {
  const { window: w } = await freshGhApi('?refs=mehrlander/home@h-br&refs=mehrlander/web-tools@x:lib/a.js&use=u-br');
  assert.deepEqual(w.__refs, { 'mehrlander/home': 'h-br', 'mehrlander/web-tools:lib/a.js': 'x', 'mehrlander/web-tools': 'u-br' });
  assert.equal(w.__refFor('mehrlander/web-tools', 'lib/a.js'), 'x');
  assert.equal(w.__refFor('mehrlander/web-tools', 'lib/b.js'), 'u-br');
  delete globalThis.window;
});

test('a refs= entry for web-tools outranks ?use= on the same page', async () => {
  const { window: w } = await freshGhApi('?refs=mehrlander/web-tools@r-br&use=u-br');
  assert.equal(w.__refs['mehrlander/web-tools'], 'r-br');
  delete globalThis.window;
});

test('a renderer\'s stamp is left alone: nothing is re-read off the address', async () => {
  const w = { __refs: { 'o/r': 'stamped' }, __refsImplied: {}, __consoleLogs: [], location: { search: '?refs=o/r@other&use=u' } };
  w.__refFor = () => 'the renderer';
  globalThis.window = w; globalThis.location = w.location;
  await import('../../lib/gh-api.js?stamped=' + Math.random());
  delete globalThis.location; delete globalThis.window;
  assert.deepEqual(w.__refs, { 'o/r': 'stamped' });
  assert.equal(w.__refFor(), 'the renderer');
});

// ── the client: reads follow, writes do not ─────────────────────────────────
const { default: GH } = await import('../../lib/gh-api.js');
async function withSelection(refs, implied, fn) {
  const w = { __refs: refs, __refsImplied: implied || {} };
  w.__refFor = (repo, p, only) => copies.renderer(w.__refs, w.__refsImplied, repo, p, only);
  globalThis.window = w;
  try { return await fn(); } finally { delete globalThis.window; }
}
// Record the contents URL a read asks for.
function recording(conf) {
  const gh = new GH(conf);
  const urls = [];
  gh.req = async (p) => { urls.push(p); return { content: btoa('x'), sha: 's', size: 1 }; };
  return { gh, urls };
}

test('a client given no ref reads where the selection points, and writes to main', async () => {
  await withSelection({ 'o/r': 'sel-br', 'o/r:data/one.json': 'file-br' }, {}, async () => {
    const { gh, urls } = recording({ repo: 'o/r' });
    await gh.get('data/two.json');
    await gh.get('data/one.json');
    assert.deepEqual(urls, ['contents/data/two.json?ref=sel-br', 'contents/data/one.json?ref=file-br']);
    assert.equal(gh.ref, 'main', 'gh.ref, the write branch, is untouched');
    assert.equal(gh.rawUrl('data/one.json'), 'https://raw.githubusercontent.com/o/r/file-br/data/one.json');
  });
});

test('a named ref pins every read, main and the empty string included', async () => {
  await withSelection({ 'o/r': 'sel-br', 'o/r:data/one.json': 'file-br' }, {}, async () => {
    for (const [conf, want] of [[{ ref: 'main' }, 'main'], [{ ref: '' }, 'main'], [{ ref: 'x' }, 'x']]) {
      const { gh, urls } = recording({ repo: 'o/r', ...conf });
      await gh.get('data/one.json');
      assert.deepEqual(urls, ['contents/data/one.json?ref=' + want], JSON.stringify(conf));
    }
  });
});

test('assigning gh.ref pins a client the way naming it did', async () => {
  await withSelection({ 'o/r': 'sel-br' }, {}, async () => {
    const { gh, urls } = recording({ repo: 'o/r' });
    gh.ref = 'assigned';
    await gh.get('a');
    assert.deepEqual(urls, ['contents/a?ref=assigned']);
  });
});

test('a boot client (follow) takes path entries but keeps its own ref for the rest', async () => {
  await withSelection({ 'o/r': 'other-br', 'o/r:lib/x.js': 'file-br' }, {}, async () => {
    const { gh, urls } = recording({ repo: 'o/r', ref: 'boot-br', follow: true });
    await gh.get('lib/x.js'); await gh.get('lib/y.js');
    assert.deepEqual(urls, ['contents/lib/x.js?ref=file-br', 'contents/lib/y.js?ref=boot-br']);
  });
});

test('opts.ref forces one read and never reaches fetch', async () => {
  await withSelection({ 'o/r': 'sel-br' }, {}, async () => {
    const gh = new GH({ repo: 'o/r' });
    const seen = [];
    gh.req = async (p, opts) => { seen.push([p, opts]); return { content: btoa('x'), sha: 's' }; };
    await gh.get('a', { cache: 'no-store', ref: 'main' });
    assert.deepEqual(seen, [['contents/a?ref=main', { cache: 'no-store' }]]);
  });
});

test('with nothing selected, a client given no ref reads main, as before', async () => {
  await withSelection({}, {}, async () => {
    const { gh, urls } = recording({ repo: 'o/r' });
    await gh.get('a');
    assert.deepEqual(urls, ['contents/a?ref=main']);
  });
  const { gh, urls } = recording({ repo: 'o/r' });   // no window at all (Node, a worker)
  await gh.get('a');
  assert.deepEqual(urls, ['contents/a?ref=main']);
});

test('a save through a following client reads its sha at the write branch and writes there', async () => {
  await withSelection({ 'o/r': 'sel-br' }, {}, async () => {
    const gh = new GH({ repo: 'o/r' });
    const calls = [];
    let failed = false;
    gh.req = async (p, opts = {}) => {
      calls.push([p, opts.method || 'GET', opts.body ? JSON.parse(opts.body).branch : undefined]);
      if (opts.method === 'PUT' && !failed) { failed = true; throw Object.assign(new Error('conflict'), { status: 409 }); }
      if (opts.method === 'PUT') return { content: { sha: 'new' } };
      if (p.startsWith('contents/data?')) return [{ name: 'f.json', sha: 'cur' }];
      return { content: btoa('x'), sha: 'cur' };
    };
    gh.ls = async function (dir, o = {}) { return this.req(`contents/${dir}?ref=${o.ref || this.readRef(dir + '/')}`); };
    new Function('window', STORE)({ GH });
    await gh.save('data/f.json', { a: 1 }, 'm');
    const puts = calls.filter(c => c[1] === 'PUT');
    assert.ok(puts.length === 2 && puts.every(c => c[2] === 'main'), 'both PUTs name main: ' + JSON.stringify(calls));
    const shaRead = calls.find(c => c[1] === 'GET');
    assert.equal(shaRead[0], 'contents/data?ref=main', 'the recovery lists the directory at main, not the preview');
  });
});

test('a save recovering its sha reads the file at the write branch when there is no listing to use', async () => {
  await withSelection({ 'o/r': 'sel-br' }, {}, async () => {
    const run = async (path, listing) => {
      const gh = new GH({ repo: 'o/r' });
      const gets = [];
      let failed = false;
      gh.req = async (p, opts = {}) => {
        if (opts.method === 'PUT' && !failed) { failed = true; throw Object.assign(new Error('conflict'), { status: 409 }); }
        if (opts.method === 'PUT') return { content: { sha: 'new' } };
        gets.push(p);
        return { content: btoa('x'), sha: 'cur' };
      };
      gh.ls = async () => listing;
      new Function('window', STORE)({ GH });
      await gh.save(path, { a: 1 }, 'm');
      return gets.filter(p => p.startsWith('contents/' + path));
    };
    assert.deepEqual(await run('top.json', []), ['contents/top.json?ref=main'], 'a top-level file has no directory to list');
    assert.deepEqual(await run('data/f.json', [{ name: 'other.json', sha: 'x' }]), ['contents/data/f.json?ref=main'],
      'a listing that does not name the file falls back to reading it at main');
  });
});

test('a delete names the branch its sha was read at', async () => {
  const gh = new GH({ repo: 'o/r', ref: 'b' });
  const calls = [];
  gh.req = async (p, opts = {}) => { calls.push([p, opts.method || 'GET', opts.body && JSON.parse(opts.body)]); return { sha: 's' }; };
  new Function('window', STORE)({ GH });
  await gh.del('a.json');
  assert.deepEqual(calls.map(c => c.slice(0, 2)), [['contents/a.json?ref=b', 'GET'], ['contents/a.json', 'DELETE']]);
  assert.equal(calls[1][2].branch, 'b');
});

test('GH.flatTree defaults to the selection, then main', async () => {
  const seen = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (u) => { seen.push(u); return { ok: true, json: async () => ({ tree: [] }) }; };
  try {
    await withSelection({ 'o/r': 'sel-br' }, {}, () => GH.flatTree('o/r'));
    await GH.flatTree('o/r');
  } finally { globalThis.fetch = realFetch; }
  assert.deepEqual(seen.map(u => u.split('/git/trees/')[1]), ['sel-br?recursive=1', 'main?recursive=1']);
});
