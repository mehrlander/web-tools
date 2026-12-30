// A session whose record left the store's main for the archive,
// mehrlander/session-histories: the kit that finds it, and the two readers
// that open it (the session panel and pages/turn.html). GitHub is a fetch stub
// over both repositories, under the real client, so each request is counted.
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadKit, makeWindow, repoRoot, startAlpine, until } from './bootstrap.mjs';

const { default: GH } = await import(pathToFileURL(path.join(repoRoot, 'lib/gh-api.js')).href);
const STORE = 'mehrlander/web-tools-private', ARCHIVE = 'mehrlander/session-histories';
const rec = (short, day, over = {}) => ({ schema: 13, short, day, started: day + 'T10:00:00Z', ended: day + 'T11:00:00Z',
  repos: [], prompts: [{ at: day + 'T10:00:00Z', text: 'Ask' }], replies: [{ at: day + 'T10:30:00Z', text: 'Answer' }], calls: [], ...over });
const at = (day, name) => day.slice(0, 7).replace('-', '/') + '/' + day + '-' + name + '.json';
const json = (o) => Buffer.from(JSON.stringify(o));

const files = {
  [STORE]: { ['sessions/' + at('2026-12-01', 'aaaa1111')]: json(rec('aaaa1111', '2026-12-01')),
             ['sessions/' + at('2026-12-02', 'bbbb2222')]: json(rec('bbbb2222', '2026-12-02', { where: 'main' })),
             ['sessions/' + at('2026-12-03', 'cccc3333aaaaaaaa')]: json(rec('cccc3333aaaaaaaa', '2026-12-03')),
             ['sessions/' + at('2026-12-03', 'cccc3333bbbbbbbb')]: json(rec('cccc3333bbbbbbbb', '2026-12-03')) },
  [ARCHIVE]: { ['claude-code/' + at('2026-10-01', '4ffa8342')]: json(rec('4ffa8342', '2026-10-01')),
               ['codex/' + at('2026-10-01', 'e102d803247a688c')]: json(rec('e102d803247a688c', '2026-10-01')),
               ['claude-code/' + at('2026-11-26', 'c145e062') + '.gz']: gzipSync(json(rec('c145e062', '2026-11-26'))),
               ['claude-code/' + at('2026-08-12', 'e901e06a')]: json(rec('e901e06a', '2026-08-12')),
               ['claude-code/' + at('2026-08-14', 'e901e06a')]: json(rec('e901e06a', '2026-08-14')),
               ['claude-code/' + at('2026-12-02', 'bbbb2222')]: json(rec('bbbb2222', '2026-12-02', { where: 'archive' })),
               ['codex/' + at('2026-12-03', 'cccc3333cccccccc')]: json(rec('cccc3333cccccccc', '2026-12-03')),
               'compactions/2026/10/2026-10-01-dddd4444-20261001T135820Z.json': json({}) },
};
mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-10T12:00:00Z') });
const shaOf = (b) => createHash('sha1').update(b).digest('hex');
let log = [], archiveStatus = 200;
const asked = (re) => log.filter((l) => re.test(l)).length;
const reply = (body, status = 200) => new Response(Buffer.isBuffer(body) ? body : JSON.stringify(body),
  { status, headers: { 'content-type': Buffer.isBuffer(body) ? 'text/plain' : 'application/json', 'x-ratelimit-remaining': '4999' } });
