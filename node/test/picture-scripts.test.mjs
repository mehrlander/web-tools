// The scripts that keep pictures of the app (node/build/*-shots.mjs) and the
// reading of its units (ui-instances.mjs), when a render fails. Each runs in a
// small copy of this repository beside a store, with a stand-in for the render
// tool that does what the test's plan says, and a browser that draws nothing.
//
// The rule: a render that crashed, or met GitHub's rate limit, says nothing of
// its subject, so the last good result stays and the run ends 1. A page that
// answered without its subject clears the picture.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { git, GIT_ENV, put, scratch, scratchRepo } from './scratch-git.mjs';
import { parseCsv } from '../build/registries-load.mjs';
import * as recipes from '../build/ui-recipes.mjs';

const OWN = ['component-shots', 'diagram-shots', 'ui-shots', 'ui-instances', 'pages-shots', 'repo-pages-shots', 'verify-build', 'ui-recipes', 'shot-store', 'registries-load',
  'kit-shim', 'commit-rules'].map(n => `node/build/${n}.mjs`)
  .concat('node/render/api-tally.mjs', 'node/render/no-fab.mjs', 'node/repo-root.mjs', 'node/workspace-paths.mjs', 'lib/kits/csv.js', 'lib/kits/page-thumbs.js', 'lib/kits/repo-address.js');
const THUMBS = 'thumbs/mehrlander/web-tools/', UNITS = THUMBS + 'ui-units/', DIAGRAMS = THUMBS + 'diagrams/';
const OLD = '2026-01-02';
const mark = { slots: [{ k: 'frame', n: 'Tabs', box: [0, 0, 1, 0.1] }], comps: [], unseen: [] };

