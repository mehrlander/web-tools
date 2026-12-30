// bundle-defer.test.mjs: a bundle holds back the files that only register
// (lib/build.js, `defer`), and nothing on the page can tell.
//
// Two halves. node/build/registrations.mjs says which files qualify by reading
// them, so each file it passes is run here with the page taken away and what
// appears is compared with what it said. Then a built bundle is imported and
// asked for each kind of name it stood in for.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { parse } from 'acorn';
import { bundleEntries, bundleText } from '../build/bundle-text.mjs';
import { registers, heldBack, manifest } from '../build/registrations.mjs';
import { loadKit } from '../build/kit-shim.mjs';
import { repoRoot } from '../repo-root.mjs';
import { scratch } from './scratch-git.mjs';

const lib = path.join(repoRoot, 'lib');
const files = readdirSync(lib, { recursive: true }).map(f => String(f).split(path.sep).join('/')).filter(f => f.endsWith('.js')).sort();
const text = (f) => bundleText(path.join(lib, f));
const said = new Map(files.map(f => [f, registers(text(f))]));
const WT = 'mehrlander/web-tools';
const { buildKit } = loadKit(repoRoot, 'lib/build.js');

test('what a file does at load is read from the code that runs there', () => {
  const says = (src, want) => assert.deepEqual(registers(src), want, src);
  const reg = (globals, data = [], part = false) => ({ globals, data, part });
  says('(() => { const K = ["a"].map(x => x + 1); window.Kit = { K, at: () => location.href }; })();', reg(['Kit']));
  says('document.addEventListener("alpine:init", () => { const esc = window.MapUi.esc; Alpine.data("one", () => ({ esc })); });', reg([], ['one']));
  says('const go = () => { Alpine.data("two", () => ({})); };\nif (window.Alpine?.data) go(); else document.addEventListener("alpine:init", go);\n(window.__mapParts = window.__mapParts || {}).two = true;', reg([], ['two'], true));
  says('(() => { if (window.Kit) return; window.Kit = {}; })();', reg(['Kit']));
  for (const [src, why] of [
    ['const at = location.search; window.Kit = { at };', /reads location/],
    ['const q = (() => new URLSearchParams(location.search))(); window.Kit = { q };', /URLSearchParams/],
    ['const read = () => localStorage.x; const x = read(); window.Kit = { x };', /reads localStorage/],
    ['window.Kit = {}; setInterval(() => {}, 1);', /setInterval/],
    ['window.Kit = {}; document.addEventListener("click", () => {});', /document/],
    ['window.Kit = {}; window.Other.list.push(1);', /window\.Other\.list\.push/],
    ['window.Kit = {}; window.Other.x = 1;', /changes window\.Other\.x/],
    ['window.Kit = {}; gh.load("kits/x.js");', /gh\.load/],
    ['document.addEventListener("alpine:init", () => { Alpine.data("a", () => ({})); Alpine.store("s", {}); });', /Alpine\.store/],
    ['(() => { if (window.Other) return; window.Kit = {}; })();', /returns where window\.Other/],
    ['window.Kit = window.Kit || {};\nif (window.x) window.y = 1;', /if statement|window\.x/],
  ]) assert.match(registers(src).why || 'it passed', why, src);
});