globalThis.fetch = async (url) => {
  const m = /^https:\/\/api\.github\.com\/repos\/([^/]+\/[^/]+)\/(.*)$/.exec(String(url));
  const [, repo, rest] = m || [];
  log.push(repo + ' ' + rest);
  const held = files[repo];
  if (!held || (repo === ARCHIVE && archiveStatus !== 200)) return reply({ message: 'Not Found' }, held ? archiveStatus : 404);
  const dir = /^git\/trees\/main:(.*)$/.exec(rest)?.[1] + '/';   // one folder, its names alone
  if (rest.startsWith('git/trees/main:')) {
    const there = Object.keys(held).filter((p) => p.startsWith(dir) && !p.slice(dir.length).includes('/'));
    return there.length ? reply({ tree: there.map((p) => ({ path: p.slice(dir.length), type: 'blob' })) }) : reply({ message: 'Not Found' }, 404);
  }
  if (rest.startsWith('git/trees/main')) return reply({ tree: Object.entries(held).map(([p, b]) => ({ path: p, type: 'blob', sha: shaOf(b), size: b.length })) });
  if (rest.startsWith('git/blobs/')) {
    await new Promise((r) => setTimeout(r, 30));   // long enough to see the loading line
    const b = Object.values(held).find((x) => shaOf(x) === rest.slice(10, 50));
    return b ? reply(b) : reply({ message: 'Not Found' }, 404);
  }
  const p = rest.replace(/^contents\//, '').replace(/\?.*/, ''), b = held[p];
  return b && /media=raw/.test(rest) ? reply(b) : b ? reply({ content: b.toString('base64'), sha: shaOf(b), size: b.length }) : reply({ message: 'Not Found' }, 404);
};
// Two minutes on, so that nothing kept for one is still held.
const fresh = (status = 200) => { mock.timers.setTime(Date.now() + 120000); log = []; archiveStatus = status; GH.memoClear(); };
const kit = () => {
  const w = { GH, TOKEN: 't', Traffic: { fmtBytes: (n) => n + ' B' } };
  w.gh = { load: async (k) => loadKit(k.replace('kits/', ''), { window: w }) };
  return loadKit('session-record.js', { window: w }).SessionRecord;
};

// ── The kit ─────────────────────────────────────────────────────────────────

test('a session on main is found without a request to the archive, even when the archive has a copy', async () => {
  fresh();
  const R = kit(), place = await R.locate('bbbb2222');
  assert.deepEqual([place.path, place.archived], ['sessions/2026/12/2026-12-02-bbbb2222.json', false]);
  assert.deepEqual(log.sort(), [STORE + ' git/trees/main:sessions/2026/11', STORE + ' git/trees/main:sessions/2026/12'], 'this month and the last, and not every file in the store');
  log = [];
  assert.equal((await R.locate('2026-12-01-aaaa1111')).path, 'sessions/2026/12/2026-12-01-aaaa1111.json');
  assert.deepEqual(log, [], 'and the month it has read answers for the next');
});

test('an archived session answers by short id, prefix, stem and path, over one read of the archive tree', async () => {
  fresh();
  const R = kit();
  const claude = { repo: ARCHIVE, path: 'sessions/2026/10/2026-10-01-4ffa8342.json', source: 'claude-code/2026/10/2026-10-01-4ffa8342.json' };
  for (const id of ['4ffa8342', '2026-10-01-4ffa8342', claude.path]) {
    const p = await R.locate(id);
    assert.deepEqual({ repo: p.repo, path: p.path, source: p.source }, claude, id);
  }
  assert.equal((await R.locate('e102d803')).source, 'codex/2026/10/2026-10-01-e102d803247a688c.json');
  assert.equal((await R.locate('2026-08-14-e901e06a')).path, 'sessions/2026/08/2026-08-14-e901e06a.json', 'the day settles a repeated id');
  assert.equal(await R.locate('dddd4444'), null, 'a compaction file is no record');
  assert.equal(asked(/session-histories git\/trees/), 1);
});

test('an address with a day asks for its month, then the archive, and for every record last', async () => {
  const [month, archive, every] = [STORE + ' git/trees/main:sessions/2026/10', ARCHIVE + ' git/trees/main?recursive=1', STORE + ' git/trees/main?recursive=1'];
  fresh();
  await kit().locate('2026-10-01-4ffa8342');
  assert.deepEqual(log, [month, archive], 'the archive has it');
  fresh();
  assert.equal((await kit().locate('2026-10-31-aaaa1111')).path, 'sessions/2026/12/2026-12-01-aaaa1111.json', 'filed under another month than its address says');
  assert.deepEqual(log, [month, archive, every]);
});

test('an ambiguous prefix, a name that is no id, and another store never reach the archive', async () => {
  fresh();
  const R = kit();
  assert.equal(await R.locate('cccc3333'), null);
  assert.equal(await R.locate('nosuch'), null);
  files['other/store'] = {};
  assert.equal(await R.locate('4ffa8342', { repo: 'other/store' }), null);
  assert.equal(await R.locate('4ffa8342', { archive: false }), null);
  assert.equal(asked(/session-histories/), 0);
});

test('an archived record reads whole, gzipped or not, and keeps its blob id only where main had the same bytes', async () => {
  fresh();
  const R = kit();
  const plain = await R.readArchived(await R.locate('4ffa8342'));
  assert.deepEqual({ ...plain }, rec('4ffa8342', '2026-10-01'));
  assert.equal(plain._blob, shaOf(files[ARCHIVE][plain._archive.source]));
  const place = await R.locate('c145e062'), gz = await R.readArchived(place);
  assert.equal(place.gzip, true);
  assert.equal(place.path, 'sessions/2026/11/2026-11-26-c145e062.json');
  assert.deepEqual({ ...gz }, rec('c145e062', '2026-11-26'));
  assert.equal(gz._blob, undefined);
});

test('an unreadable archive says so, and a later try asks again', async () => {
  fresh(404);
  const R = kit();
  await assert.rejects(R.locate('4ffa8342'), /not in mehrlander\/web-tools-private, and .*session-histories, could not be read: .*token.*404/);
  fresh();
  assert.equal((await R.locate('4ffa8342')).archived, true);
});

// ── The readers ─────────────────────────────────────────────────────────────

const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>', url: 'https://example.test/pages/turn.html' });
Object.assign(window, { GH, TOKEN: 't', claudeMark: { svg: () => '<svg></svg>' }, sessionRender: { describe: () => ({}), turns: () => [], groups: () => [] },
  sessionExport: { index: () => ({ el: window.document.createElement('div') }) }, readAloud: {}, TitleTip: {}, ClosingState: {},
  Traffic: { fmtBytes: (n) => n + ' B' } });
window.gh = { load: async (k) => { if (/session-record|session-evidence|gz-payload|repo-sessions-cache/.test(k)) loadKit(k.replace('kits/', ''), { window }); } };
for (const k of ['repo-address.js', 'session-record.js', 'turn-views.js']) loadKit(k, { window });
const Alpine = await startAlpine(window, ['lib/alpine-bundle.js', 'lib/alpineComponents/session-brief.js']);
globalThis.Alpine = Alpine;

let mounts = 0;
async function panel(opts, { stay } = {}) {
  const key = '__m' + (++mounts), box = window.document.createElement('div');
  window[key] = { repo: STORE, framed: true, ...opts };
  box.setAttribute('x-data', `sessionBrief(window.${key})`);
  window.document.body.append(box); Alpine.initTree(box);
  const d = Alpine.$data(box), lines = [];
  for (let i = 0; i < 200 && d.loading; i++) {
    const s = box.querySelector('[x-text="archiving"]')?.textContent;
    if (s && !lines.includes(s)) lines.push(s);
    await new Promise((r) => setTimeout(r, 2));
  }
  const end = () => { Alpine.destroyTree(box); box.remove(); };
  if (stay) stay.after(end); else end();
  return { d, lines, box };
}

test('the session panel opens a session on main with the requests it always made', async () => {
  fresh();
  const { d } = await panel({ id: 'aaaa1111' });
  assert.equal(d.record.short, 'aaaa1111');
  const reads = log.filter((l) => !/background|user-calls|\.now\.|web-tools\.json/.test(l));
  assert.deepEqual(reads, [STORE + ' git/trees/main:sessions/2026/12', STORE + ' git/trees/main:sessions/2026/11', STORE + ' contents/sessions/2026/12/2026-12-01-aaaa1111.json?ref=main']);
});

test('the session panel opens an archived session by id and by its old path, under its sessions/ path', async () => {
  for (const opts of [{ id: '4ffa8342' }, { path: 'sessions/2026/10/2026-10-01-e102d803247a688c.json' }]) {
    fresh();
    const { d, lines } = await panel(opts);
    assert.equal(d.err, '');
    assert.match(d.path, /^sessions\/2026\/10\/2026-10-01-/);
    assert.match(d.recordUrl, /session-histories\/blob\/main\/(claude-code|codex)\/2026\/10\//);
    assert.match(lines.join(), /^Reading from the archive, \d+ B$/);
  }
});

test('the session panel tells an unreadable archive from a session that is nowhere', async () => {
  fresh();
  assert.match((await panel({ id: 'ffff0000' })).d.err, /No record for ffff0000 in .* or its archive/);
  // A page that has read the archive keeps its listing, so the failure is the record's.
  fresh(403);
  const { d } = await panel({ id: '2026-08-12-e901e06a' });
  assert.match(d.err, /session-histories, which could not be read: GitHub refused the read \(403\)/);
  assert.doesNotMatch(d.err, /No record/);
});

// pages/turn.html's own script, its component taken from the registration.
const src = /<script>\s*(const STORE[\s\S]*?)<\/script>/.exec(readFileSync(path.join(repoRoot, 'pages/turn.html'), 'utf8'))[1];
let make;
new Function('window', 'document', 'location', 'Alpine', src)(window, { addEventListener: (_, f) => f() }, window.location, { data: (_, f) => { make = f; } });
window.TurnViews = { before: (r, iso) => Date.parse(r.ended) < Date.parse(iso), at: () => 1, count: () => 1,
  of: (r, n) => (n === 1 ? { n: 1, total: 1, files: [] } : null) };
async function turn(want) {
  const p = Object.assign(make(), { want: { n: 0, at: '', card: -1, ...want }, $nextTick: () => {} });
  // Each line the page shows while it reads.
  p.lines = [];
  Object.defineProperty(p, 'archiving', { get: () => p.lines.at(-1), set: (v) => p.lines.push(v) });
  await p.open();
  return p;
}

test('turn.html opens an archived turn by its instant, and never calls one pending', async () => {
  fresh();
  const p = await turn({ id: 'e102d803247a688c', at: '2026-10-01T10:00:00Z' });
  assert.deepEqual([p.pending, p.err, p.turn?.n], [false, '', 1]);
  assert.match(p.lines.join('|'), /^\|Reading from the archive, \d+ B\|$/, 'said while it reads, and gone after');
  const late = await turn({ id: 'e102d803247a688c', at: '2026-10-02T10:00:00Z' });
  assert.equal(late.pending, false);
  assert.match(late.err, /archived, and it ends before this turn/);
});

test('turn.html heads a turn with the time on the reader\'s clock', () => {
  const tz = process.env.TZ, p = make();
  process.env.TZ = 'America/Phoenix';   // seven hours behind UTC all year
  try {
    p.record = { short: 'abc12345' };
    p.turn = { from: '2026-11-02T02:05:09Z' };
    // In the words of whatever language the machine is set to.
    assert.equal(p.title, new Date(p.turn.from).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/Phoenix' }));
    p.turn = {};
    assert.equal(p.title, 'abc12345', 'the id alone where nothing else names the turn');
    p.record.repos = [{ name: 'web-tools' }];
    assert.equal(p.title, 'web-tools');
  } finally { if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz; }
});

test('turn.html still offers a reload for a turn just asked, without reading the archive', async () => {
  fresh(404);
  // The archive holds this session, and the page has its listing already.
  const p = await turn({ id: '4ffa8342', at: new Date().toISOString() });
  assert.deepEqual([p.pending, p.err], [true, '']);
  assert.equal(asked(/session-histories/), 0);
});

test('turn.html draws the turn on the page when the deck does not open, and records why', async () => {
  const noted = [], drawn = [], was = window.__note, render = window.sessionRender;
  Object.assign(window, { __note: (e, about) => noted.push(about.why), TurnView: { mount: (el, o) => drawn.push(o.n) },
    sessionRender: { open: async () => { throw new Error('marked did not load'); } } });
  try {
    const p = Object.assign(make(), { framed: false, record: { short: 'abc12345' }, turn: { n: 1, files: [] }, $refs: { view: {} } });
    await p.mountView();
  } finally { window.__note = was; window.sessionRender = render; }
  assert.deepEqual([drawn, noted], [[1], ['A turn is shown on the page, not in the deck']]);
});

test('a list of files that GitHub cut short does not say a session has no record', async () => {
  fresh();
  const R = kit(), send = window.GH.prototype.req;
  window.GH.prototype.req = async function (p, o) { const got = await send.call(this, p, o); return /recursive=1/.test(p) ? { ...got, truncated: true } : got; };
  try { await assert.rejects(R.locate('4ffa8342'), /cut the list of files in .* short/); }
  finally { window.GH.prototype.req = send; }
});

// A sharded record on main. Each part: { fields?, bytes, ops }; `bytes` is what the
// head says, which need not be what the test's shard weighs.
function sharded(short, parts) {
  const day = '2026-12-04', stem = day + '-' + short, dir = 'sessions/shards/2026/12/' + stem + '/';
  const { prompts, replies, calls, ...head } = rec(short, day, { agents_total: 1 });
  const shards = parts.map(({ ops, ...e }, i) => {
    const file = dir + String(i + 1).padStart(4, '0') + '.json', b = json({ ops });
    files[STORE][file] = b;
    return { seq: i + 1, path: file, ...e, sha256: createHash('sha256').update(b).digest('hex') };
  });
  files[STORE]['sessions/2026/12/' + stem + '.json'] = json({ ...head, format: 'sharded/1', keys: [...Object.keys(head), 'prompts', 'agents'], shards });
  return dir;
}
const ROWS = { prompts: [{ at: 0, del: 0, rows: [{ at: '2026-12-04T10:00:00Z', text: 'Ask' }] }] }, AGENTS = { agents: [{ at: 0, del: 0, rows: [{ id: 'a1', calls: [] }] }] };

test('the subagents\' own work is left out where it is large, and read when the reader asks', async (t) => {
  const dir = sharded('dddd0001', [{ bytes: 4e6, ops: ROWS }, { bytes: 2e9, fields: ['agents'], ops: AGENTS }, { bytes: 1e6, ops: { prompts: [{ at: 1, del: 0, rows: [{ text: 'Next' }] }],
    agents: [{ at: 1, del: 0, rows: [{ id: 'a2', calls: [] }] }] } }]);   // both kinds, as an older writer leaves them
  fresh();
  const { d, box } = await panel({ id: 'dddd0001' }, { stay: t });
  assert.deepEqual([d.err, d.record.prompts.length, d.record.agents.length, asked(/0002\.json/)], ['', 2, 0, 0]);
  assert.deepEqual(log.filter((l) => l.includes(dir + '0001')), [`${STORE} contents/${dir}0001.json?ref=main&media=raw`], 'one request for a piece over 1 MB');
  const line = box.querySelector('[data-at="left"]');
  assert.match(line.textContent, /not read: 1\.9 GB/);
  line.querySelector('button').click();
  await until(() => d.record?.agents.length, 'the subagents\' rows');
  assert.deepEqual([d.record.agents.map((a) => a.id).join(), d.record._left, asked(new RegExp(dir + '0002'))], ['a1,a2', undefined, 1]);

  fresh();
  sharded('dddd0002', [{ bytes: 4e6, ops: ROWS }, { bytes: 7e6, fields: ['agents'], ops: AGENTS }, { bytes: 9e6, ops: {} }]);
  assert.equal((await panel({ id: 'dddd0002' })).d.record.agents.length, 1, 'a small one comes with the rest, and so does a shard that names no fields');
});

test('a record too large to read says its size, shows what its head holds, and reads on asking', async (t) => {
  sharded('dddd0003', [{ bytes: 70e6, ops: ROWS }]);
  fresh();
  const { d, box } = await panel({ id: 'dddd0003' }, { stay: t });
  assert.deepEqual([d.err, d.record, d.rec.agents_total, asked(/sessions\/shards/)], ['', null, 1, 0]);
  assert.match(box.querySelector('[data-at="large"]').textContent, /66\.8 MB/);
  const p = await turn({ id: 'dddd0003' });
  assert.deepEqual([p.err, p.large, p.turn ?? null], ['', 70e6, null]);
  await p.readAll();
  assert.deepEqual([p.large, p.turn.n, p.record.prompts.length], [0, 1, 1]);
  box.querySelector('[data-at="large"] button').click();
  await until(() => d.record, 'the record');
  assert.deepEqual([d.record.prompts.length, d.large], [1, null]);
});