// What the stand-in render tool does, by window: crash, gone (the page answers
// without its subject), limited, or draw. A draw writes a PNG's first bytes.
const TOOL = `import { writeFileSync } from 'node:fs';
const at = (k) => { const i = process.argv.indexOf(k); return i < 0 ? '' : process.argv[i + 1]; };
const phone = at('--width') === '390', plan = JSON.parse(process.env.PLAN), does = plan[phone ? 'phone' : 'desk'] || plan.all || 'draw';
if (does === 'crash') { console.error('the browser went away'); process.exit(1); }
const png = Buffer.alloc(24); png.writeUInt32BE(300, 16); png.writeUInt32BE(200, 20);
const clip = process.argv.includes('--clip');
const say = (v) => console.log('eval: ' + JSON.stringify(JSON.stringify(v)));
const limited = does === 'limited', drawn = does === 'draw';
say({ limited, vw: 1000, vh: 800, box: drawn ? { x: 0, y: 0, w: 500, h: 400 } : null, comps: [], marks: [{ k: 'frame', n: 'New', x: 0, y: 0, w: 500, h: 400 }], slots: [], hidden: [], nested: [],
  found: limited ? [{ pattern: '', counts: {}, contract: "not read: GitHub's rate limit replaced the unit with a token prompt", also: [] }]
    : drawn ? [{ pattern: 'list', counts: { list: 1, item: 4 }, contract: 'holds: 4 items shown', also: [] }] : [] });
if (does === 'pageerror') console.log('  [pageerror] x is not a function');
if (clip && !drawn) console.log('clip: none');
else if (at('--out')) writeFileSync(at('--out'), png);
`;
const BROWSER = `const page = { evaluate: async () => Buffer.from('new').toString('base64'), route() {}, on() {}, goto: async () => { throw new Error('net::ERR_NOPE'); }, waitForTimeout() {}, screenshot() {} };
export const launch = async () => ({ newContext: async () => ({ newPage: async () => page, close() {} }), close() {} });
`;
const table = (cols, ...rows) => [cols, ...rows].map(r => r + '\n').join('');
const FILES = {
  ...Object.fromEntries(OWN.map(f => [f, readFileSync(path.join(repoRoot, f), 'utf8')])),
  'node/render/screenshot.mjs': TOOL, 'node/render/chromium.mjs': BROWSER,
  'node/render/cdn.mjs': 'export const resolveCdn = () => ({ kind: "empty" }), typeFor = () => "text/html";\n',
  'docs/components.csv': table('path,names,seen_at', 'lib/alpineComponents/pick.js,pick,app/index.html?view=repos'),
  'docs/figures.csv': table('id,view,drawn,phone', 'grow,?view=map&tab=growth,yes,yes'),
  'data/ui-units/units.csv': table('unit,repo,host,kind,files,reachable', 'web-tools:pages/a,web-tools,,page,pages/a.html,yes', 'web-tools:pages/b,web-tools,,page,pages/b.html,yes'),
  'data/ui-units/coded.csv': table('unit,frame,body,built_on', 'web-tools:pages/a,,list,', 'web-tools:pages/b,,list,'),
  'data/ui-units/codes.csv': table('axis,code,name,parts,kits', 'body,list,List,list;item,'),
  'data/ui-units/instances.csv': table('unit,coded,declared,kit,parts,missing,stray,contract,slots,slots_missing,slots_stray,read_at', 'web-tools:pages/a,list,list,,list 1; item 9,,,holds: 9 items shown,tabs,,,aaaaaaaaaaaa'),
  'skills/README.md': 'x\n', 'lib/kits/demos/x.html': '<title>X</title>\n', 'pages/a.html': '<title>A</title>\n', 'pages/b.html': '<title>B</title>\n',
};
const STORE = {
  [UNITS + 'component-pick.desk.jpg']: 'old', [UNITS + 'component-pick.phone.jpg']: 'old',
  [UNITS + 'component-shots.json']: { pick: { page: 'app/index.html?view=repos', shot_at: OLD, desk: { file: 'component-pick.desk.jpg', box: [0, 0, 1, 1] }, phone: { file: 'component-pick.phone.jpg', box: [0, 0, 1, 1] } } },
  [DIAGRAMS + 'grow.png']: 'old', [DIAGRAMS + 'grow.phone.png']: 'old',
  [DIAGRAMS + 'diagram-shots.json']: { grow: { file: 'grow.png', w: 9, h: 8, shot_at: OLD, phone: { file: 'grow.phone.png', w: 3, h: 4 } } },
  [UNITS + 'a.desk.jpg']: 'old', [UNITS + 'a.phone.jpg']: 'old', [UNITS + 'gone.desk.jpg']: 'old',
  [UNITS + 'thumbs.csv']: table('unit,desk,phone,shot_at,recipe,focus,pattern', `web-tools:pages/a,a.desk.jpg,a.phone.jpg,${OLD},pages/a.html,,list`, `web-tools:pages/gone,gone.desk.jpg,,${OLD},pages/gone.html,,`),
  [UNITS + 'ui-unit-marks.json']: { 'web-tools:pages/a': { desk: mark, phone: mark }, 'web-tools:pages/gone': { desk: mark } },
};

// The two folders, and a run of one script in the first under a plan.
function beside({ store = STORE } = {}) {
  const box = scratch('pictures-');
  const hub = scratchRepo({ files: FILES, at: path.join(box, 'web-tools') }).dir, kept = path.join(box, 'web-tools-private');
  if (store) scratchRepo({ files: store, at: kept });
  const at = (f) => path.join(kept, f);
  return { hub, kept, has: (f) => existsSync(at(f)), text: (f) => readFileSync(at(f), 'utf8'), json: (f) => JSON.parse(readFileSync(at(f), 'utf8')),
    run(script, plan, ...args) {
      const env = { ...GIT_ENV, PLAN: JSON.stringify(typeof plan === 'string' ? { all: plan } : plan) };
      delete env.SHOT_LIVE_API; delete env.UI_WORKTREE;
      const r = spawnSync(process.execPath, [`node/build/${script}.mjs`, ...args], { cwd: hub, env, encoding: 'utf8', timeout: 20000 });
      return { status: r.status, said: r.stdout + r.stderr };
    } };
}

