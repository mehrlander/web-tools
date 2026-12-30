// The render scripts run whole, against a pretend browser and network
// (fixtures/fake-render.mjs): what each says and exits with when it made
// nothing, and that such a run leaves the last good result alone. Each runs
// from a scratch folder standing for the checkout, so no report here is touched.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, symlinkSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { repoRoot } from '../repo-root.mjs';
import { put, scratch, scratchRepo } from './scratch-git.mjs';

const FAKE = pathToFileURL(path.join(repoRoot, 'node/test/fixtures/fake-render.mjs')).href;

// A stand-in for the checkout at `at`: this one's own folders linked in, with
// node/render copied and `files` written over. A folder `files` names holds only them.
function checkout(files = {}, at = path.join(scratch('render-'), 'web-tools')) {
  mkdirSync(path.join(at, 'node'), { recursive: true });
  const given = (rel) => Object.keys(files).some(f => f.startsWith(rel + '/'));
  const link = (rel) => {
    const from = path.join(repoRoot, rel), to = path.join(at, rel);
    if (existsSync(to) || given(rel)) return;
    if (statSync(from).isDirectory()) symlinkSync(from, to, 'junction'); else copyFileSync(from, to);
  };
  for (const n of ['app', 'data', 'dist', 'docs', 'lib', 'pages', 'skills', 'node_modules', 'package.json', 'node/build', 'node/test', 'node/repo-root.mjs', 'node/workspace-paths.mjs']) link(n);
  mkdirSync(path.join(at, 'node/render/boot'), { recursive: true });
  for (const dir of ['node/render', 'node/render/boot']) for (const e of readdirSync(path.join(repoRoot, dir), { withFileTypes: true }))
    if (e.isFile()) copyFileSync(path.join(repoRoot, dir, e.name), path.join(at, dir, e.name));
  return put(at, files);
}