// The page a file may not touch, and the names it may set.
function runAlone(file) {
  const set = new Set(), data = new Set(), inits = [];
  const kits = new Map([...said].flatMap(([f, r]) => (r.globals || []).map(g => [g, f])));
  const refuse = (name) => { throw new Error(file + ' reached ' + name + ' at load'); };
  const box = { __proto__: null };
  const wall = (name, allow = {}) => new Proxy(allow, { get: (t, k) => (k in t ? t[k] : refuse(name + '.' + String(k))), set: (t, k) => refuse(name + '.' + String(k)) });
  for (const name of ['location', 'localStorage', 'sessionStorage', 'navigator', 'history', 'performance', 'console', 'Date', 'setTimeout', 'setInterval', 'fetch', 'gh', 'matchMedia', 'requestAnimationFrame'])
    Object.defineProperty(box, name, { configurable: true, get: () => refuse(name) });
  box.document = wall('document', { addEventListener: (type, fn) => (type === 'alpine:init' ? inits.push(fn) : refuse('document.addEventListener ' + type)) });
  const inner = {};
  let up = false;
  const alone = vm.createContext(box);
  alone.window = new Proxy(inner, {
    get: (t, k) => {
      if (typeof k !== 'string' || k in t) return t[k];
      if (k === 'Alpine') return up ? alone.Alpine : undefined;
      if (/^__\w+Parts$/.test(k)) return undefined;
      // Another kit the file leans on while it registers: run it first, as its getter would.
      if (kits.has(k) && kits.get(k) !== file) { vm.runInContext('(function (gh) {' + text(kits.get(k)) + '\n})', alone)(); return t[k]; }
      return undefined;
    },
    set: (t, k, v) => { t[k] = v; set.add(k); return true; },
  });
  alone.Alpine = wall('Alpine', { data: (name) => data.add(name) });
  vm.runInContext('(function (gh) {' + text(file) + '\n})', alone, { filename: file })();
  up = true;
  inits.forEach(fn => fn());
  return { set: [...set], data: [...data] };
}

test('each file it passes runs with the page taken away, and registers what it said', () => {
  const passed = files.filter(f => !said.get(f).why);
  assert.ok(passed.length > 200, passed.length + ' files qualify');
  for (const f of passed) {
    const { globals, data, part } = said.get(f), got = runAlone(f);
    for (const g of globals) assert.ok(got.set.includes(g), `${f} did not set window.${g}`);
    assert.deepEqual(got.data.sort(), data, `${f}: the components it registers`);
    const own = got.set.filter(g => !globals.includes(g) && !/^__\w+Parts$/.test(g));
    for (const g of own) assert.ok([...said].some(([h, r]) => h !== f && r.globals?.includes(g)), `${f} also set window.${g}`);
    assert.equal(part, got.set.some(g => /^__\w+Parts$/.test(g)), f + ' and its host marker');
  }
  const two = registers('document.addEventListener("alpine:init", () => { Alpine.data("two", () => ({})); Alpine.data("one", () => ({})); });');
  assert.deepEqual(two.data, ['one', 'two'], 'a file with two components declares both');
});