test('component-shots keeps the last picture when the render fails, and clears it when the page answers without the component', () => {
  for (const plan of ['crash', 'limited']) {
    const s = beside(), before = s.text(UNITS + 'component-shots.json');
    const r = s.run('component-shots', plan);
    assert.equal(r.status, 1, r.said);
    assert.deepEqual(JSON.parse(s.text(UNITS + 'component-shots.json')), JSON.parse(before), plan);
    assert.equal(s.text(UNITS + 'component-pick.desk.jpg'), 'old');
    assert.match(r.said, plan === 'crash' ? /pick desk: .*the browser went away/ : /rate limit/);
  }
  const s = beside(), r = s.run('component-shots', 'gone');
  assert.equal(r.status, 0, r.said);
  assert.ok(!s.has(UNITS + 'component-pick.desk.jpg') && !s.has(UNITS + 'component-pick.phone.jpg'));
  assert.equal(s.json(UNITS + 'component-shots.json').pick.desk.file, '');
});

test('a component with one width that failed keeps that width, and the earlier date', () => {
  const s = beside(), r = s.run('component-shots', { phone: 'crash' });
  assert.equal(r.status, 1, r.said);
  assert.deepEqual([s.text(UNITS + 'component-pick.desk.jpg'), s.text(UNITS + 'component-pick.phone.jpg')], ['new', 'old']);
  const row = s.json(UNITS + 'component-shots.json').pick;
  assert.deepEqual([row.shot_at, row.phone.box], [OLD, [0, 0, 1, 1]]);
});

test('diagram-shots keeps the last picture when the render fails, and clears it when the page answers without the diagram', () => {
  for (const plan of ['crash', 'limited']) {
    const s = beside(), before = s.json(DIAGRAMS + 'diagram-shots.json'), r = s.run('diagram-shots', plan);
    assert.equal(r.status, 1, r.said);
    assert.deepEqual(s.json(DIAGRAMS + 'diagram-shots.json'), before, plan);
    assert.ok(s.has(DIAGRAMS + 'grow.png') && s.has(DIAGRAMS + 'grow.phone.png'));
  }
  const s = beside(), r = s.run('diagram-shots', 'gone');
  assert.equal(r.status, 0, r.said);
  assert.ok(!s.has(DIAGRAMS + 'grow.png') && !s.has(DIAGRAMS + 'grow.phone.png'));
  assert.match(s.json(DIAGRAMS + 'diagram-shots.json').grow.why, /found no diagram at/);
});

test('a diagram whose phone picture failed keeps that one, with its own date', () => {
  const s = beside(), r = s.run('diagram-shots', { phone: 'crash' });
  assert.equal(r.status, 1, r.said);
  const { shot_at, w, phone } = s.json(DIAGRAMS + 'diagram-shots.json').grow;
  assert.ok(shot_at !== OLD && w === 300, 'the wide picture is new');
  assert.deepEqual(phone, { file: 'grow.phone.png', w: 3, h: 4, shot_at: OLD });
  assert.equal(s.text(DIAGRAMS + 'grow.phone.png'), 'old');
});

test('ui-instances keeps the last readings when the page does not answer, and says so where the Map draws a failure', () => {
  for (const [plan, why] of [['crash', 'the page did not answer (1)'], ['limited', "GitHub's rate limit replaced the unit with a token prompt"]]) {
    const s = beside(), rows = () => parseCsv(readFileSync(path.join(s.hub, 'data/ui-units/instances.csv'), 'utf8'));
    for (let n = 0; n < 2; n++) {
      const r = s.run('ui-instances', plan);
      assert.equal(r.status, 1, r.said);
      const a = rows()[0];
      assert.equal(a.contract, `not read: ${why}; last read: holds: 9 items shown`);
      assert.deepEqual([a.declared, a.parts, a.slots, a.read_at], ['list', 'list 1; item 9', 'tabs', 'aaaaaaaaaaaa']);
      assert.match(rows()[1].contract, /^not read: /, 'a unit never read has a row that says so');
    }
    assert.equal(s.run('ui-instances', 'draw').status, 0);
    assert.deepEqual([rows()[0].contract, rows()[0].parts], ['holds: 4 items shown', 'list 1; item 4']);
  }
});

test('a reading of files no commit holds names no commit', () => {
  const s = beside(), env = { ...GIT_ENV, PLAN: '{}', UI_WORKTREE: '1' };
  assert.equal(spawnSync(process.execPath, ['node/build/ui-instances.mjs', '--only', 'pages/a'], { cwd: s.hub, env }).status, 0);
  assert.equal(parseCsv(readFileSync(path.join(s.hub, 'data/ui-units/instances.csv'), 'utf8'))[0].read_at, '');
});