// Run node/render/<script> of the checkout at `at`: { status, out, err, asked }.
function run(at, script, args = [], { fake = {}, env = {} } = {}) {
  const log = path.join(scratch('asked-'), 'log');
  const base = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(SHOT_|LIVE_|HTTPS?_PROXY|GH_|GITHUB_)/i.test(k)));
  const child = spawn(process.execPath, ['--preserve-symlinks', '--preserve-symlinks-main', '--import', FAKE, path.join(at, 'node/render', script), ...args],
    { cwd: at, env: { ...base, FAKE_RENDER: JSON.stringify({ ...fake, log }), ...env } });
  let out = '', err = '';
  child.stdout.on('data', d => { out += d; }); child.stderr.on('data', d => { err += d; });
  return new Promise(done => child.on('close', status => done({ status, out, err,
    asked: existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').map(l => JSON.parse(l)) : [] })));
}
const PAGE = 'pages/x.html';
const page = () => checkout({ [PAGE]: '<!doctype html><title>x</title>' });

test('screenshot.mjs says it wrote a picture only when it made one, and fails otherwise', async () => {
  const at = page(), png = path.join(at, 'x.png');
  let r = await run(at, 'screenshot.mjs', [PAGE, '--out', png]);
  assert.equal(r.status, 0, r.err);
  assert.match(r.out, /^wrote: x\.png$/m);
  put(at, { 'x.png': 'the earlier one' });
  r = await run(at, 'screenshot.mjs', [PAGE, '--out', png, '--clip', '#none']);
  assert.equal(r.status, 1);
  assert.match(r.out, /^clip: none$/m); assert.match(r.out, /^png: none$/m);
  assert.doesNotMatch(r.out, /wrote: x\.png/);
  assert.match(r.err, /nothing visible matches #none; x\.png is from an earlier run/);
  assert.equal(readFileSync(png, 'utf8'), 'the earlier one');
  r = await run(at, 'screenshot.mjs', [PAGE, '--out', png, '--script', 'not-there.mjs']);
  assert.equal(r.status, 1);
  assert.doesNotMatch(r.out, /wrote: x\.png/);
  r = await run(at, 'screenshot.mjs', [PAGE, '--out', png, '--clip', '#one'], { fake: { matches: 1 } });
  assert.equal(r.status, 0, r.err);
  assert.match(r.out, /^wrote: x\.png$/m);
});

test('screenshot.mjs refuses an option it does not know', async () => {
  const r = await run(page(), 'screenshot.mjs', [PAGE, '--widht', '390']);
  assert.equal(r.status, 2);
  assert.match(r.err, /no option --widht/);
});

const API = 'https://api.github.com/', query = (q) => JSON.stringify({ query: q });
test('with SHOT_LIVE_API=1 a screenshot sends no write, a query still goes, and its server stays in the checkout', async () => {
  const at = page(), requests = [
    { url: API + 'repos/mehrlander/home/issues', method: 'POST', body: '{}' }, { url: API + 'repos/mehrlander/web-tools/git/refs', method: 'POST', body: '{}' },
    { url: API + 'graphql', method: 'POST', body: query('# n\nmutation{a}') }, { url: 'https://uploads.github.com/x', method: 'POST', body: 'x' },
    { url: API + 'graphql', method: 'POST', body: query('query{a}') }, { url: '<origin>/..%2f' + path.basename(at) + '-private/a.txt' }];
  const r = await run(at, 'screenshot.mjs', [PAGE, '--out', path.join(at, 'x.png')], { fake: { requests }, env: { SHOT_LIVE_API: '1' } });
  assert.equal(r.status, 0, r.err);
  assert.deepEqual(r.asked.filter(a => a.did === 'left').map(a => a.url), [API + 'graphql']);
  assert.equal(r.asked.filter(a => a.method === 'POST' && a.did === 'fulfill').length, 4);
  assert.equal(r.asked.find(a => a.url.includes('..%2f')).status, 403);
  assert.match(r.out, /write refused POST \/repos\/mehrlander\/home\/issues/);
});

test('hover-latency.mjs refuses a save, and stops when the list it seeds is not drawn', async () => {
  const requests = [{ url: API + 'repos/mehrlander/web-tools/contents/README.md', method: 'PUT', body: '{}' }];
  for (const [drew, says] of [[2, /drew 2 rows of the 3 seeded/], ['no fab', /no launcher/]]) {
    const r = await run(page(), 'hover-latency.mjs', ['--page', PAGE, '--seed', '3', '--bare'], { fake: { requests, evaluate: [drew] } });
    assert.equal(r.status, 1);
    assert.match(r.err, says);
    assert.equal(r.asked.find(a => a.method === 'PUT').status, 409);
  }
});

const TABLE = 'data/net-wait/latency.json', STORE = 'logs/traffic-store/a.json';
const traffic = (status, n) => ({ from: '2026-01-01', to: '2026-01-02', cols: ['addr', 'method', 'status', 'ms', 'in', 'flags'],
  addrs: ['gh:o/r:contents/a.md'], rows: Array.from({ length: n }, () => [0, 0, status, 120, 10, 0]) });
test('net-wait-calibrate.mjs replaces the table only from usable calls, and finds the store in either layout', async () => {
  const top = scratch('lay-'), at = checkout({ [TABLE]: '{"kept":true}\n', '.git': 'x' }, path.join(top, 'web-tools/main'));
  const store = path.join(top, 'web-tools-private/main'), table = () => readFileSync(path.join(at, TABLE), 'utf8');
  put(store, { '.git': 'x' });
  const fails = async (doc, args, says) => {
    if (doc) put(store, { [STORE]: doc });
    const r = await run(at, 'net-wait-calibrate.mjs', args);
    assert.notEqual(r.status, 0, String(says)); assert.match(r.err, says); assert.equal(table(), '{"kept":true}\n');
  };
  await fails(null, [], /no traffic-store file in .*web-tools-private.main/);
  await fails(traffic(0, 1), [], /0 usable calls in 1 file\(s\).*The table is unchanged/);
  await fails(traffic(200, 0), [], /0 usable calls/);
  await fails(traffic(200, 2), [], /2 usable calls .* no endpoint with 5 of them/);
  await fails(traffic(200, 6), ['--min', 'abc'], /--min takes a number/);
  const r = await run(at, 'net-wait-calibrate.mjs');
  assert.equal(r.status, 0, r.err);
  assert.deepEqual(JSON.parse(table()).endpoints, { 'GET contents': 120 });
});

test('net-wait-sweep.mjs names in its report the pages that failed as they loaded, and refuses a number that is none', async () => {
  const at = page();
  for (const args of [['--jobs', 'two'], ['--jobs', '0'], ['--settle', 'x']]) {
    const r = await run(at, 'net-wait-sweep.mjs', [PAGE, ...args]);
    assert.equal(r.status, 2, args.join(' ')); assert.match(r.err, new RegExp(args[0] + ' takes a number'));
  }
  const r = await run(at, 'net-wait-sweep.mjs', [PAGE, '--settle', '1'], { fake: { errors: ['gh is not defined'], speed: 10 } });
  assert.equal(r.status, 0, r.err);
  assert.match(readFileSync(path.join(at, 'node/.preview/net-wait/report.md'), 'utf8'), /Pages that failed as they loaded[^]*- `pages\/x\.html`: gh is not defined/);
});

test('a page that is not there is reported as one, not timed: boot-timing, netlog and hops', async () => {
  const row = 'id,address,provenance,redirect,expect_loads,expect_final,note\ngone,pages/none.html,x,none,1,pages/none.html,\n';
  const at = checkout({ [PAGE]: 'x', 'docs/hop-addresses.csv': row }), fake = { speed: 10 };
  let r = await run(at, 'boot-timing.mjs', ['pages/none.html?x=1', '--runs', '1'], { fake });
  assert.match(r.out, /`pages\/none\.html\?x=1` \| +\| failed: the page answered 404/);
  r = await run(at, 'netlog.mjs', ['pages/none.html'], { fake });
  assert.notEqual(r.status, 0);
  assert.match(r.err, /the page answered 404/);
  r = await run(at, 'hops.mjs', ['--strict', '--quiet', '1', '--max', '1000'], { fake });
  assert.equal(r.status, 1, r.out + r.err);
  assert.match(r.out, /FLAG: error: the page answered 404/);
  r = await run(at, 'hops.mjs', ['--only', 'gone,nope']);
  assert.equal(r.status, 2);
  assert.match(r.err, /no row nope in/);
  r = await run(at, 'boot-timing.mjs', [PAGE, '--runs', 'abc']);
  assert.equal(r.status, 2);
});

test('page-measures.mjs stops a shot that hangs and reports the page', { timeout: 60000 }, async () => {
  const at = checkout({ [PAGE]: 'x', 'node/render/screenshot.mjs': 'setInterval(() => {}, 1000);' });
  const r = await run(at, 'page-measures.mjs', [PAGE, '--boot-runs', '0', '--limit', '1']);
  assert.equal(r.status, 0, r.err);
  assert.match(readFileSync(path.join(at, 'node/.preview/page-measures/report.md'), 'utf8'), /`pages\/x\.html` \| failed \(exit SIGKILL\):.*stopped after 1 s/);
  assert.equal((await run(at, 'page-measures.mjs', [PAGE, '--jobs', 'two'])).status, 2);
});

test('floor-timing.mjs gives the middle of two openings as their mean', async () => {
  const shown = (panel) => ({ panel, content: null, settled: 10, longest: 0, added: 0, atContent: null });
  const r = await run(page(), 'floor-timing.mjs', ['--tabs', 'new', '--runs', '2', '--json'], { fake: { evaluate: [shown(100)], speed: 20 } });
  assert.equal(r.status, 0, r.err);
  assert.equal(JSON.parse(r.out.slice(0, r.out.lastIndexOf('}') + 1)).tabs[0].panel, 100);
  const { mid } = { mid: /const mid = .*/.exec(readFileSync(path.join(repoRoot, 'node/render/floor-timing.mjs'), 'utf8'))[0] };
  const { median } = await import('../render/boot-stats.mjs');
  assert.equal(new Function('median', mid + ' return mid;')(median)([100, 300]), 200);
});

test('the two comparing scripts fail when they compared nothing, and read all a record holds', async () => {
  const rec = { at: 'map:a', float: '', text: 't', html: 'h', state: {}, reads: [], clicks: [] };
  const pair = (a, b) => { const dir = scratch('pair-'); put(dir, { 'a/x.json': a, 'b/x.json': b }); return ['--compare', path.join(dir, 'a'), path.join(dir, 'b')]; };
  const at = page(), empty = scratch('none-');
  for (const script of ['map-tabs.mjs', 'fab-surfaces.mjs']) {
    assert.equal((await run(at, script, ['--compare', empty, empty])).status, 2, script);
    assert.equal((await run(at, script, pair(rec, rec))).status, 0, script);
    const r = await run(at, script, pair(rec, { ...rec, at: 'map:b' }));
    assert.equal(r.status, 1, script); assert.match(r.out, /x: address/);
  }
  assert.match((await run(at, 'map-tabs.mjs', pair(rec, { ...rec, float: 'other' }))).out, /x: open box/);
  const failed = { surface: 'x', failed: 'T', text: 'failed: T', reads: [], clicks: [] }, r = await run(at, 'fab-surfaces.mjs', pair(failed, failed));
  assert.equal(r.status, 1);
  assert.match(r.out, /0 surfaces compared, 0 alike, 0 differ, 1 failed in both runs and not compared: x/);
});

test('fab-surfaces.mjs and route-audit.mjs refuse a name they do not know', async () => {
  const at = page();
  let r = await run(at, 'fab-surfaces.mjs', ['--out', path.join(at, 'o'), '--only', 'closed,nope']);
  assert.equal(r.status, 2); assert.match(r.err, /no surface nope/);
  r = await run(at, 'route-audit.mjs', ['--routes', 'map,nope', '--live', 'off']);
  assert.equal(r.status, 2); assert.match(r.err, /no route nope/);
});

test('a second route audit in a day leaves the first one\'s file', async () => {
  const at = page(), dir = 'node/.preview/route-audit', day = `${dir}/${new Date().toISOString().slice(0, 10)}.json`;
  put(at, { [day]: 'the morning\'s' });
  const r = await run(at, 'route-audit.mjs', ['--routes', 'map', '--widths', 'desktop', '--live', 'off'], { fake: { speed: 50 } });
  assert.equal(r.status, 0, r.err);
  assert.equal(readFileSync(path.join(at, day), 'utf8'), 'the morning\'s');
  assert.equal(readdirSync(path.join(at, dir)).length, 2);
});

const BLOB = API + 'repos/o/private/git/blobs/' + 'a'.repeat(40);
const under = (dir) => existsSync(dir) ? readdirSync(dir, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).map(e => path.join(e.parentPath, e.name)) : [];
test('capture.mjs keeps private file bodies outside the checkout, whole, and refuses a folder git would add', async () => {
  const repo = scratchRepo({ files: { '.gitignore': 'node/.preview/\nkept/\nnode_modules\n' } }), at = checkout({}, repo.dir), home = scratch('home-');
  const env = { HOME: home, USERPROFILE: home, PASSES: 'cold' }, fake = { requests: [{ url: BLOB }], speed: 10 };
  const args = ['boot/capture.mjs', ['x', 'http://127.0.0.1:9/', 'desktop', '1'], { fake, env }];
  for (const [BLOB_CACHE, status] of [['blobcache', 2], [path.join(repo.dir, 'deep/er'), 2], ['kept', 0], [undefined, 0]]) {
    const r = await run(at, args[0], args[1], { fake: { ...fake, requests: [{ url: BLOB }] }, env: BLOB_CACHE ? { ...env, BLOB_CACHE } : env });
    assert.equal(r.status, status, r.err);
    if (status) { assert.match(r.err, /git would add the private files/); assert.equal(r.asked.length, 0); }
    else assert.match(r.asked.find(a => a.url === BLOB).body, /^private words/);
  }
  const held = under(path.join(home, '.cache'));
  assert.equal(held.length, 1);
  assert.match(readFileSync(held[0], 'utf8'), /^\{"headers":.*\n private words|^\{"headers":.*\nprivate words/);
  for (const f of under(path.join(at, 'node/.preview')).concat(under(path.join(at, 'blobcache')))) assert.doesNotMatch(readFileSync(f, 'utf8'), /private words/, f);
  assert.equal(JSON.parse(readFileSync(path.join(at, 'node/.preview/boot/x-desktop/cold/run.json'), 'utf8')).capped, true);
});

test('capture.mjs: an answer to the first pass does not make the second look quiet', async () => {
  const repo = scratchRepo({ files: { '.gitignore': 'node/.preview/\n' } }), at = checkout({}, repo.dir), home = scratch('home-');
  // Each load's read is answered after 12 s, and a pass waits 8 s at most.
  await run(at, 'boot/capture.mjs', ['x', 'http://127.0.0.1:9/', 'desktop', '8'], { fake: { requests: [{ url: API + 'repos/o/r/pulls', after: 12000 }], speed: 10 }, env: { HOME: home, USERPROFILE: home } });
  const warm = JSON.parse(readFileSync(path.join(at, 'node/.preview/boot/x-desktop/warm/run.json'), 'utf8'));
  assert.equal(warm.capped, true, `the second pass was called quiet at ${warm.settled} ms with a read still out`);
});

// Pillow, as far as the three readings use it: a frame is a file holding "r,g,b".
const PIL = `
import types
class Pic:
    width, height = 100, 100
    def __init__(self, c): self.c = c
    def convert(self, mode): return self
    def resize(self, size): return self
    def paste(self, *a): pass
    def save(self, out): open(out, 'w').write('sheet')
class Stat:
    def __init__(self, p): self.mean, self.stddev = p.c, [9]
class Draw:
    def __init__(self, p): pass
    def text(self, *a, **k): pass
    rectangle = text
Image = types.SimpleNamespace(open=lambda p: Pic([float(x) for x in open(p).read().split(',')]), new=lambda *a: Pic([0, 0, 0]))
ImageChops = types.SimpleNamespace(difference=lambda a, b: Pic([abs(x - y) for x, y in zip(a.c, b.c)]))
ImageStat = types.SimpleNamespace(Stat=Stat)
ImageDraw = types.SimpleNamespace(Draw=Draw)
`;
test('the readings of a capture: every repeated read counted, a cut-off view said, blue seen, a run with no frame passed over', async () => {
  const { spawnSync } = await import('node:child_process'), dir = scratch('frames-');
  const blob = (n) => `${API}repos/mehrlander/web-tools/git/blobs/${String(n).repeat(40)}`;
  const doc = (more) => ({ view: 'v', settled: 20010, frames: [], logs: [], reqs: [], ...more });
  put(dir, { 'PIL/__init__.py': PIL,
    'pass/views/v/run.json': doc({ capped: true, reqs: [1, 2, 3].flatMap(n => [blob(n), blob(n)]).map((url, i) => ({ url, start: i, end: i })) }),
    'pass/views/w/run.json': doc({ view: 'w', settled: 39001 }), 'empty/run.json': doc(),
    'blue/run.json': doc({ frames: [{ t: 0, name: 'a' }, { t: 5, name: 'b' }] }), 'blue/frames/a': '0,0,0', 'blue/frames/b': '0,0,200' });
  const py = (script, ...args) => spawnSync(process.env.PYTHON || 'python3', [path.join(repoRoot, 'node/render/boot', script), ...args], { cwd: dir, encoding: 'utf8', env: { ...process.env, PYTHONPATH: dir, PYTHONDONTWRITEBYTECODE: '1' } });
  let r = py('views.py', 'pass', '--json', 'out.json');
  assert.equal(r.status, 0, r.stderr);
  const [v, w] = ['v', 'w'].map(k => JSON.parse(readFileSync(path.join(dir, 'out.json'), 'utf8')).find(x => x.view === k));
  assert.deepEqual([v.dup_reads, Object.values(v.dups), v.capped], [3, [6], true]);
  assert.equal(w.capped, true, 'a run recorded before the field existed is judged by its time');
  r = py('milestones.py', 'empty', 'blue');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^empty no frames\nblue \{"first_paint": 0/);
  assert.match(py('filmstrip.py', 'blue', 'sheet.png').stdout, /2 tiles of 2/);
  r = py('filmstrip.py', 'empty', 'none.png');
  assert.equal(r.status, 1); assert.match(r.stderr, /^empty: no frames/);
});