test('the app holds back every file it loads at start that only registers, and says so in its bundle', () => {
  const app = readFileSync(path.join(repoRoot, 'dist/app.js'), 'utf8');
  const rows = [...app.slice(app.indexOf('const __DEFER = {'), app.indexOf('let __alpineUp')).matchAll(/^  "lib\/([^"]+)": (\[.*\]),$/gm)];
  assert.ok(rows.length > 60, rows.length + ' files held back');
  for (const [, f, held] of rows) assert.deepEqual(JSON.parse(held), [said.get(f).globals, said.get(f).data], f);
  const boots = [...app.matchAll(/window\.gh\.load\("([^"]+)"\)/g)].map(m => m[1]);
  assert.ok(boots.length > 20, boots.length + ' files booted');
  const due = heldBack([...new Set([...manifest(text('gh-boot.js')), ...boots])], said);
  assert.deepEqual(Object.keys(due).filter(f => !rows.some(r => 'lib/' + r[1] === f)), []);
  assert.ok(!/window\.gh\.load\("alpineComponents\/floor-prompts\.js"\)/.test(app), 'a part its host loads is not booted');
});

// Alpine's own files run as soon as the page's script waits for anything but a microtask,
// and app() with them. A kit that came after such a wait would be missing as the first view
// is drawn.
test('the app waits for nothing between its bundle and the last kit it loads', () => {
  const block = /<script type="module">([^]*?)<\/script>/.exec(readFileSync(path.join(repoRoot, 'app/index.html'), 'utf8'))[1];
  const { body } = parse(block, { ecmaVersion: 'latest', sourceType: 'module' }), from = body.findIndex(n => n.type === 'TryStatement') + 1;
  const waits = body.slice(from).filter(n => n.type === 'ExpressionStatement' && n.expression.type === 'AwaitExpression').map(n => block.slice(n.start, n.end));
  const paths = waits.map(w => /^await gh\.load\('([\w./-]+)'\);$/.exec(w)?.[1]);
  assert.deepEqual(waits.filter((w, i) => !paths[i]), [], 'only loads are waited for');
  assert.ok(from > 0 && paths.length > 40, paths.length + ' loads');
  assert.equal(paths[0], 'kits/search-groups.js', 'which app() reads the address by');
  const app = readFileSync(path.join(repoRoot, 'dist/app.js'), 'utf8');
  // own way: which files the built bundle carries
  assert.deepEqual(paths.filter(f => !app.includes('  "lib/' + f + '": ')), [], 'each is in the bundle, so none goes to the network');
  // own way: the page's boot block runs only in a browser, and the wait it may not hold is one of its lines
  for (const n of body.slice(from)) if (n.type !== 'ExpressionStatement') assert.doesNotMatch(block.slice(n.start, n.end), /\bawait\b/);
});

// ── A built bundle, imported ────────────────────────────────────────────────

const FILES = {
  'kits/tally.js': '(() => { window.__ran.push("tally"); window.Tally = { n: 1 }; })();',
  'alpineComponents/card.js': 'document.addEventListener("alpine:init", () => { window.__ran.push("card"); Alpine.data("card", function (n) { return { n, me: this }; }); });',
  'alpineComponents/early.js': 'window.__ran.push("early"); window.Early = { up: 1 }; document.addEventListener("alpine:init", () => { Alpine.data("early", () => ({ early: true })); });',
};
const DEFER = { 'lib/kits/tally.js': [['Tally'], []], 'lib/alpineComponents/card.js': [[], ['card']], 'lib/alpineComponents/early.js': [['Early'], ['early']] };

// `later` puts those files in the build's second file; `dir`, where the two are
// written side by side, as GitHub Pages serves them.
async function page({ later, dir } = {}) {
  const heard = [];
  class Doc { addEventListener(type, fn, o) { heard.push({ type, fn, o }); } }
  const datas = {};
  globalThis.window = globalThis;
  globalThis.document = new Doc();
  globalThis.__ran = [];
  globalThis.__consoleLogs = [];
  const own = (keep) => Object.fromEntries(Object.entries(FILES).filter(([k]) => keep(k)).map(([k, v]) => ['lib/' + k, v])), isLater = (k) => !!later?.includes(k);
  const second = own(isLater), built = buildKit.emit({ ghApiSrc: readFileSync(path.join(lib, 'gh-api.js'), 'utf8'), repo: WT, defaultRef: 'main', bare: true, defer: DEFER,
    cache: { 'lib/gh-boot.js': '', ...own((k) => !isLater(k)) }, ...(later && { later: { file: 'b-later.mjs', paths: Object.keys(second) } }) });
  globalThis.location = { search: '' };
  if (dir) { writeFileSync(path.join(dir, 'b.mjs'), built); writeFileSync(path.join(dir, 'b-later.mjs'), buildKit.emitLater({ cache: second })); }
  const { default: GH } = await import(dir ? pathToFileURL(path.join(dir, 'b.mjs')).href : 'data:text/javascript;base64,' + Buffer.from(built + '\n//' + Math.random()).toString('base64'));
  const gh = new GH({ repo: WT, loadBase: 'lib/' });
  return {
    GH, gh, datas, second, ran: () => globalThis.__ran,
    startAlpine() {
      globalThis.Alpine = { data: (n, f) => { datas[n] = f; } };
      for (const h of heard.splice(0)) if (h.type === 'alpine:init') h.fn({ type: h.type });
    },
    close() { for (const k of ['window', 'document', 'location', '__ran', '__consoleLogs', 'Alpine', 'Tally', 'Early', 'GH', 'gh', '__bundleRef', '__builtOffline']) delete globalThis[k]; },
  };
}

test('a held file runs at the first use of a name it sets, once', async () => {
  const p = await page();
  try {
    await p.gh.load('kits/tally.js');
    assert.deepEqual(p.ran(), [], 'loading it ran nothing');
    assert.ok('Tally' in window, 'and the name is there');
    assert.equal(window.Tally.n, 1);
    assert.equal(Tally.n, 1, 'bare, too');
    window.Tally.n = 2;
    assert.equal(window.Tally.n, 2, 'a plain property from then on');
    assert.deepEqual(p.ran(), ['tally']);
  } finally { p.close(); }
});

test('a run of loads from the bundle is in before any other task runs', async () => {
  const p = await page();
  try {
    let other = false;
    setImmediate(() => { other = true; });
    for (const f of Object.keys(FILES)) await p.gh.load(f);
    assert.equal(other, false, 'the loads waited for microtasks alone');
    assert.ok('Tally' in window && window.Early.up);
  } finally { p.close(); }
});

test('a held name that is written first keeps what was written', async () => {
  const p = await page();
  try {
    await p.gh.load('kits/tally.js');
    window.Tally = 'mine';
    assert.equal(window.Tally, 'mine');
    assert.deepEqual(p.ran(), ['tally'], 'the file ran first, as it would have at load');
  } finally { p.close(); }
});

test('a held component runs its file when an element asks for it', async () => {
  const p = await page();
  try {
    await p.gh.load('alpineComponents/card.js');
    p.startAlpine();
    assert.deepEqual(p.ran(), []);
    const stood = p.datas.card, magics = { $el: 1 };
    const got = stood.call(magics, 7);
    assert.equal(got.n, 7);
    assert.equal(got.me, magics, 'called with the element\'s magics');
    assert.notEqual(p.datas.card, stood, 'the real one is registered');
    stood.call(magics, 8);
    assert.deepEqual(p.ran(), ['card'], 'a second element runs nothing again');
    assert.ok(!Object.hasOwn(document, 'addEventListener'), 'the page listens as before');
  } finally { p.close(); }
});

test('a file run before Alpine starts registers for itself', async () => {
  const p = await page();
  try {
    await p.gh.load('alpineComponents/early.js');
    assert.equal(window.Early.up, 1);
    p.startAlpine();
    assert.deepEqual(p.datas.early(), { early: true });
    assert.deepEqual(p.ran(), ['early']);
  } finally { p.close(); }
});

test('a file loaded after Alpine has started is held back and registered too', async () => {
  const p = await page();
  try {
    p.startAlpine();
    await p.gh.load('alpineComponents/card.js');
    assert.equal(p.datas.card.call({}, 3).n, 3);
  } finally { p.close(); }
});

test('another ref\'s copy of a file is run as it always was', async () => {
  const p = await page();
  try {
    p.gh.get = async () => ({ text: 'window.__ran.push("theirs");' });
    await p.gh.load('kits/tally.js');
    assert.deepEqual(p.ran(), ['theirs'], 'only the build\'s own text was read ahead of time');
  } finally { p.close(); }
});

test('the manifest and the table are read off gh-boot.js and the answers', () => {
  const boot = manifest(text('gh-boot.js'));
  assert.ok(boot.includes('gh-auth.js') && boot.includes('kits/source-peek.js'), boot.join(' '));
  const table = heldBack(['gh-auth.js', 'kits/source-peek.js'], said);
  assert.deepEqual(table, { 'lib/kits/source-peek.js': [['SourcePeek'], []] }, 'gh-auth.js patches the loader, so it runs');
});

// ── A build in two files ────────────────────────────────────────────────────

test('a file of the second half brings the whole of it, once, and the first half waits for none', async () => {
  const dir = scratch('two-'), p = await page({ later: ['kits/tally.js', 'alpineComponents/card.js'], dir }), { GH } = p, asked = [];
  GH.prototype._send = async (url) => { asked.push(url); throw new Error('no network'); };
  try {
    let other = false;
    setImmediate(() => { other = true; });
    await p.gh.load('alpineComponents/early.js');
    assert.equal(other, false, 'a file the first half carries waits for microtasks alone');
    await Promise.all([p.gh.load('kits/tally.js'), p.gh.load('alpineComponents/card.js')]);
    assert.equal(window.Tally.n, 1);
    p.startAlpine();
    assert.equal(p.datas.card.call({}, 3).n, 3);
    assert.equal(await GH.rest(), undefined, 'and asking for it ahead of time is no second read');
    assert.deepEqual(asked, [], 'GitHub was asked for no file');
  } finally { p.close(); }
});

test('a second half that does not come leaves each file to GitHub, says so, and is asked for again', async () => {
  const dir = scratch('two-'), p = await page({ later: ['kits/tally.js', 'alpineComponents/card.js'], dir }), { GH } = p, noted = [], got = [];
  window.__note = (e, about) => noted.push(about.why);
  GH.prototype.bytes = async function (path) { got.push(path); return { bytes: new TextEncoder().encode(FILES[path.slice(4)]) }; };
  rmSync(path.join(dir, 'b-later.mjs'));
  try {
    await p.gh.load('kits/tally.js');
    assert.equal(window.Tally.n, 1);
    assert.deepEqual([got, noted.length], [['lib/kits/tally.js'], 1]);
    assert.match(noted[0], /second file of this page's code did not come/);
  } finally { delete window.__note; p.close(); }
});

test('a build run from an address with no neighbour asks GitHub for the second half at its own ref', async () => {
  const was = { fetch: globalThis.fetch, Blob: globalThis.Blob, make: URL.createObjectURL, drop: URL.revokeObjectURL }, asked = [];
  const p = await page({ later: ['kits/tally.js'] });
  globalThis.fetch = async (url) => { asked.push(url); return new Response(buildKit.emitLater({ cache: p.second })); };
  globalThis.Blob = class { constructor(parts) { this.text = parts.join(''); } };
  URL.createObjectURL = (b) => 'data:text/javascript;base64,' + Buffer.from(b.text).toString('base64');
  URL.revokeObjectURL = () => {};
  try {
    await p.gh.load('kits/tally.js');
    assert.equal(window.Tally.n, 1);
    assert.deepEqual(asked, [`https://raw.githubusercontent.com/${WT}/main/dist/b-later.mjs`]);
  } finally { Object.assign(globalThis, { fetch: was.fetch, Blob: was.Blob }); Object.assign(URL, { createObjectURL: was.make, revokeObjectURL: was.drop }); p.close(); }
});

test('the app\'s two files hold every file it reaches, each in one of them, and all it starts with in the first', () => {
  const [app, more] = ['dist/app.js', 'dist/app-later.js'].map((f) => bundleEntries(readFileSync(path.join(repoRoot, f), 'utf8')).map((e) => e.path));
  // own way: which files the built bundle names, holds and starts, read off the build
  assert.deepEqual(app.filter((f) => more.includes(f)), []);
  const text = readFileSync(path.join(repoRoot, 'dist/app.js'), 'utf8');
  const named = [...text.slice(text.indexOf('const __LATER = new Set(['), text.indexOf('let __rest = null;')).matchAll(/^  "([^"]+)",$/gm)].map((m) => m[1]);
  assert.deepEqual(named, more, 'the first names what the second holds');
  const boots = [...text.matchAll(/window\.gh\.load\("([^"]+)"\)/g)].map((m) => 'lib/' + m[1]);
  // own way: which files the built bundle names, holds and starts, read off the build
  assert.deepEqual([...boots, ...manifest(readFileSync(path.join(lib, 'gh-boot.js'), 'utf8')).map((f) => 'lib/' + f)].filter((f) => more.includes(f)), []);
});