const A = 'web-tools:pages/a';
const row = (s, unit = A) => parseCsv(s.text(UNITS + 'thumbs.csv')).find(r => r.unit === unit);
// The names of a store's units as the script writes their files.
const NAMED = Object.fromEntries(Object.entries(STORE).map(([f, v]) => [f.replace('/a.desk', '/web-tools-pages-a.desk').replace('/a.phone', '/web-tools-pages-a.phone'), typeof v === 'string' ? v.replaceAll(',a.', ',web-tools-pages-a.') : v]));

test('ui-shots keeps the last picture of a unit that does not render, and marks it so on the Map', () => {
  const s = beside({ store: NAMED }), r = s.run('ui-shots', 'crash', '--only', 'pages/a');
  assert.equal(r.status, 1, r.said);
  assert.match(r.said, /pages\/a desk: no shot, exit 1: the browser went away; kept the previous shot/);
  assert.match(r.said, /public: 0 shot/);
  assert.deepEqual([row(s).desk, row(s).phone, row(s).shot_at, row(s).pattern], ['web-tools-pages-a.desk.jpg', 'web-tools-pages-a.phone.jpg', OLD, 'list']);
  s.run('ui-shots', 'crash', '--only', 'pages/a');
  for (const kind of ['desk', 'phone']) {
    const { slots } = s.json(UNITS + 'ui-unit-marks.json')[A][kind];
    assert.deepEqual(slots.map(m => m.k), ['frame', 'stale'], 'its own marks stay, with one more');
    assert.match(slots[1].n, /^Not rendered on \d{4}-\d\d-\d\d; this is from 2026-01-02$/);
  }
  assert.equal(s.run('ui-shots', 'draw', '--only', 'pages/a').status, 0);
  assert.deepEqual(s.json(UNITS + 'ui-unit-marks.json')[A].desk.slots.map(m => m.n), ['New'], 'a good shot takes the mark away');
});

test('a unit with one width that met the rate limit keeps that width\'s picture and its marks', () => {
  const s = beside({ store: NAMED }), r = s.run('ui-shots', { phone: 'limited' }, '--only', 'pages/a');
  assert.equal(r.status, 1, r.said);
  assert.equal(s.text(UNITS + 'web-tools-pages-a.phone.jpg'), 'old');
  const marks = s.json(UNITS + 'ui-unit-marks.json')[A];
  assert.deepEqual([marks.desk.slots.map(m => m.n), marks.phone], [['New'], mark]);
});

test('a whole run of ui-shots drops what is kept of a unit units.csv no longer lists, and a partial one does not', () => {
  const s = beside({ store: NAMED });
  s.run('ui-shots', 'draw', '--only', 'pages/a');
  assert.ok(row(s, 'web-tools:pages/gone') && s.has(UNITS + 'gone.desk.jpg'));
  s.run('ui-shots', 'draw');
  assert.ok(!row(s, 'web-tools:pages/gone') && !s.has(UNITS + 'gone.desk.jpg') && !s.json(UNITS + 'ui-unit-marks.json')['web-tools:pages/gone']);
  assert.ok(row(s) && row(s, 'web-tools:pages/b'));
});

test('a name that reaches nothing, or a count of jobs that is no number, stops each script before it does anything', () => {
  const s = beside(), was = git(s.kept, 'status', '--porcelain') + git(s.hub, 'status', '--porcelain', 'data');
  for (const script of ['component-shots', 'diagram-shots', 'ui-instances', 'ui-shots'])
    for (const [args, why] of [[['--only', 'nosuch'], /--only nosuch names no /], [['--jobs', 'two'], /--jobs takes a whole number/], [['--only'], /--only needs a value/]]) {
      const r = s.run(script, 'draw', ...args);
      assert.equal(r.status, 2, `${script} ${args.join(' ')}: ${r.said}`);
      assert.match(r.said, why);
    }
  assert.equal(git(s.kept, 'status', '--porcelain') + git(s.hub, 'status', '--porcelain', 'data'), was);
});

test('ui-shots writes nothing where no checkout of the store sits beside this one', () => {
  const s = beside({ store: null }), r = s.run('ui-shots', 'draw');
  assert.equal(r.status, 2, r.said);
  assert.ok(!existsSync(s.kept));
});

test('the stores are found in a <repo>/main layout', () => {
  const box = scratch('layout-'), hub = scratchRepo({ files: FILES, at: path.join(box, 'web-tools/main') }).dir;
  scratchRepo({ files: STORE, at: path.join(box, 'web-tools-private/main') });
  scratchRepo({ files: { 'README.md': 'home\n' }, at: path.join(box, 'home/main') });
  const said = spawnSync(process.execPath, ['--input-type=module', '-e', "import { STORES, HOME } from './node/build/ui-recipes.mjs'; console.log(JSON.stringify([HOME, ...STORES.map(s => s.thumbs)]))"], { cwd: hub, env: GIT_ENV, encoding: 'utf8' }).stdout;
  assert.deepEqual(JSON.parse(said).map(p => path.relative(box, p).split(path.sep).slice(0, 2).join('/')), ['home/main', 'web-tools-private/main', 'web-tools-private/main']);
});

test('a render tool that never ends is stopped, and one that cannot start is reported', async () => {
  const hung = await recipes.run(process.execPath, ['-e', 'setInterval(() => {}, 1e9)'], repoRoot, process.env, 300);
  assert.equal(hung.code, null);
  assert.match(recipes.whyNot(hung), /stopped after 0\.3 s/);
  assert.match(recipes.whyNot(await recipes.run('no-such-command', [], repoRoot)), /ENOENT/);
});

test('pages-shots prints why a page failed and what a page threw', () => {
  const s = beside(), r = s.run('pages-shots', 'crash', 'a');
  assert.equal(r.status, 1);
  assert.match(r.said, /FAILED +a\.html\n +the browser went away/);
  const thrown = s.run('pages-shots', 'pageerror', 'a');
  assert.match(thrown.said, /1 render warning\(s\)\n +\[pageerror\] x is not a function/);
});

test('pages-shots --stale names a changed page whose name holds a space or an accent, and fails where git does', () => {
  const s = beside();
  put(s.hub, { 'pages/my page.html': 'x\n', 'pages/né.html': 'x\n' });
  const r = s.run('pages-shots', 'draw', '--stale');
  assert.match(r.said, /^pages\/my page\.html changed but/m);
  assert.match(r.said, /^pages\/né\.html changed but/m);
  put(s.hub, { '.git/index': 'broken' });
  const broken = s.run('pages-shots', 'draw', '--stale');
  assert.equal(broken.status, 1);
  assert.match(broken.said, /git status failed: .*index/);
});

test('repo-pages-shots names an argument that reaches nothing, a missing file and a page\'s error, and refuses a folder of this repository', () => {
  const s = beside(), out = scratch('out-');
  const src = put(scratch('source-'), { '.web-tools.json': { pages: [{ path: 'a.html' }, { path: 'lost.html' }] }, 'a.html': 'A\n' });
  const shoot = (to, ...args) => s.run('repo-pages-shots', 'draw', '--repo', 'o/r', '--root', src, '--out', to, ...args);
  const typo = shoot(out, 'a.html', 'typo.html');
  assert.equal(typo.status, 1);
  assert.match(typo.said, /typo\.html names no entry/);
  assert.doesNotMatch(typo.said, /shooting/);
  assert.match(shoot(out).said, /0\/1 ok, 1 in the catalog with no file here ===\n +FAILED +a\.html\n +\[fatal\] net::ERR_NOPE/);
  const here = shoot(path.join(s.hub, 'pages'));
  assert.equal(here.status, 2, here.said);
  assert.match(here.said, /inside this public repository/);
});

test('verify-build names a picture that was not written', () => {
  const s = beside();
  put(s.hub, { 'node/build/build.mjs': '', 'node/render/screenshot.mjs': '' });
  mkdirSync(path.join(s.hub, 'node/.preview'), { recursive: true });
  const r = s.run('verify-build', 'draw', 'pages/a.html');
  assert.equal(r.status, 1);
  assert.match(r.said, /FAIL:\n- missing render: node\/\.preview\/a\.png\n- missing render: node\/\.preview\/a\.build\.png/);
});
